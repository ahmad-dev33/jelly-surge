import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { config } from "./config.js";
import { db } from "./db.js";
import { HttpError, requireAuth } from "./lib/http.js";
import { authRoutes } from "./routes/auth.js";
import { economyRoutes } from "./routes/economy.js";
import { matchRoutes } from "./routes/matches.js";
import { missionRoutes } from "./routes/missions.js";
import { profileRoutes } from "./routes/profile.js";
import { realtimeRoutes } from "./realtime/index.js";
import { shopRoutes } from "./routes/shop.js";
import { walletRoutes } from "./routes/wallets.js";
import { initLedger } from "./services/ledger.js";
import { seedSkins } from "./services/shop.js";

export async function buildApp() {
  initLedger();
  seedSkins();

  const app = Fastify({
    logger: config.isProduction
      ? { level: "info" }
      : { level: "info", transport: undefined },
    trustProxy: true,
    bodyLimit: 64 * 1024
  });

  app.decorate("authenticate", requireAuth);

  await app.register(cors, {
    origin: config.corsOrigins,
    credentials: false,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"]
  });

  await app.register(rateLimit, {
    global: true,
    max: 240,
    timeWindow: "1 minute",
    keyGenerator: (request) => request.ip
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply.code(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {})
        }
      });
    }

    const statusCode = (error as { statusCode?: number }).statusCode;
    if (statusCode === 429) {
      return reply.code(429).send({
        error: { code: "rate_limited", message: "Too many requests. Slow down." }
      });
    }

    request.log.error({ err: error }, "Unhandled request error");

    return reply.code(500).send({
      error: {
        code: "internal_error",
        message: config.isProduction ? "Something went wrong" : (error as Error).message
      }
    });
  });

  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send({ error: { code: "not_found", message: "Route not found" } })
  );

  app.get("/", async () => ({
    name: "Jelly Surge Platform API",
    version: "0.1.0",
    docs: "/v1/health"
  }));

  app.get("/v1/health", async () => {
    const row = db.prepare("SELECT 1 AS ok").get() as { ok: number };
    return {
      ok: row.ok === 1,
      uptimeSeconds: Math.round(process.uptime()),
      time: Date.now()
    };
  });

  await app.register(authRoutes);
  await app.register(walletRoutes);
  await app.register(economyRoutes);
  await app.register(missionRoutes);
  await app.register(matchRoutes);
  await app.register(shopRoutes);
  await app.register(profileRoutes);
  await app.register(realtimeRoutes);

  return app;
}
