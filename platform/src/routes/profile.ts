import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "../db.js";
import { audit, authedUser, notFound, parse, requireAuth, schemas } from "../lib/http.js";
import { balances } from "../services/ledger.js";
import { jellyAmount } from "../services/money.js";
import { listMissions } from "../services/missions.js";
import { ratingOf } from "../services/rating.js";
import { ownedSkinIds } from "../services/shop.js";

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  email_verified_at: number | null;
  created_at: number;
}

function equippedSkin(userId: string): string | null {
  const row = db
    .prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'equipped_skin'")
    .get(userId) as { value: string } | undefined;
  return row?.value ?? null;
}

function walletCount(userId: string): number {
  const row = db.prepare("SELECT COUNT(*) AS count FROM wallets WHERE user_id = ?").get(userId) as {
    count: number;
  };
  return row.count;
}

export async function profileRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/profile", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as unknown as UserRow;
    const rating = ratingOf(userId);
    const missions = listMissions(userId);

    return reply.send({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        emailVerified: user.email_verified_at !== null,
        createdAt: user.created_at
      },
      balances: {
        jelly: jellyAmount(balances(userId).jelly)
      },
      rating: {
        value: rating.rating,
        wins: rating.wins,
        losses: rating.losses,
        streak: rating.streak
      },
      wallets: walletCount(userId),
      inventoryCount: ownedSkinIds(userId).length,
      equippedSkin: equippedSkin(userId),
      missions: {
        claimable: missions.filter((mission) => mission.claimable).length,
        completed: missions.filter((mission) => mission.claimed).length
      }
    });
  });

  app.patch("/v1/profile", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const body = parse(z.object({ displayName: schemas.displayName }), request.body);

    db.prepare("UPDATE users SET display_name = ? WHERE id = ?").run(body.displayName, userId);
    audit(userId, "profile.updated", { displayName: body.displayName }, request.ip);

    return reply.send({ displayName: body.displayName });
  });

  app.get("/v1/users/:id/profile", async (request, reply) => {
    const params = parse(z.object({ id: z.string().uuid() }), request.params);
    const user = db
      .prepare("SELECT id, display_name, created_at FROM users WHERE id = ? AND banned_at IS NULL")
      .get(params.id) as { id: string; display_name: string; created_at: number } | undefined;

    if (!user) notFound("Player not found");

    const rating = ratingOf(user.id);
    const matches = db
      .prepare("SELECT COUNT(*) AS count FROM matches WHERE winner_id = ? OR loser_id = ?")
      .get(user.id, user.id) as { count: number };

    return reply.send({
      player: {
        id: user.id,
        displayName: user.display_name,
        createdAt: user.created_at,
        rating: rating.rating,
        wins: rating.wins,
        losses: rating.losses,
        matches: matches.count,
        equippedSkin: equippedSkin(user.id)
      }
    });
  });
}
