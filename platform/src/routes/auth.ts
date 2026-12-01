import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { db, newId, now } from "../db.js";
import { HttpError, audit, authedUser, parse, requireAuth, schemas, unauthorized } from "../lib/http.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import {
  issueRefreshToken,
  revokeAllRefreshTokens,
  revokeRefreshToken,
  rotateRefreshToken,
  signAccessToken
} from "../lib/tokens.js";
import { ratingOf } from "../services/rating.js";

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  email_verified_at: number | null;
  created_at: number;
  banned_at: number | null;
}

const dummyHash = await hashPassword("not-a-real-password-1");

function publicUser(row: UserRow) {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    emailVerified: row.email_verified_at !== null,
    createdAt: row.created_at
  };
}

async function tokenBundle(row: UserRow, userAgent?: string) {
  const accessToken = await signAccessToken({
    id: row.id,
    email: row.email,
    displayName: row.display_name
  });
  const refresh = issueRefreshToken(row.id, userAgent);

  return {
    accessToken,
    refreshToken: refresh.token,
    accessExpiresIn: config.accessTokenTtlSeconds,
    refreshExpiresAt: refresh.expiresAt
  };
}

const registerSchema = z.object({
  email: schemas.email,
  password: schemas.password,
  displayName: schemas.displayName
});

const loginSchema = z.object({
  email: schemas.email,
  password: z.string().min(1).max(200)
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    "/v1/auth/register",
    {
      config: { rateLimit: { max: 8, timeWindow: "1 minute" } }
    },
    async (request, reply) => {
      const body = parse(registerSchema, request.body);

      const existing = db
        .prepare("SELECT id FROM users WHERE email = ?")
        .get(body.email) as { id: string } | undefined;

      if (existing) throw new HttpError(409, "email_taken", "An account with this email already exists");

      const id = newId();
      const createdAt = now();
      const passwordHash = await hashPassword(body.password);

      try {
        db.prepare(
          `INSERT INTO users (id, email, password_hash, display_name, created_at)
           VALUES (?, ?, ?, ?, ?)`
        ).run(id, body.email, passwordHash, body.displayName, createdAt);
      } catch (error) {
        if (String((error as { code?: string }).code).includes("CONSTRAINT")) {
          throw new HttpError(409, "email_taken", "An account with this email already exists");
        }
        throw error;
      }

      ratingOf(id);
      audit(id, "auth.register", { email: body.email }, request.ip);

      const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as unknown as UserRow;

      return reply.code(201).send({
        user: publicUser(row),
        tokens: await tokenBundle(row, request.headers["user-agent"])
      });
    }
  );

  app.post(
    "/v1/auth/login",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } }
    },
    async (request, reply) => {
      const body = parse(loginSchema, request.body);

      const row = db
        .prepare("SELECT * FROM users WHERE email = ?")
        .get(body.email) as unknown as UserRow | undefined;

      // Always perform a hash check so response time does not reveal whether
      // the email exists.
      const valid = await verifyPassword(body.password, row?.password_hash ?? dummyHash);

      if (!row || !valid) {
        audit(row?.id ?? null, "auth.login_failed", { email: body.email }, request.ip);
        throw unauthorized("Invalid email or password");
      }

      if (row.banned_at !== null) throw new HttpError(403, "banned", "Account is suspended");

      audit(row.id, "auth.login", undefined, request.ip);

      return reply.send({
        user: publicUser(row),
        tokens: await tokenBundle(row, request.headers["user-agent"])
      });
    }
  );

  app.post("/v1/auth/refresh", async (request, reply) => {
    const body = parse(z.object({ refreshToken: z.string().min(20).max(200) }), request.body);
    const rotated = rotateRefreshToken(body.refreshToken, request.headers["user-agent"]);

    if (!rotated) throw unauthorized("Refresh token is invalid, expired or already used");

    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(rotated.userId) as
      | UserRow
      | undefined;

    if (!row) throw unauthorized("Account no longer exists");
    if (row.banned_at !== null) throw new HttpError(403, "banned", "Account is suspended");

    const accessToken = await signAccessToken({
      id: row.id,
      email: row.email,
      displayName: row.display_name
    });

    return reply.send({
      user: publicUser(row),
      tokens: {
        accessToken,
        refreshToken: rotated.refresh.token,
        accessExpiresIn: 900,
        refreshExpiresAt: rotated.refresh.expiresAt
      }
    });
  });

  app.post("/v1/auth/logout", async (request, reply) => {
    const body = parse(z.object({ refreshToken: z.string().min(20).max(200) }), request.body);
    revokeRefreshToken(body.refreshToken);
    return reply.code(204).send();
  });

  app.get("/v1/auth/me", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as unknown as UserRow;
    return reply.send({ user: publicUser(row) });
  });

  app.post("/v1/auth/change-password", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const body = parse(
      z.object({
        currentPassword: z.string().min(1).max(200),
        newPassword: schemas.password
      }),
      request.body
    );

    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as unknown as UserRow;

    if (!(await verifyPassword(body.currentPassword, row.password_hash))) {
      throw unauthorized("Current password is incorrect");
    }

    const passwordHash = await hashPassword(body.newPassword);
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, userId);
    revokeAllRefreshTokens(userId);
    audit(userId, "auth.password_changed", undefined, request.ip);

    return reply.send({ ok: true, message: "Password changed. Please sign in again." });
  });
}
