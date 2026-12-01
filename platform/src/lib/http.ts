import { timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { db, newId, now } from "../db.js";
import { verifyAccessToken } from "./tokens.js";

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
  }
}

export function badRequest(message: string, details?: unknown): never {
  throw new HttpError(400, "bad_request", message, details);
}

export function unauthorized(message = "Authentication required"): never {
  throw new HttpError(401, "unauthorized", message);
}

export function forbidden(message = "Not allowed"): never {
  throw new HttpError(403, "forbidden", message);
}

export function notFound(message = "Not found"): never {
  throw new HttpError(404, "not_found", message);
}

export function conflict(message: string, code = "conflict"): never {
  throw new HttpError(409, code, message);
}

/** Parse and validate an unknown body, returning typed data. */
export function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new HttpError(400, "validation_error", "Invalid request payload", result.error.flatten());
  }
  return result.data;
}

export async function requireAuth(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) unauthorized();

  let claims;
  try {
    claims = await verifyAccessToken(header.slice(7).trim());
  } catch {
    unauthorized("Invalid or expired access token");
  }

  const user = db
    .prepare("SELECT id, email, display_name, banned_at FROM users WHERE id = ?")
    .get(claims.sub) as
    | { id: string; email: string; display_name: string; banned_at: number | null }
    | undefined;

  if (!user) unauthorized("Account no longer exists");
  if (user.banned_at !== null) forbidden("Account is suspended");

  request.auth = { sub: user.id, email: user.email, name: user.display_name };
}

export async function requireService(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const key = request.headers["x-service-key"];
  if (typeof key !== "string" || key.length === 0) {
    throw new HttpError(401, "service_only", "Service credentials required");
  }
  // Constant-time comparison.
  const expected = Buffer.from(config.serviceKey);
  const actual = Buffer.from(key);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new HttpError(401, "service_only", "Invalid service credentials");
  }
}

export function authedUser(request: FastifyRequest): string {
  if (!request.auth) unauthorized();
  return request.auth.sub;
}

export function audit(
  userId: string | null,
  action: string,
  metadata?: Record<string, unknown>,
  ip?: string
): void {
  db.prepare(
    "INSERT INTO audit_log (id, user_id, action, metadata, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(
    newId(),
    userId,
    action,
    metadata ? JSON.stringify(metadata) : null,
    ip ?? null,
    now()
  );
}

export const schemas = {
  email: z.string().trim().toLowerCase().email().max(254),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(200)
    .refine((value) => /[a-zA-Z]/.test(value) && /[0-9]/.test(value), {
      message: "Password must contain letters and numbers"
    }),
  displayName: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[\p{L}\p{N} _.-]+$/u, "Use letters, numbers, spaces, dot, dash or underscore")
};
