import "fastify";
import type { AccessClaims } from "./lib/tokens.js";

declare module "fastify" {
  interface FastifyRequest {
    auth?: AccessClaims;
  }

  interface FastifyInstance {
    authenticate: (request: import("fastify").FastifyRequest, reply: import("fastify").FastifyReply) => Promise<void>;
  }
}
