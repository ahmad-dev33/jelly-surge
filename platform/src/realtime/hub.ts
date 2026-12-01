import { randomInt, randomUUID } from "node:crypto";
import { LEVELS } from "../game/levels.js";
import { TICK_RATE, type SimIntent } from "../game/sim.js";
import { MatchRoom, type RoomResult, type RoomSide, type RoomTransport } from "./room.js";

/**
 * Matchmaking + room lifecycle.
 *
 * The hub is transport agnostic: sockets register themselves as a
 * `RoomTransport`, and the hub only calls `send`. That keeps the whole
 * matchmaking flow testable without opening real sockets.
 */

export interface QueueTicket {
  userId: string;
  levelIndex?: number;
  joinedAt: number;
}

/**
 * Injectable randomness so tests can reproduce a specific room. Production
 * uses `node:crypto` (never `Math.random`).
 */
export interface HubRandom {
  level: (count: number) => number;
  seed: () => number;
  side: () => number;
}

export interface HubOptions {
  /** Called once a room ends with a winner. Abandoned rooms are never settled. */
  settle?: (result: RoomResult) => void;
  /** Tick rooms from a timer (disabled in tests, which call `tickRoom`). */
  autoTick?: boolean;
  tickIntervalMs?: number;
  disconnectGraceMs?: number;
  now?: () => number;
  random?: HubRandom;
}

export interface HubStats {
  connected: number;
  queued: number;
  rooms: number;
}

const ROOM_PREFIX = "rt_";

export class RealtimeHub {
  private readonly transports = new Map<string, RoomTransport>();
  private readonly queue: QueueTicket[] = [];
  private readonly rooms = new Map<string, MatchRoom>();
  private readonly userRoom = new Map<string, string>();
  private readonly tickTimers = new Map<string, NodeJS.Timeout>();
  private readonly disconnectTimers = new Map<string, NodeJS.Timeout>();

  private readonly settle?: (result: RoomResult) => void;
  private readonly autoTick: boolean;
  private readonly tickIntervalMs: number;
  private readonly disconnectGraceMs: number;
  private readonly now: () => number;
  private readonly random: HubRandom;

  constructor(options: HubOptions = {}) {
    this.settle = options.settle;
    this.autoTick = options.autoTick ?? true;
    this.tickIntervalMs = options.tickIntervalMs ?? Math.round(1000 / TICK_RATE);
    this.disconnectGraceMs = options.disconnectGraceMs ?? 15_000;
    this.now = options.now ?? (() => Date.now());
    this.random =
      options.random ?? {
        level: (count) => randomInt(count),
        seed: () => randomInt(1, 2 ** 31 - 1),
        side: () => randomInt(2)
      };
  }

  connect(userId: string, transport: RoomTransport): void {
    this.transports.set(userId, transport);
    this.clearDisconnectTimer(userId);

    const roomId = this.userRoom.get(userId);
    if (roomId) {
      this.rooms.get(roomId)?.resync(userId);
    }
  }

  send(userId: string, payload: unknown): void {
    this.transports.get(userId)?.send(userId, payload);
  }

  enqueue(
    userId: string,
    transport: RoomTransport,
    levelIndex?: number
  ): { ok: true; queued: boolean } | { ok: false; error: string } {
    if (this.userRoom.has(userId)) {
      return { ok: false, error: "already_in_match" };
    }

    this.transports.set(userId, transport);
    this.clearDisconnectTimer(userId);

    const existing = this.queue.find((ticket) => ticket.userId === userId);
    if (existing) {
      if (levelIndex !== undefined) existing.levelIndex = levelIndex;
      return { ok: true, queued: true };
    }

    this.queue.push({
      userId,
      joinedAt: this.now(),
      ...(levelIndex !== undefined ? { levelIndex } : {})
    });

    this.pairWaiting();
    return { ok: true, queued: true };
  }

  dequeue(userId: string): boolean {
    const index = this.queue.findIndex((ticket) => ticket.userId === userId);
    if (index === -1) return false;
    this.queue.splice(index, 1);
    return true;
  }

  intent(userId: string, intent: SimIntent): { ok: true } | { ok: false; error: string } {
    const room = this.roomFor(userId);
    if (!room) return { ok: false, error: "not_in_match" };
    return room.submitIntent(userId, intent);
  }

  leaveRoom(userId: string): boolean {
    const room = this.roomFor(userId);
    if (!room) return false;
    room.abandon("player_left");
    return true;
  }

  disconnect(userId: string): void {
    this.transports.delete(userId);
    this.dequeue(userId);

    if (!this.userRoom.has(userId)) return;

    this.clearDisconnectTimer(userId);
    const timer = setTimeout(() => this.expire(userId), this.disconnectGraceMs);
    timer.unref?.();
    this.disconnectTimers.set(userId, timer);
  }

  /** Force the disconnect grace period to end now (also used by tests). */
  expire(userId: string): void {
    this.disconnectTimers.delete(userId);
    if (this.transports.has(userId)) return;

    const room = this.roomFor(userId);
    room?.abandon("disconnected");
  }

  roomFor(userId: string): MatchRoom | undefined {
    const roomId = this.userRoom.get(userId);
    return roomId ? this.rooms.get(roomId) : undefined;
  }

  tickRoom(roomId: string): void {
    this.rooms.get(roomId)?.advance();
  }

  stats(): HubStats {
    return {
      connected: this.transports.size,
      queued: this.queue.length,
      rooms: this.rooms.size
    };
  }

  close(): void {
    for (const timer of this.tickTimers.values()) clearInterval(timer);
    for (const timer of this.disconnectTimers.values()) clearTimeout(timer);
    this.tickTimers.clear();
    this.disconnectTimers.clear();
    this.rooms.clear();
    this.userRoom.clear();
    this.queue.length = 0;
  }

  private pairWaiting(): void {
    while (this.queue.length >= 2) {
      const first = this.queue.shift()!;
      const second = this.queue.shift()!;

      // A ticket can remain after a disconnect race; drop it and retry.
      if (!this.transports.has(first.userId) || !this.transports.has(second.userId)) {
        if (this.transports.has(first.userId)) this.queue.unshift(first);
        if (this.transports.has(second.userId)) this.queue.unshift(second);
        return;
      }

      this.createRoom(first, second);
    }
  }

  private createRoom(first: QueueTicket, second: QueueTicket): void {
    const levelIndex =
      first.levelIndex ?? second.levelIndex ?? this.random.level(LEVELS.length);
    const seed = this.random.seed();
    const firstSide: RoomSide = this.random.side() === 0 ? "player" : "enemy";
    const players = [
      { userId: first.userId, side: firstSide },
      { userId: second.userId, side: firstSide === "player" ? ("enemy" as const) : ("player" as const) }
    ];

    const transport: RoomTransport = {
      send: (userId, payload) => this.send(userId, payload)
    };

    const room = new MatchRoom({
      id: `${ROOM_PREFIX}${randomUUID()}`,
      levelIndex,
      seed,
      players,
      transport,
      now: this.now,
      onFinish: (result) => this.finishRoom(result)
    });

    this.rooms.set(room.id, room);
    for (const player of players) {
      this.userRoom.set(player.userId, room.id);
    }

    room.start();

    if (this.autoTick) {
      const timer = setInterval(() => room.advance(), this.tickIntervalMs);
      timer.unref?.();
      this.tickTimers.set(room.id, timer);
    }
  }

  private finishRoom(result: RoomResult): void {
    const timer = this.tickTimers.get(result.roomId);
    if (timer) clearInterval(timer);
    this.tickTimers.delete(result.roomId);

    this.rooms.delete(result.roomId);

    for (const player of result.players) {
      if (this.userRoom.get(player.userId) === result.roomId) {
        this.userRoom.delete(player.userId);
      }
      this.clearDisconnectTimer(player.userId);
    }

    if (!result.abandoned && result.winner) {
      this.settle?.(result);
    }
  }

  private clearDisconnectTimer(userId: string): void {
    const timer = this.disconnectTimers.get(userId);
    if (timer) clearTimeout(timer);
    this.disconnectTimers.delete(userId);
  }
}
