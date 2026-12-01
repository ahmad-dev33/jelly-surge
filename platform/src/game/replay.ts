/**
 * Replay engine.
 *
 * A match is stored as `(levelIndex, mode, seed, events[])`. Re-running the
 * deterministic simulation from that record must produce the exact same final
 * checksum. This is how disputes and suspicious wins are reviewed: we never
 * trust a client-supplied result, only the replay.
 */

import type { Owner } from "./levels.js";
import {
  applyIntent,
  checksum,
  createMatch,
  step,
  type SimIntent,
  type SimState
} from "./sim.js";

export interface ReplayEvent {
  /** Tick at which the intent was accepted by the server. */
  tick: number;
  /** Owner that issued the intent (server-mapped, not client-supplied). */
  owner: Owner;
  intent: SimIntent;
}

export interface ReplayOptions {
  levelIndex: number;
  mode?: "solo" | "online";
  seed: number;
  events: ReplayEvent[];
  /** Number of ticks to simulate at most. */
  durationTicks: number;
}

export interface RejectedEvent {
  index: number;
  tick: number;
  error: string;
}

export interface ReplayResult {
  state: SimState;
  accepted: number;
  rejected: RejectedEvent[];
  checksum: string;
}

export function replay(options: ReplayOptions): ReplayResult {
  const state = createMatch({
    levelIndex: options.levelIndex,
    mode: options.mode ?? "solo",
    seed: options.seed
  });

  const ordered = options.events
    .map((event, index) => ({ event, index }))
    .sort((a, b) => a.event.tick - b.event.tick || a.index - b.index);

  const rejected: RejectedEvent[] = [];
  let accepted = 0;
  let cursor = 0;

  const duration = Math.max(0, Math.trunc(options.durationTicks));

  while (state.tick < duration && state.phase === "playing") {
    while (cursor < ordered.length && ordered[cursor]!.event.tick <= state.tick) {
      const { event, index } = ordered[cursor]!;
      cursor += 1;

      // An intent stamped in the past cannot be applied reproducibly.
      if (event.tick < state.tick) {
        rejected.push({ index, tick: event.tick, error: "stale_event" });
        continue;
      }

      const result = applyIntent(state, event.owner, event.intent);
      if (result.ok) {
        accepted += 1;
      } else {
        rejected.push({ index, tick: event.tick, error: result.error ?? "rejected" });
      }
    }

    step(state);
  }

  // Events after the hard stop are reported but never applied.
  for (; cursor < ordered.length; cursor += 1) {
    const { event, index } = ordered[cursor]!;
    rejected.push({ index, tick: event.tick, error: "after_match_end" });
  }

  return {
    state,
    accepted,
    rejected,
    checksum: checksum(state)
  };
}

export interface MatchReport {
  levelIndex: number;
  mode: "solo" | "online";
  seed: number;
  durationTicks: number;
  events: ReplayEvent[];
}

export interface VerificationResult {
  valid: boolean;
  expected: string;
  actual: string;
}

/** Compare a submitted report against a server-side recomputation. */
export function verifyReport(report: MatchReport, expectedChecksum: string): VerificationResult {
  const result = replay(report);
  return {
    valid: result.checksum === expectedChecksum,
    expected: expectedChecksum,
    actual: result.checksum
  };
}
