import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LEVELS } from "./levels.js";
import { replay } from "./replay.js";
import {
  applyIntent,
  checksum,
  createMatch,
  getBase,
  step,
  upgradeCost,
  type SimState
} from "./sim.js";

interface WinFixture {
  levelIndex: number;
  seed: number;
  durationTicks: number;
  events: Parameters<typeof replay>[0]["events"];
  captures: { player: number; enemy: number };
}

function loadWinFixture(): WinFixture {
  const url = new URL("./fixtures/win-replay.json", import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as WinFixture;
}

function runTicks(state: SimState, ticks: number): void {
  for (let index = 0; index < ticks && state.phase === "playing"; index += 1) {
    step(state);
  }
}

test("same seed and same inputs produce the same checksum", () => {
  const first = createMatch({ levelIndex: 2, mode: "solo", seed: 4242 });
  const second = createMatch({ levelIndex: 2, mode: "solo", seed: 4242 });

  runTicks(first, 600);
  runTicks(second, 600);

  assert.equal(checksum(first), checksum(second));
  assert.equal(first.tick, second.tick);
});

test("different seeds produce different AI behaviour", () => {
  const first = createMatch({ levelIndex: 0, mode: "solo", seed: 1 });
  const second = createMatch({ levelIndex: 0, mode: "solo", seed: 999_331 });

  runTicks(first, 400);
  runTicks(second, 400);

  assert.notEqual(checksum(first), checksum(second));
});

test("send moves units from source into in-flight blobs", () => {
  const state = createMatch({ levelIndex: 0, mode: "online", seed: 7 });
  const source = getBase(state, "b0")!;
  const before = source.units;

  const result = applyIntent(state, "player", {
    type: "send",
    sourceId: "b0",
    targetId: "b2",
    ratio: 1
  });

  assert.equal(result.ok, true);
  assert.equal(source.units, before - Math.floor(before * 1));
  assert.ok(state.blobs.length >= 5);
  assert.ok(state.blobs.every((blob) => blob.owner === "player" && blob.targetId === "b2"));
});

test("a large attack captures a neutral base", () => {
  const state = createMatch({ levelIndex: 0, mode: "online", seed: 11 });
  const target = getBase(state, "b2")!;
  target.units = 6;

  const result = applyIntent(state, "player", {
    type: "send",
    sourceId: "b0",
    targetId: "b2",
    ratio: 1
  });
  assert.equal(result.ok, true);

  runTicks(state, 200);
  assert.equal(getBase(state, "b2")!.owner, "player");
  assert.equal(state.captures.player, 1);
  assert.equal(state.phase, "playing");
});

test("send rejects invalid ownership and ratios", () => {
  const state = createMatch({ levelIndex: 0, mode: "online", seed: 3 });

  assert.equal(
    applyIntent(state, "player", { type: "send", sourceId: "b1", targetId: "b2", ratio: 1 }).error,
    "wrong_owner"
  );
  assert.equal(
    applyIntent(state, "player", { type: "send", sourceId: "b0", targetId: "b0", ratio: 1 }).error,
    "same_base"
  );
  assert.equal(
    applyIntent(state, "player", { type: "send", sourceId: "b0", targetId: "b2", ratio: 0 }).error,
    "invalid_ratio"
  );
  assert.equal(
    applyIntent(state, "player", { type: "send", sourceId: "b0", targetId: "b2", ratio: 1.5 }).error,
    "invalid_ratio"
  );
  assert.equal(
    applyIntent(state, "player", { type: "send", sourceId: "missing", targetId: "b2", ratio: 1 }).error,
    "unknown_base"
  );

  const weak = createMatch({ levelIndex: 0, mode: "online", seed: 3 });
  weak.bases[0]!.units = 3;
  assert.equal(
    applyIntent(weak, "player", { type: "send", sourceId: "b0", targetId: "b2", ratio: 0.5 }).error,
    "too_few_units"
  );
});

test("upgrade spends units, raises level and cap", () => {
  const state = createMatch({ levelIndex: 0, mode: "online", seed: 5 });
  const base = getBase(state, "b0")!;
  base.units = 100;
  const cost = upgradeCost(base);

  const result = applyIntent(state, "player", { type: "upgrade", baseId: "b0" });
  assert.equal(result.ok, true);
  assert.equal(base.level, 2);
  assert.equal(Math.round(base.units), 100 - cost);
  assert.equal(base.cap, 34 + 2 * 22);
});

test("upgrade rejects max level and insufficient units", () => {
  const state = createMatch({ levelIndex: 0, mode: "online", seed: 5 });
  const base = getBase(state, "b0")!;

  assert.equal(
    applyIntent(state, "player", { type: "upgrade", baseId: "b0" }).error,
    "not_enough_units"
  );

  base.level = 4;
  base.cap = 34 + 4 * 22;
  base.units = 100;
  assert.equal(
    applyIntent(state, "player", { type: "upgrade", baseId: "b0" }).error,
    "max_level"
  );
});

test("eliminating the enemy ends the match", () => {
  const state = createMatch({ levelIndex: 0, mode: "solo", seed: 9 });
  for (const base of state.bases) {
    if (base.owner === "enemy") base.owner = "neutral";
  }

  step(state);
  assert.equal(state.phase, "won");
  assert.equal(state.winner, "player");

  // A finished match must ignore further intents.
  const result = applyIntent(state, "player", {
    type: "send",
    sourceId: "b0",
    targetId: "b2",
    ratio: 0.5
  });
  assert.equal(result.error, "not_playing");
});

test("losing all bases and blobs ends the match", () => {
  const state = createMatch({ levelIndex: 0, mode: "online", seed: 9 });
  for (const base of state.bases) {
    if (base.owner === "player") base.owner = "neutral";
  }

  step(state);
  assert.equal(state.phase, "lost");
  assert.equal(state.winner, "enemy");
});

test("replay is reproducible and reports rejected events", () => {
  const events = [
    { tick: 0, owner: "player" as const, intent: { type: "send" as const, sourceId: "b0", targetId: "b2", ratio: 1 } },
    { tick: 120, owner: "player" as const, intent: { type: "send" as const, sourceId: "b0", targetId: "b1", ratio: 0.5 } },
    // Stamped before it was applied: the server would never accept this.
    { tick: -1, owner: "player" as const, intent: { type: "send" as const, sourceId: "b0", targetId: "b2", ratio: 1 } }
  ];

  const config = { levelIndex: 0, mode: "online" as const, seed: 1234, events, durationTicks: 400 };
  const first = replay(config);
  const second = replay(config);

  assert.equal(first.checksum, second.checksum);
  assert.equal(first.accepted, 2);
  assert.equal(first.rejected.length, 1);
  assert.equal(first.rejected[0]!.error, "stale_event");
});

test("replay marks events after the hard stop as rejected", () => {
  const result = replay({
    levelIndex: 0,
    mode: "online",
    seed: 1,
    durationTicks: 10,
    events: [
      { tick: 50, owner: "player", intent: { type: "send", sourceId: "b0", targetId: "b2", ratio: 1 } }
    ]
  });

  assert.equal(result.accepted, 0);
  assert.equal(result.rejected[0]!.error, "after_match_end");
});

test("known winning replay fixture stays valid", () => {
  const fixture = loadWinFixture();

  const result = replay({
    levelIndex: fixture.levelIndex,
    mode: "online",
    seed: fixture.seed,
    events: fixture.events,
    durationTicks: fixture.durationTicks
  });

  assert.equal(result.accepted, fixture.events.length);
  assert.equal(result.rejected.length, 0);
  assert.equal(result.state.phase, "won");
  assert.equal(result.state.winner, "player");
  assert.deepEqual(result.state.captures, fixture.captures);
});

test("level catalogue is stable", () => {
  assert.equal(LEVELS.length, 5);
  assert.deepEqual(
    LEVELS.map((level) => level.id),
    ["lagoon_1", "reef_2", "bloom_3", "current_4", "pulse_5"]
  );
  assert.ok(LEVELS.every((level) => level.bases.length >= 3));
});
