import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "../db.js";
import { HttpError, authedUser, parse, requireAuth, requireService } from "../lib/http.js";
import { CURRENCIES } from "../services/ledger.js";
import { recordMatch, type MatchPlayerInput } from "../services/matchSettlement.js";
import { leaderboard } from "../services/rating.js";
import { MAX_MATCH_TICKS, TICK_DT, TICK_RATE } from "../game/sim.js";
import { replay, type ReplayEvent } from "../game/replay.js";

const playerSchema = z.object({
  userId: z.string().uuid(),
  side: z.enum(["player", "enemy"]),
  captures: z.number().int().min(0).max(10_000),
  result: z.enum(["win", "loss", "draw"])
});

const reportSchema = z.object({
  id: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/),
  mode: z.enum(["solo", "online", "tournament"]),
  levelIndex: z.number().int().min(0).max(999),
  durationMs: z.number().int().min(1_000).max(6 * 60 * 60 * 1000),
  players: z.array(playerSchema).min(1).max(2),
  metadata: z.record(z.unknown()).optional()
});

const intentSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("send"),
    sourceId: z.string().min(1).max(32),
    targetId: z.string().min(1).max(32),
    ratio: z.number().positive().max(1)
  }),
  z.object({
    type: z.literal("upgrade"),
    baseId: z.string().min(1).max(32)
  })
]);

const verifiedSchema = z.object({
  id: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/),
  mode: z.enum(["online", "tournament"]),
  levelIndex: z.number().int().min(0).max(999),
  seed: z.number().int().min(0).max(2 ** 31 - 1),
  durationTicks: z.number().int().min(TICK_RATE).max(MAX_MATCH_TICKS),
  events: z
    .array(
      z.object({
        tick: z.number().int().min(0).max(MAX_MATCH_TICKS),
        owner: z.enum(["player", "enemy"]),
        intent: intentSchema
      })
    )
    .max(10_000),
  players: z
    .array(
      z.object({
        userId: z.string().uuid(),
        side: z.enum(["player", "enemy"])
      })
    )
    .length(2),
  dryRun: z.boolean().optional(),
  metadata: z.record(z.unknown()).optional()
});

interface MatchRow {
  id: string;
  mode: string;
  level_index: number;
  winner_id: string | null;
  loser_id: string | null;
  created_at: number;
}

function assertPlayersExist(userIds: string[]): void {
  for (const userId of userIds) {
    const exists = db.prepare("SELECT 1 FROM users WHERE id = ?").get(userId);
    if (!exists) throw new HttpError(400, "unknown_player", `Unknown player ${userId}`);
  }
}

function assertConsistentOnlineResult(players: Array<{ side: string; result: string }>): void {
  const sides = new Set(players.map((player) => player.side));
  if (sides.size !== 2) {
    throw new HttpError(400, "invalid_players", "Players must be on different sides");
  }

  const wins = players.filter((player) => player.result === "win").length;
  const losses = players.filter((player) => player.result === "loss").length;
  const draws = players.filter((player) => player.result === "draw").length;
  const valid =
    (wins === 1 && losses === 1 && draws === 0) || (wins === 0 && losses === 0 && draws === 2);
  if (!valid) throw new HttpError(400, "invalid_result", "Match result is inconsistent");
}

export async function matchRoutes(app: FastifyInstance): Promise<void> {
  /**
   * Internal endpoint for a trusted game server that already ran the match.
   * The service key must never reach browsers.
   */
  app.post("/internal/matches", { preHandler: requireService }, async (request, reply) => {
    const body = parse(reportSchema, request.body);

    const ids = new Set(body.players.map((player) => player.userId));
    if (ids.size !== body.players.length) {
      throw new HttpError(400, "duplicate_player", "A player can only appear once per match");
    }

    if (body.mode === "solo" && body.players.length !== 1) {
      throw new HttpError(400, "invalid_players", "Solo matches need exactly one player");
    }
    if (body.mode !== "solo" && body.players.length !== 2) {
      throw new HttpError(400, "invalid_players", "Online matches need exactly two players");
    }

    if (body.mode !== "solo") {
      assertConsistentOnlineResult(body.players);
    }

    assertPlayersExist(body.players.map((player) => player.userId));

    const outcome = recordMatch({
      id: body.id,
      mode: body.mode,
      levelIndex: body.levelIndex,
      durationMs: body.durationMs,
      players: body.players as MatchPlayerInput[],
      ...(body.metadata ? { metadata: body.metadata } : {})
    });

    if (outcome.duplicate) {
      return reply.send({ matchId: body.id, duplicate: true, players: [] });
    }

    return reply.code(201).send({
      matchId: body.id,
      duplicate: false,
      players: outcome.players
    });
  });

  /**
   * Replay-verified settlement.
   *
   * The caller submits the seed, the accepted intents and the duration. The API
   * re-runs the deterministic simulation itself and derives the winner and
   * capture counts. A mismatching or unfinished replay is never paid.
   *
   * This is the only settlement path that should be enabled for JELLY rewards.
   */
  app.post(
    "/internal/matches/verified",
    {
      preHandler: requireService,
      config: { rateLimit: { max: 120, timeWindow: "1 minute" } }
    },
    async (request, reply) => {
      const body = parse(verifiedSchema, request.body);

      const userIds = body.players.map((player) => player.userId);
      if (new Set(userIds).size !== userIds.length) {
        throw new HttpError(400, "duplicate_player", "A player can only appear once per match");
      }
      const sides = new Set(body.players.map((player) => player.side));
      if (sides.size !== 2) {
        throw new HttpError(400, "invalid_players", "Players must be on different sides");
      }
      assertPlayersExist(userIds);

      const result = replay({
        levelIndex: body.levelIndex,
        mode: body.mode === "tournament" ? "online" : body.mode,
        seed: body.seed,
        events: body.events as ReplayEvent[],
        durationTicks: body.durationTicks
      });

      if (result.state.phase === "playing" || result.state.winner === null) {
        throw new HttpError(
          409,
          "match_unfinished",
          "Replay ended without a winner; the match cannot be settled",
          { tick: result.state.tick, requestedTicks: body.durationTicks }
        );
      }

      const winnerSide = result.state.winner;
      const players: MatchPlayerInput[] = body.players.map((player) => ({
        userId: player.userId,
        side: player.side,
        captures:
          player.side === "player"
            ? result.state.captures.player
            : result.state.captures.enemy,
        result: player.side === winnerSide ? "win" : "loss"
      }));

      if (body.dryRun) {
        return reply.send({
          matchId: body.id,
          verified: true,
          dryRun: true,
          checksum: result.checksum,
          winner: winnerSide,
          captures: result.state.captures,
          finalTick: result.state.tick,
          rejectedEvents: result.rejected
        });
      }

      const durationMs = Math.max(
        1_000,
        Math.round(result.state.tick * (1000 / TICK_RATE))
      );

      const outcome = recordMatch({
        id: body.id,
        mode: body.mode,
        levelIndex: body.levelIndex,
        durationMs,
        players,
        ...(body.metadata ? { metadata: body.metadata } : {})
      });

      if (outcome.duplicate) {
        return reply.send({
          matchId: body.id,
          duplicate: true,
          verified: true,
          checksum: result.checksum,
          players: []
        });
      }

      return reply.code(201).send({
        matchId: body.id,
        duplicate: false,
        verified: true,
        checksum: result.checksum,
        winner: winnerSide,
        finalTick: result.state.tick,
        tickSeconds: TICK_DT,
        rejectedEvents: result.rejected,
        players: outcome.players
      });
    }
  );

  app.get("/v1/matches/history", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const query = parse(
      z.object({ limit: z.coerce.number().int().min(1).max(100).default(20) }),
      request.query
    );

    const rows = db
      .prepare(
        `SELECT m.id, m.mode, m.level_index, m.winner_id, m.loser_id, m.duration_ms,
                m.captures, m.created_at,
                w.display_name AS winner_name, l.display_name AS loser_name
         FROM matches m
         LEFT JOIN users w ON w.id = m.winner_id
         LEFT JOIN users l ON l.id = m.loser_id
         WHERE m.winner_id = ? OR m.loser_id = ?
         ORDER BY m.created_at DESC
         LIMIT ?`
      )
      .all(userId, userId, query.limit) as Array<{
      id: string;
      mode: string;
      level_index: number;
      winner_id: string | null;
      loser_id: string | null;
      duration_ms: number | null;
      captures: number | null;
      created_at: number;
      winner_name: string | null;
      loser_name: string | null;
    }>;

    return reply.send({
      matches: rows.map((row) => ({
        id: row.id,
        mode: row.mode,
        levelIndex: row.level_index,
        won: row.winner_id === userId,
        opponent: row.winner_id === userId ? row.loser_name : row.winner_name,
        opponentId: row.winner_id === userId ? row.loser_id : row.winner_id,
        durationMs: row.duration_ms,
        captures: row.captures,
        createdAt: row.created_at
      }))
    });
  });

  app.get("/v1/leaderboard", async (request, reply) => {
    const query = parse(
      z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) }),
      request.query
    );
    return reply.send({ leaderboard: leaderboard(query.limit) });
  });

  app.get("/v1/currencies", async (_request, reply) =>
    reply.send({ currencies: CURRENCIES })
  );

  app.get("/v1/matches/:id", async (request, reply) => {
    const params = parse(z.object({ id: z.string().min(1).max(64) }), request.params);
    const row = db
      .prepare(
        `SELECT m.*, w.display_name AS winner_name, l.display_name AS loser_name
         FROM matches m
         LEFT JOIN users w ON w.id = m.winner_id
         LEFT JOIN users l ON l.id = m.loser_id
         WHERE m.id = ?`
      )
      .get(params.id) as
      | (MatchRow & { winner_name: string | null; loser_name: string | null; duration_ms: number; captures: number })
      | undefined;

    if (!row) throw new HttpError(404, "match_not_found", "Match not found");

    return reply.send({
      match: {
        id: row.id,
        mode: row.mode,
        levelIndex: row.level_index,
        winner: row.winner_name,
        loser: row.loser_name,
        durationMs: row.duration_ms,
        captures: row.captures,
        createdAt: row.created_at
      }
    });
  });
}
