/**
 * Generate a deterministic winning replay fixture for smoke tests.
 * Run: npx tsx scripts/make-win-fixture.ts
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { applyIntent, createMatch, step, type SimIntent } from "../src/game/sim.js";
import type { ReplayEvent } from "../src/game/replay.js";

const LEVEL = 0;
const SEED = 20261121;

const state = createMatch({ levelIndex: LEVEL, mode: "online", seed: SEED });
const events: ReplayEvent[] = [];

const push = (tick: number, intent: SimIntent): void => {
  const result = applyIntent(state, "player", intent);
  if (result.ok) events.push({ tick, owner: "player", intent });
};

for (let tick = 0; tick < 60_000 && state.phase === "playing"; tick += 1) {
  if (state.tick % 40 === 0) {
    const own = state.bases
      .filter((base) => base.owner === "player")
      .sort((a, b) => b.units - a.units);
    const total = own.reduce((sum, base) => sum + base.units, 0);

    const strongest = own[0];
    if (strongest && strongest.level < 4) {
      const cost = 18 + strongest.level * 17;
      if (strongest.units > cost + 40 && total > 110) {
        push(state.tick, { type: "upgrade", baseId: strongest.id });
      }
    }

    const enemy = state.bases.filter((base) => base.owner === "enemy");
    const neutral = state.bases.filter((base) => base.owner === "neutral");

    // Build income first, then attack in one decisive wave.
    if (neutral.length > 0 && total >= 28) {
      const target = neutral.sort((a, b) => a.units - b.units)[0]!;
      const source = own[0]!;
      push(state.tick, {
        type: "send",
        sourceId: source.id,
        targetId: target.id,
        ratio: 1
      });
    } else if (enemy.length > 0 && total >= 90) {
      const target = enemy.sort((a, b) => a.units - b.units)[0]!;
      for (const base of own) {
        if (base.units >= 12) {
          push(state.tick, {
            type: "send",
            sourceId: base.id,
            targetId: target.id,
            ratio: 1
          });
        }
      }
    }
  }

  step(state);
}

mkdirSync("src/game/fixtures", { recursive: true });
const fixture = {
  description: "Deterministic player win on Lagoon 1 (online mode, no AI).",
  levelIndex: LEVEL,
  seed: SEED,
  durationTicks: state.tick,
  finalPhase: state.phase,
  finalWinner: state.winner,
  captures: state.captures,
  events
};

writeFileSync("src/game/fixtures/win-replay.json", JSON.stringify(fixture, null, 2));
console.log(
  `phase=${state.phase} winner=${state.winner} ticks=${state.tick} events=${events.length} captures=${JSON.stringify(state.captures)}`
);
