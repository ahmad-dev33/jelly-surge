import { recordMatch, type RecordMatchOutcome } from "../services/matchSettlement.js";
import type { RoomResult } from "./room.js";

/**
 * Turn a finished authoritative room into a persisted match with JELLY
 * rewards, missions and Elo.
 *
 * This is safe because the room already ran the deterministic simulation:
 * `winner`, `captures` and `events` all come from server state, never from a
 * client payload. Abandoned rooms are never paid.
 */
export function settleRoomMatch(result: RoomResult): RecordMatchOutcome | null {
  if (result.abandoned || !result.winner) return null;

  return recordMatch({
    id: result.roomId,
    mode: "online",
    levelIndex: result.levelIndex,
    durationMs: Math.max(1_000, Math.round(result.durationMs)),
    players: result.players.map((player) => ({
      userId: player.userId,
      side: player.side,
      captures: result.captures[player.side],
      result: player.side === result.winner ? "win" : "loss"
    })),
    metadata: {
      source: "realtime",
      seed: result.seed,
      checksum: result.checksum,
      finalTick: result.finalTick,
      events: result.events
    }
  });
}
