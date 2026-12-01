import { z } from "zod";
import { MAX_MATCH_TICKS } from "../game/sim.js";

/**
 * Shared wire format for the authoritative match server.
 *
 * Clients send intents only. They never send a result, a score or a winner.
 * The server maps each socket to a user id at authentication time, so a client
 * cannot act on behalf of the opponent.
 */

export const intentSchema = z.discriminatedUnion("type", [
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

export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("auth"), accessToken: z.string().min(20).max(4096) }),
  z.object({
    type: z.literal("queue"),
    levelIndex: z.number().int().min(0).max(999).optional()
  }),
  z.object({ type: z.literal("dequeue") }),
  z.object({ type: z.literal("intent"), intent: intentSchema }),
  z.object({ type: z.literal("leave") }),
  z.object({ type: z.literal("ping") })
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;

export const INTENT_RATE_WINDOW_MS = 5_000;
export const INTENT_RATE_MAX = 120;

/**
 * Intents are small, so a 16 KiB frame is generous. Keeping the cap low stops
 * a single socket from allocating arbitrary memory in the room loop.
 */
export const MAX_CLIENT_FRAME_BYTES = 16 * 1024;

export const SERVER_TICK_LIMIT = MAX_MATCH_TICKS;
