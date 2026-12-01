import { db, now, transaction } from "../db.js";
import { grantEmission } from "./emission.js";
import { jelly, jellyAmount, type JellyAmount } from "./money.js";
import { applyMatchOutcome } from "./missions.js";
import { applyResult, ratingOf } from "./rating.js";

export type MatchMode = "solo" | "online" | "tournament";
export type MatchSide = "player" | "enemy";
export type MatchResult = "win" | "loss" | "draw";

export interface MatchPlayerInput {
  userId: string;
  side: MatchSide;
  captures: number;
  result: MatchResult;
}

export interface RecordMatchInput {
  id: string;
  mode: MatchMode;
  levelIndex: number;
  durationMs: number;
  players: MatchPlayerInput[];
  metadata?: Record<string, unknown>;
}

export interface RecordedPlayer {
  userId: string;
  reward: JellyAmount;
  capped: boolean;
  rating?: { delta: number; value: number };
}

export interface RecordMatchOutcome {
  duplicate: boolean;
  players: RecordedPlayer[];
  ratingChange: { winnerDelta: number; loserDelta: number } | null;
}

/**
 * JELLY payouts per mode. Solo stays at zero until the authoritative server
 * produces the result, otherwise a modified client could mint tokens at will.
 */
export const MATCH_REWARDS: Record<MatchMode, { win: number; loss: number; draw: number }> = {
  online: { win: jelly(0.25), loss: 0, draw: jelly(0.05) },
  tournament: { win: jelly(0.5), loss: 0, draw: jelly(0.1) },
  solo: { win: 0, loss: 0, draw: 0 }
};

/**
 * Persist a match and settle rewards, missions and rating in one transaction.
 * Callers must have validated player existence and result consistency.
 */
export function recordMatch(input: RecordMatchInput): RecordMatchOutcome {
  const existing = db.prepare("SELECT id FROM matches WHERE id = ?").get(input.id);
  if (existing) {
    return { duplicate: true, players: [], ratingChange: null };
  }

  const winner = input.players.find((player) => player.result === "win");
  const loser = input.players.find((player) => player.result === "loss");
  const totalCaptures = input.players.reduce((sum, player) => sum + player.captures, 0);
  const rewards = MATCH_REWARDS[input.mode];

  return transaction(() => {
    db.prepare(
      `INSERT INTO matches
         (id, mode, level_index, winner_id, loser_id, winner_side, duration_ms, captures, created_at, metadata)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      input.id,
      input.mode,
      input.levelIndex,
      winner?.userId ?? null,
      loser?.userId ?? null,
      winner?.side ?? null,
      input.durationMs,
      totalCaptures,
      now(),
      input.metadata ? JSON.stringify(input.metadata) : null
    );

    const players: RecordedPlayer[] = input.players.map((player) => {
      const baseUnits =
        player.result === "win"
          ? rewards.win
          : player.result === "draw"
            ? rewards.draw
            : rewards.loss;

      let grantedUnits = 0;
      if (baseUnits > 0) {
        const grant = grantEmission({
          userId: player.userId,
          baseUnits,
          kind: "match_reward",
          idempotencyKey: `match:${input.id}:jelly:${player.userId}`,
          metadata: { matchId: input.id, mode: input.mode }
        });
        grantedUnits = grant.grantedUnits;
      }

      applyMatchOutcome(player.userId, {
        won: player.result === "win",
        captures: player.captures
      });

      return {
        userId: player.userId,
        reward: jellyAmount(grantedUnits),
        capped: baseUnits > 0 && grantedUnits < baseUnits
      };
    });

    let ratingChange: { winnerDelta: number; loserDelta: number } | null = null;
    if (input.mode !== "solo" && winner && loser) {
      const change = applyResult(winner.userId, loser.userId);
      ratingChange = { winnerDelta: change.winnerDelta, loserDelta: change.loserDelta };

      for (const player of players) {
        const delta =
          player.userId === winner.userId
            ? ratingChange.winnerDelta
            : player.userId === loser.userId
              ? ratingChange.loserDelta
              : null;
        if (delta !== null) {
          player.rating = { delta, value: ratingOf(player.userId).rating };
        }
      }
    }

    return { duplicate: false, players, ratingChange };
  });
}
