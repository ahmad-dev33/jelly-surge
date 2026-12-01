import websocket from "@fastify/websocket";
import type { FastifyInstance } from "fastify";
import type { RawData } from "ws";
import { verifyAccessToken } from "../lib/tokens.js";
import { RealtimeHub } from "./hub.js";
import {
  INTENT_RATE_MAX,
  INTENT_RATE_WINDOW_MS,
  MAX_CLIENT_FRAME_BYTES,
  clientMessageSchema
} from "./protocol.js";
import type { RoomTransport } from "./room.js";
import { settleRoomMatch } from "./settlement.js";

/**
 * Authoritative realtime endpoint.
 *
 * Flow:
 *   1. connect to `/ws`
 *   2. send `{ type: "auth", accessToken }`
 *   3. send `{ type: "queue" }` and wait for `match_start`
 *   4. send `{ type: "intent", intent }`; receive `snapshot` at 20 Hz
 *   5. receive `match_end`, then `settled` once JELLY rewards are persisted
 */
export async function realtimeRoutes(app: FastifyInstance): Promise<void> {
  await app.register(websocket, {
    options: { maxPayload: MAX_CLIENT_FRAME_BYTES }
  });

  const hub: RealtimeHub = new RealtimeHub({
    settle: (result) => {
      // Runs after the room already ended. A settlement failure must never
      // crash the process or block the room from being cleaned up.
      try {
        const outcome = settleRoomMatch(result);
        if (!outcome) return;

        for (const player of outcome.players) {
          hub.send(player.userId, {
            type: "settled",
            roomId: result.roomId,
            reward: player.reward,
            rating: player.rating ?? null,
            capped: player.capped
          });
        }
      } catch (error) {
        app.log.error({ err: error, roomId: result.roomId }, "Failed to settle realtime match");
        for (const player of result.players) {
          hub.send(player.userId, {
            type: "settlement_failed",
            roomId: result.roomId
          });
        }
      }
    }
  });

  app.addHook("onClose", async () => {
    hub.close();
  });

  app.get("/v1/realtime/stats", async (_request, reply) => reply.send(hub.stats()));

  app.get("/ws", { websocket: true }, (socket, request) => {
    let userId: string | null = null;
    let windowStart = Date.now();
    let windowCount = 0;

    const send = (payload: unknown): void => {
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify(payload));
      }
    };

    // The hub resolves the target user; this socket only serves its owner.
    const transport: RoomTransport = {
      send: (_target, payload) => send(payload)
    };

    const handleMessage = async (text: string): Promise<void> => {
      let decoded: unknown;
      try {
        decoded = JSON.parse(text);
      } catch {
        send({ type: "error", code: "bad_message", message: "Expected a JSON object" });
        return;
      }

      const parsed = clientMessageSchema.safeParse(decoded);
      if (!parsed.success) {
        send({ type: "error", code: "bad_message", message: "Unknown or invalid message" });
        return;
      }

      const message = parsed.data;

      if (message.type === "auth") {
        if (userId) {
          send({ type: "error", code: "already_authenticated" });
          return;
        }
        try {
          const claims = await verifyAccessToken(message.accessToken);
          userId = claims.sub;
          hub.connect(userId, transport);
          send({ type: "authed", userId, name: claims.name });
        } catch {
          send({ type: "error", code: "unauthorized", message: "Invalid or expired token" });
          socket.close(4001, "unauthorized");
        }
        return;
      }

      if (!userId) {
        send({ type: "error", code: "unauthorized", message: "Authenticate first" });
        return;
      }

      switch (message.type) {
        case "ping":
          send({ type: "pong", time: Date.now() });
          return;

        case "queue": {
          const result = hub.enqueue(userId, transport, message.levelIndex);
          if (result.ok) {
            send({ type: "queued", position: hub.stats().queued });
          } else {
            send({ type: "error", code: result.error });
          }
          return;
        }

        case "dequeue": {
          if (hub.dequeue(userId)) send({ type: "dequeued" });
          else send({ type: "error", code: "not_queued" });
          return;
        }

        case "intent": {
          const now = Date.now();
          if (now - windowStart > INTENT_RATE_WINDOW_MS) {
            windowStart = now;
            windowCount = 0;
          }
          windowCount += 1;

          if (windowCount > INTENT_RATE_MAX) {
            send({ type: "error", code: "rate_limited" });
            return;
          }

          const result = hub.intent(userId, message.intent);
          if (!result.ok) send({ type: "error", code: result.error });
          return;
        }

        case "leave": {
          if (hub.leaveRoom(userId)) send({ type: "left" });
          else send({ type: "error", code: "not_in_match" });
          return;
        }
      }
    };

    socket.on("message", (raw: RawData) => {
      void handleMessage(raw.toString());
    });

    socket.on("close", () => {
      if (userId) hub.disconnect(userId);
    });

    socket.on("error", (error: Error) => {
      request.log.warn({ err: error }, "Realtime socket error");
    });
  });
}
