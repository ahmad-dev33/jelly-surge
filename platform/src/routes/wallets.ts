import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import bs58 from "bs58";
import nacl from "tweetnacl";
import { z } from "zod";
import { config } from "../config.js";
import { db, newId, now } from "../db.js";
import {
  HttpError,
  audit,
  authedUser,
  conflict,
  notFound,
  parse,
  requireAuth
} from "../lib/http.js";

const NONCE_TTL_MS = 10 * 60 * 1000;
const CHAIN = "solana";

interface NonceRow {
  nonce: string;
  user_id: string;
  chain: string;
  address: string;
  created_at: number;
  expires_at: number;
  used_at: number | null;
}

interface WalletRow {
  id: string;
  user_id: string;
  chain: string;
  address: string;
  label: string | null;
  is_primary: number;
  verified_at: number;
}

export function isSolanaAddress(value: string): boolean {
  if (value.length < 32 || value.length > 44) return false;
  try {
    return bs58.decode(value).length === 32;
  } catch {
    return false;
  }
}

function signingMessage(row: {
  address: string;
  nonce: string;
  created_at: number;
  expires_at: number;
}): string {
  const domain = new URL(config.publicUrl).host;
  return [
    `${domain} wants you to link this Solana wallet to Jelly Surge.`,
    "",
    `Wallet: ${row.address}`,
    `Chain: ${CHAIN}`,
    `Nonce: ${row.nonce}`,
    `Issued At: ${new Date(row.created_at).toISOString()}`,
    `Expiration Time: ${new Date(row.expires_at).toISOString()}`,
    "",
    "Signing is free and does not create a transaction."
  ].join("\n");
}

function publicWallet(row: WalletRow) {
  return {
    id: row.id,
    chain: row.chain,
    address: row.address,
    label: row.label,
    primary: row.is_primary === 1,
    verifiedAt: row.verified_at
  };
}

export async function walletRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/wallets", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const rows = db
      .prepare("SELECT * FROM wallets WHERE user_id = ? ORDER BY is_primary DESC, verified_at ASC")
      .all(userId) as unknown as WalletRow[];
    return reply.send({ wallets: rows.map(publicWallet) });
  });

  app.post(
    "/v1/wallets/nonce",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } }
    },
    async (request, reply) => {
      const userId = authedUser(request);
      const body = parse(z.object({ address: z.string().min(32).max(44) }), request.body);

      if (!isSolanaAddress(body.address)) {
        throw new HttpError(400, "invalid_address", "Invalid Solana address");
      }

      const address = body.address;
      const createdAt = now();
      const expiresAt = createdAt + NONCE_TTL_MS;
      const nonce = randomBytes(16).toString("hex");

      db.prepare(
        `INSERT INTO wallet_nonces (nonce, user_id, chain, address, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(nonce, userId, CHAIN, address, createdAt, expiresAt);

      db.prepare("DELETE FROM wallet_nonces WHERE user_id = ? AND expires_at < ?").run(
        userId,
        createdAt
      );

      return reply.send({
        chain: CHAIN,
        nonce,
        expiresAt,
        message: signingMessage({ address, nonce, created_at: createdAt, expires_at: expiresAt })
      });
    }
  );

  app.post(
    "/v1/wallets/link",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } }
    },
    async (request, reply) => {
      const userId = authedUser(request);
      const body = parse(
        z.object({
          nonce: z.string().length(32),
          // Phantom/Solflare return the Ed25519 signature as base58.
          signature: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{80,100}$/)
        }),
        request.body
      );

      const nonceRow = db
        .prepare("SELECT * FROM wallet_nonces WHERE nonce = ?")
        .get(body.nonce) as unknown as NonceRow | undefined;

      if (!nonceRow || nonceRow.user_id !== userId || nonceRow.chain !== CHAIN) {
        throw new HttpError(400, "invalid_nonce", "Unknown signing request");
      }
      if (nonceRow.used_at !== null) throw new HttpError(400, "nonce_used", "Signing request already used");
      if (nonceRow.expires_at <= now()) throw new HttpError(400, "nonce_expired", "Signing request expired");

      let valid = false;
      try {
        valid = nacl.sign.detached.verify(
          Buffer.from(signingMessage(nonceRow), "utf8"),
          bs58.decode(body.signature),
          bs58.decode(nonceRow.address)
        );
      } catch {
        valid = false;
      }

      if (!valid) throw new HttpError(400, "invalid_signature", "Signature does not match the wallet");

      const existing = db
        .prepare("SELECT * FROM wallets WHERE chain = ? AND address = ?")
        .get(CHAIN, nonceRow.address) as unknown as WalletRow | undefined;

      if (existing) {
        if (existing.user_id === userId) {
          db.prepare("UPDATE wallet_nonces SET used_at = ? WHERE nonce = ?").run(now(), body.nonce);
          return reply.send({ wallet: publicWallet(existing), alreadyLinked: true });
        }
        conflict("This wallet is linked to another account", "wallet_taken");
      }

      const walletId = newId();
      const hasPrimary = db
        .prepare("SELECT 1 FROM wallets WHERE user_id = ? AND is_primary = 1")
        .get(userId);

      db.prepare(
        `INSERT INTO wallets (id, user_id, chain, address, is_primary, verified_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(walletId, userId, CHAIN, nonceRow.address, hasPrimary ? 0 : 1, now());

      db.prepare("UPDATE wallet_nonces SET used_at = ? WHERE nonce = ?").run(now(), body.nonce);
      audit(userId, "wallet.linked", { chain: CHAIN, address: nonceRow.address }, request.ip);

      const row = db.prepare("SELECT * FROM wallets WHERE id = ?").get(walletId) as unknown as WalletRow;
      return reply.code(201).send({ wallet: publicWallet(row) });
    }
  );

  app.delete("/v1/wallets/:id", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const params = parse(z.object({ id: z.string().min(1).max(64) }), request.params);

    const row = db
      .prepare("SELECT * FROM wallets WHERE id = ? AND user_id = ?")
      .get(params.id, userId) as unknown as WalletRow | undefined;

    if (!row) notFound("Wallet not found");

    db.prepare("DELETE FROM wallets WHERE id = ?").run(params.id);

    if (row.is_primary === 1) {
      const next = db
        .prepare("SELECT id FROM wallets WHERE user_id = ? ORDER BY verified_at ASC LIMIT 1")
        .get(userId) as { id: string } | undefined;
      if (next) db.prepare("UPDATE wallets SET is_primary = 1 WHERE id = ?").run(next.id);
    }

    audit(userId, "wallet.unlinked", { chain: row.chain, address: row.address }, request.ip);
    return reply.code(204).send();
  });
}
