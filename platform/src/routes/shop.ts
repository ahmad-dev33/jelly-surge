import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db, transaction } from "../db.js";
import {
  HttpError,
  audit,
  authedUser,
  conflict,
  notFound,
  parse,
  requireAuth
} from "../lib/http.js";
import { balances, debitUser } from "../services/ledger.js";
import { jellyAmount } from "../services/money.js";
import { grantSkin, listSkins, ownedSkinIds, ownsSkin, skinById } from "../services/shop.js";

export async function shopRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/shop", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const owned = new Set(ownedSkinIds(userId));

    return reply.send({
      currency: "jelly",
      skins: listSkins().map((skin) => ({
        id: skin.id,
        name: skin.name,
        rarity: skin.rarity,
        price: jellyAmount(skin.price_jelly),
        nftEdition: skin.nft_edition !== null,
        maxSupply: skin.max_supply,
        purchasable: skin.active === 1,
        owned: owned.has(skin.id)
      })),
      balance: jellyAmount(balances(userId).jelly)
    });
  });

  app.get("/v1/inventory", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const rows = db
      .prepare(
        `SELECT s.*, us.acquired_at, us.source
         FROM user_skins us JOIN skins s ON s.id = us.skin_id
         WHERE us.user_id = ?
         ORDER BY us.acquired_at DESC`
      )
      .all(userId) as unknown as Array<{
      id: string;
      name: string;
      rarity: string;
      nft_edition: number | null;
      acquired_at: number;
      source: string;
    }>;

    return reply.send({
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        rarity: row.rarity,
        nftEdition: row.nft_edition !== null,
        acquiredAt: row.acquired_at,
        source: row.source
      }))
    });
  });

  app.post("/v1/shop/:skinId/purchase", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const params = parse(z.object({ skinId: z.string().min(1).max(64) }), request.params);

    const skin = skinById(params.skinId);
    if (!skin || skin.active !== 1) notFound("Skin is not available");
    if (ownsSkin(userId, skin.id)) conflict("You already own this skin", "already_owned");

    transaction(() => {
      if (skin.price_jelly > 0) {
        debitUser(userId, "jelly", skin.price_jelly, "skin_purchase", `skin:${userId}:${skin.id}`, {
          skinId: skin.id,
          priceUnits: skin.price_jelly
        });
      }
      grantSkin(userId, skin.id, skin.price_jelly > 0 ? "jelly" : "free");
    });

    audit(
      userId,
      "shop.purchase",
      { skinId: skin.id, priceUnits: skin.price_jelly },
      request.ip
    );

    return reply.send({
      skin: { id: skin.id, name: skin.name, rarity: skin.rarity },
      paid: jellyAmount(skin.price_jelly),
      balance: jellyAmount(balances(userId).jelly)
    });
  });

  app.post("/v1/inventory/:skinId/equip", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const params = parse(z.object({ skinId: z.string().min(1).max(64) }), request.params);

    if (!ownsSkin(userId, params.skinId)) {
      throw new HttpError(400, "not_owned", "You do not own this skin");
    }

    db.prepare(
      `INSERT INTO user_settings (user_id, key, value, updated_at)
       VALUES (?, 'equipped_skin', ?, ?)
       ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(userId, params.skinId, Date.now());

    return reply.send({ equippedSkin: params.skinId });
  });
}
