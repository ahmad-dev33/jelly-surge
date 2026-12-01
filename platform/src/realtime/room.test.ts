import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { ReplayEvent } from "../game/replay.js";
import { replay } from "../game/replay.js";
import { MatchRoom, type RoomResult, type RoomTransport } from "./room.js";
import { RealtimeHub } from "./hub.js";

interface WinFixture {
  levelIndex: number;
  seed: number;
  durationTicks: number;
  captures: { player: number; enemy: number };
  events: ReplayEvent[];
}

interface Message {
  type: string;
  [key: string]: unknown;
}

function loadWinFixture(): WinFixture {
  const url = new URL("../game/fixtures/win-replay.json", import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as WinFixture;
}

function recorder(): {
  transport: RoomTransport;
  messagesFor: (userId: string) => Message[];
} {
  const messages = new Map<string, Message[]>();

  return {
    transport: {
      send(userId, payload) {
        const list = messages.get(userId) ?? [];
        list.push(payload as Message);
        messages.set(userId, list);
      }
    },
    messagesFor(userId) {
      return messages.get(userId) ?? [];
    }
  };
}

/**
 * Feed the known winning replay into a live room tick by tick. The room must
 * reproduce exactly the same final state without ever seeing a reported result.
 */
function playFixture(room: MatchRoom, userId: string, fixture: WinFixture): void {
  let index = 0;

  while (room.status === "playing") {
    while (index < fixture.events.length && fixture.events[index]!.tick === room.tick) {
      const event = fixture.events[index]!;
      index += 1;
      const accepted = room.submitIntent(userId, event.intent);
      assert.equal(accepted.ok, true);
    }
    room.advance();
  }
}

test("a room reproduces a known win and emits match_end", () => {
  const fixture = loadWinFixture();
  const rec = recorder();
  const results: RoomResult[] = [];
  let clock = 1_000;

  const room = new MatchRoom({
    id: "rt_fixture",
    levelIndex: fixture.levelIndex,
    seed: fixture.seed,
    players: [
      { userId: "alice", side: "player" },
      { userId: "bob", side: "enemy" }
    ],
    transport: rec.transport,
    onFinish: (result) => results.push(result),
    now: () => clock
  });

  room.start();
  playFixture(room, "alice", fixture);
  clock += 50;

  const result = room.getResult();
  assert.ok(result);
  assert.equal(result.winner, "player");
  assert.deepEqual(result.captures, fixture.captures);
  assert.equal(result.events.length, fixture.events.length);
  assert.equal(result.finalTick, fixture.durationTicks);

  const replayed = replay({
    levelIndex: fixture.levelIndex,
    mode: "online",
    seed: fixture.seed,
    events: fixture.events,
    durationTicks: fixture.durationTicks
  });
  assert.equal(result.checksum, replayed.checksum);

  assert.equal(results.length, 1);
  assert.ok(
    rec.messagesFor("alice").some((message) => message.type === "match_start" && message.side === "player")
  );
  assert.ok(
    rec.messagesFor("bob").some((message) => message.type === "match_start" && message.side === "enemy")
  );
  assert.ok(rec.messagesFor("alice").some((message) => message.type === "match_end"));
  assert.ok(rec.messagesFor("bob").some((message) => message.type === "match_end"));
});

test("invalid intents are reported and never recorded", () => {
  const rec = recorder();
  const room = new MatchRoom({
    id: "rt_invalid",
    levelIndex: 0,
    seed: 7,
    players: [
      { userId: "alice", side: "player" },
      { userId: "bob", side: "enemy" }
    ],
    transport: rec.transport
  });

  room.start();

  // Bob is the enemy; b0 belongs to Alice.
  const queued = room.submitIntent("bob", {
    type: "send",
    sourceId: "b0",
    targetId: "b2",
    ratio: 1
  });
  assert.equal(queued.ok, true);

  room.advance();

  const rejected = rec.messagesFor("bob").find((message) => message.type === "intent_rejected");
  assert.ok(rejected);
  assert.equal(rejected.error, "wrong_owner");
  assert.equal(room.getResult(), null);
  assert.equal(room.tick, 1);
});

test("abandoning a room never produces a winner", () => {
  const rec = recorder();
  const results: RoomResult[] = [];
  const room = new MatchRoom({
    id: "rt_abandon",
    levelIndex: 0,
    seed: 11,
    players: [
      { userId: "alice", side: "player" },
      { userId: "bob", side: "enemy" }
    ],
    transport: rec.transport,
    onFinish: (result) => results.push(result)
  });

  room.start();
  room.abandon("disconnected");

  assert.equal(room.status, "abandoned");
  assert.equal(results.length, 1);
  assert.equal(results[0]!.abandoned, true);
  assert.equal(results[0]!.winner, null);
  assert.ok(rec.messagesFor("alice").some((message) => message.type === "match_abandoned"));
  assert.ok(rec.messagesFor("bob").some((message) => message.type === "match_abandoned"));
});

test("matchmaking pairs two players and settles the room once", () => {
  const fixture = loadWinFixture();
  const alice = recorder();
  const bob = recorder();
  const settled: RoomResult[] = [];
  let clock = 5_000;

  const hub = new RealtimeHub({
    autoTick: false,
    settle: (result) => settled.push(result),
    now: () => clock,
    random: {
      level: () => fixture.levelIndex,
      seed: () => fixture.seed,
      side: () => 0
    }
  });

  hub.connect("alice", alice.transport);
  hub.connect("bob", bob.transport);

  assert.equal(hub.enqueue("alice", alice.transport).ok, true);
  assert.equal(hub.enqueue("bob", bob.transport).ok, true);
  assert.deepEqual(hub.stats(), { connected: 2, queued: 0, rooms: 1 });

  const room = hub.roomFor("alice");
  assert.ok(room);
  assert.equal(hub.roomFor("bob"), room);

  const playerUserId = room.sideOf("alice") === "player" ? "alice" : "bob";

  playFixture(room, playerUserId, fixture);

  assert.equal(settled.length, 1);
  assert.equal(settled[0]!.winner, "player");
  assert.equal(settled[0]!.captures.player, fixture.captures.player);
  assert.equal(hub.stats().rooms, 0);
});

test("a disconnect abandons the room after the grace period without paying", () => {
  const alice = recorder();
  const bob = recorder();
  const settled: RoomResult[] = [];

  const hub = new RealtimeHub({
    autoTick: false,
    settle: (result) => settled.push(result),
    disconnectGraceMs: 10_000_000
  });

  hub.connect("alice", alice.transport);
  hub.connect("bob", bob.transport);
  hub.enqueue("alice", alice.transport);
  hub.enqueue("bob", bob.transport);

  const room = hub.roomFor("alice");
  assert.ok(room);

  hub.disconnect("alice");
  hub.expire("alice");

  assert.equal(room.status, "abandoned");
  assert.equal(settled.length, 0);
  assert.equal(hub.stats().rooms, 0);
  assert.ok(bob.messagesFor("bob").some((message) => message.type === "match_abandoned"));
});

test("reconnecting inside the grace period resumes the same room", () => {
  const alice = recorder();
  const bob = recorder();

  const hub = new RealtimeHub({
    autoTick: false,
    disconnectGraceMs: 10_000_000
  });

  hub.connect("alice", alice.transport);
  hub.connect("bob", bob.transport);
  hub.enqueue("alice", alice.transport);
  hub.enqueue("bob", bob.transport);

  const room = hub.roomFor("alice");
  assert.ok(room);

  const startsBefore = alice.messagesFor("alice").filter((m) => m.type === "match_start").length;

  hub.disconnect("alice");
  assert.equal(hub.roomFor("alice"), room);

  hub.connect("alice", alice.transport);
  hub.expire("alice");

  assert.equal(room.status, "playing");
  const startsAfter = alice.messagesFor("alice").filter((m) => m.type === "match_start").length;
  assert.equal(startsAfter, startsBefore + 1);
});

test("enqueue is rejected while a player is already in a match", () => {
  const alice = recorder();
  const bob = recorder();
  const carol = recorder();

  const hub = new RealtimeHub({ autoTick: false });

  hub.connect("alice", alice.transport);
  hub.connect("bob", bob.transport);
  hub.connect("carol", carol.transport);
  hub.enqueue("alice", alice.transport);
  hub.enqueue("bob", bob.transport);

  const result = hub.enqueue("alice", alice.transport);
  assert.deepEqual(result, { ok: false, error: "already_in_match" });
  assert.equal(hub.stats().queued, 0);

  hub.close();
});
