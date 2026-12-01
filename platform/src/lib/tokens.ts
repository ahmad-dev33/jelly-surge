import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { config } from "../config.js";
import { db, newId, now, transaction } from "../db.js";

const secret = new TextEncoder().encode(config.jwtSecret);
const sha256 = (value: string): string =>
  createHash("sha256").update(value).digest("hex");

export interface AccessClaims {
  sub: string;
  email: string;
  name: string;
}

export async function signAccessToken(user: {
  id: string;
  email: string;
  displayName: string;
}): Promise<string> {
  return new SignJWT({ email: user.email, name: user.displayName })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(user.id)
    .setIssuedAt()
    .setIssuer(config.publicUrl)
    .setAudience("jelly-surge")
    .setExpirationTime(`${config.accessTokenTtlSeconds}s`)
    .sign(secret);
}

export async function verifyAccessToken(token: string): Promise<AccessClaims> {
  const { payload } = await jwtVerify(token, secret, {
    issuer: config.publicUrl,
    audience: "jelly-surge"
  });

  if (!payload.sub || typeof payload.email !== "string" || typeof payload.name !== "string") {
    throw new Error("Malformed token");
  }

  return { sub: payload.sub, email: payload.email, name: payload.name };
}

export interface IssuedRefreshToken {
  token: string;
  expiresAt: number;
}

export function issueRefreshToken(userId: string, userAgent?: string): IssuedRefreshToken {
  const token = randomBytes(32).toString("base64url");
  const createdAt = now();
  const expiresAt = createdAt + config.refreshTokenTtlDays * 24 * 60 * 60 * 1000;

  db.prepare(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, created_at, expires_at, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(newId(), userId, sha256(token), createdAt, expiresAt, userAgent ?? null);

  return { token, expiresAt };
}

/**
 * Rotate a refresh token. The old token is revoked atomically so a stolen
 * token can be used at most once.
 */
export function rotateRefreshToken(token: string, userAgent?: string): {
  userId: string;
  refresh: IssuedRefreshToken;
} | null {
  const hash = sha256(token);
  const timestamp = now();

  return transaction(() => {
    const row = db
      .prepare(
        `SELECT id, user_id, expires_at, revoked_at
         FROM refresh_tokens WHERE token_hash = ?`
      )
      .get(hash) as
      | { id: string; user_id: string; expires_at: number; revoked_at: number | null }
      | undefined;

    if (!row || row.revoked_at !== null || row.expires_at <= timestamp) {
      return null;
    }

    db.prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE id = ?").run(timestamp, row.id);
    return { userId: row.user_id, refresh: issueRefreshToken(row.user_id, userAgent) };
  });
}

export function revokeRefreshToken(token: string): void {
  db.prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL").run(
    now(),
    sha256(token)
  );
}

export function revokeAllRefreshTokens(userId: string): void {
  db.prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").run(
    now(),
    userId
  );
}
