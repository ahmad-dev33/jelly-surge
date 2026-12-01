import {
  applyIntent,
  checksum,
  createMatch,
  MAX_MATCH_TICKS,
  snapshot,
  step,
  TICK_RATE,
  type SimIntent,
  type SimState,
  type Snapshot
} from "../game/sim.js";
import type { ReplayEvent } from "../game/replay.js";

/**
 * One authoritative match.
 *
 * The room owns the only copy of the simulation state. Clients receive
 * snapshots and send intents; the room stamps every accepted intent with the
 * current tick so the match can be replayed later from `(levelIndex, seed,
 * events)`.
 */

export type RoomSide = "player" | "enemy";
export type RoomStatus = "playing" | "finished" | "abandoned";

export interface RoomPlayer {
  userId: string;
  side: RoomSide;
}

export interface RoomResult {
  roomId: string;
  levelIndex: number;
  seed: number;
  winner: RoomSide | null;
  captures: { player: number; enemy: number };
  finalTick: number;
  checksum: string;
  durationMs: number;
  events: ReplayEvent[];
  abandoned: boolean;
  players: RoomPlayer[];
}

export interface RoomTransport {
  send(userId: string, payload: unknown): void;
}

export interface MatchRoomOptions {
  id: string;
  levelIndex: number;
  seed: number;
  players: RoomPlayer[];
  transport: RoomTransport;
  onFinish?: (result: RoomResult) => void;
  now?: () => number;
  maxQueuedIntents?: number;
}

interface QueuedIntent {
  userId: string;
  side: RoomSide;
  intent: SimIntent;
}

const DEFAULT_MAX_QUEUED_INTENTS = 64;

function opposite(side: RoomSide): RoomSide {
  return side === "player" ? "enemy" : "player";
}

export class MatchRoom {
  readonly id: string;
  readonly levelIndex: number;
  readonly seed: number;
  readonly players: RoomPlayer[];

  private readonly state: SimState;
  private readonly transport: RoomTransport;
  private readonly onFinish?: (result: RoomResult) => void;
  private readonly now: () => number;
  private readonly maxQueuedIntents: number;

  private queue: QueuedIntent[] = [];
  private events: ReplayEvent[] = [];
  private startedAt = 0;
  private currentStatus: RoomStatus = "playing";
  private result: RoomResult | null = null;

  constructor(options: MatchRoomOptions) {
    if (options.players.length !== 2) {
      throw new Error("A match room needs exactly two players");
    }

    const sides = new Set(options.players.map((player) => player.side));
    if (sides.size !== 2) {
      throw new Error("Room players must be on different sides");
    }

    const ids = new Set(options.players.map((player) => player.userId));
    if (ids.size !== options.players.length) {
      throw new Error("A player can only appear once per room");
    }

    this.id = options.id;
    this.levelIndex = options.levelIndex;
    this.seed = options.seed;
    this.players = options.players.map((player) => ({ ...player }));
    this.transport = options.transport;
    this.onFinish = options.onFinish;
    this.now = options.now ?? (() => Date.now());
    this.maxQueuedIntents = options.maxQueuedIntents ?? DEFAULT_MAX_QUEUED_INTENTS;

    this.state = createMatch({
      levelIndex: options.levelIndex,
      mode: "online",
      seed: options.seed
    });
  }

  get status(): RoomStatus {
    return this.currentStatus;
  }

  get tick(): number {
    return this.state.tick;
  }

  getState(): SimState {
    return this.state;
  }

  sideOf(userId: string): RoomSide | null {
    return this.players.find((player) => player.userId === userId)?.side ?? null;
  }

  opponentOf(userId: string): RoomPlayer | null {
    const side = this.sideOf(userId);
    if (!side) return null;
    return this.players.find((player) => player.side === opposite(side)) ?? null;
  }

  /** Send the match header and the current snapshot to one player (join or reconnect). */
  resync(userId: string): void {
    const side = this.sideOf(userId);
    if (!side) return;

    this.transport.send(userId, {
      type: "match_start",
      roomId: this.id,
      side,
      levelIndex: this.levelIndex,
      seed: this.seed,
      tickRate: TICK_RATE,
      players: this.players,
      state: snapshot(this.state)
    });
  }

  start(): void {
    if (this.startedAt === 0) {
      this.startedAt = this.now();
    }
    for (const player of this.players) {
      this.resync(player.userId);
    }
  }

  /**
   * Queue an intent for the next tick. The simulation validates it at
   * application time; an invalid intent is reported back but never applied.
   */
  submitIntent(userId: string, intent: SimIntent): { ok: true } | { ok: false; error: string } {
    if (this.currentStatus !== "playing") {
      return { ok: false, error: "not_playing" };
    }

    const side = this.sideOf(userId);
    if (!side) {
      return { ok: false, error: "not_in_room" };
    }

    if (this.queue.length >= this.maxQueuedIntents) {
      return { ok: false, error: "too_many_intents" };
    }

    this.queue.push({ userId, side, intent });
    return { ok: true };
  }

  /** Advance exactly one fixed tick. */
  advance(): void {
    if (this.currentStatus !== "playing") return;

    const queued = this.queue;
    this.queue = [];

    for (const entry of queued) {
      const outcome = applyIntent(this.state, entry.side, entry.intent);
      if (outcome.ok) {
        this.events.push({
          tick: this.state.tick,
          owner: entry.side,
          intent: entry.intent
        });
      } else {
        this.transport.send(entry.userId, {
          type: "intent_rejected",
          error: outcome.error ?? "rejected",
          tick: this.state.tick
        });
      }
    }

    step(this.state);

    const live = snapshot(this.state);
    for (const player of this.players) {
      this.transport.send(player.userId, { type: "snapshot", snapshot: live });
    }

    if (this.state.phase !== "playing") {
      this.finish();
      return;
    }

    // A match that never resolves must not run (and broadcast) forever.
    if (this.state.tick >= MAX_MATCH_TICKS) {
      this.abandon("time_limit");
    }
  }

  /** End the match without a winner and without any reward. */
  abandon(reason: string): void {
    if (this.currentStatus !== "playing") return;

    this.currentStatus = "abandoned";
    this.result = this.buildResult(true);

    for (const player of this.players) {
      this.transport.send(player.userId, {
        type: "match_abandoned",
        roomId: this.id,
        reason
      });
    }

    this.onFinish?.(this.result);
  }

  getResult(): RoomResult | null {
    return this.result;
  }

  private finish(): void {
    this.currentStatus = "finished";
    this.result = this.buildResult(false);

    for (const player of this.players) {
      this.transport.send(player.userId, {
        type: "match_end",
        roomId: this.id,
        winner: this.result.winner,
        side: this.sideOf(player.userId),
        captures: this.result.captures,
        finalTick: this.result.finalTick,
        durationMs: this.result.durationMs,
        checksum: this.result.checksum,
        eventCount: this.result.events.length
      });
    }

    this.onFinish?.(this.result);
  }

  private buildResult(abandoned: boolean): RoomResult {
    return {
      roomId: this.id,
      levelIndex: this.levelIndex,
      seed: this.seed,
      winner: abandoned ? null : this.state.winner === "neutral" ? null : this.state.winner,
      captures: { ...this.state.captures },
      finalTick: this.state.tick,
      checksum: checksum(this.state),
      durationMs: Math.max(0, this.now() - this.startedAt),
      events: this.events.map((event) => ({
        tick: event.tick,
        owner: event.owner,
        intent: event.intent
      })),
      abandoned,
      players: this.players.map((player) => ({ ...player }))
    };
  }
}

/** Public snapshot helper so transports do not need to import the sim. */
export function roomSnapshot(room: MatchRoom): Snapshot {
  return snapshot(room.getState());
}
