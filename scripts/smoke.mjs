/*
  End-to-end smoke test for the Jelly Surge server.

  It starts a throwaway server on port 4199 with a temporary data directory,
  exercises the REST economy and the WebSocket matchmaking, then cleans up.

  Run with: npm test
*/

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.SMOKE_PORT || 4199);
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = await mkdtemp(path.join(tmpdir(), "jelly-smoke-"));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let logs = "";
const server = spawn(process.execPath, ["server.js"], {
  cwd: root,
  env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", DATA_DIR: dataDir },
  stdio: ["ignore", "pipe", "pipe"]
});
server.stdout.on("data", (chunk) => {
  logs += chunk.toString();
});
server.stderr.on("data", (chunk) => {
  logs += chunk.toString();
});

const passed = [];
function ok(name, detail = "") {
  passed.push(name);
  console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
}

async function api(pathname, options) {
  const response = await fetch(`${BASE}${pathname}`, options);
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

function post(pathname, body) {
  return api(pathname, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

async function waitForHealth() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const { status, data } = await api("/api/health");
      if (status === 200 && data.ok) return;
    } catch {
      // server not ready yet
    }
    await sleep(100);
  }
  throw new Error(`Server did not become healthy.\n${logs}`);
}

function connectWs(token) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${PORT}/online?token=${token}`);
    const messages = [];
    const timer = setTimeout(() => reject(new Error(`WebSocket timeout for ${token}`)), 6000);
    socket.addEventListener("open", () => {
      socket.send(JSON.stringify({ type: "hello", token, name: token }));
      socket.send(JSON.stringify({ type: "queue", levelIndex: 0 }));
    });
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      messages.push(message);
      if (message.type === "connected") {
        clearTimeout(timer);
        resolve({ socket, messages });
      }
    });
    socket.addEventListener("error", (error) => reject(error));
  });
}

function waitForType(client, type, timeout = 6000) {
  return new Promise((resolve, reject) => {
    const existing = client.messages.find((message) => message.type === type);
    if (existing) {
      resolve(existing);
      return;
    }
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${type}`)), timeout);
    const handler = (event) => {
      const message = JSON.parse(event.data);
      client.messages.push(message);
      if (message.type === type) {
        clearTimeout(timer);
        client.socket.removeEventListener("message", handler);
        resolve(message);
      }
    };
    client.socket.addEventListener("message", handler);
  });
}

async function run() {
  await waitForHealth();
  ok("server health");

  const alpha = "smoke-alpha-token-01";
  const bravo = "smoke-bravo-token-02";

  const profile = await api(`/api/profile?token=${alpha}`);
  assert.equal(profile.status, 200);
  assert.equal(profile.data.profile.gold, 300);
  assert.equal(profile.data.profile.rank.id, "bronze");
  ok("profile creation", `gold=${profile.data.profile.gold}`);

  const shop = await api("/api/shop");
  assert.equal(shop.data.skins.length, 7);
  assert.equal(shop.data.goldPacks.length, 4);
  ok("shop catalog");

  const bought = await post("/api/shop/gold", { token: alpha, packId: "adventurer" });
  assert.equal(bought.status, 200);
  assert.equal(bought.data.profile.gold, 6350);
  ok("demo gold pack", `gold=${bought.data.profile.gold}`);

  const skin = await post("/api/shop/skin", { token: alpha, skinId: "neon" });
  assert.equal(skin.status, 200);
  assert.equal(skin.data.profile.skin, "neon");
  assert.equal(skin.data.profile.gold, 5950);
  ok("skin purchase and equip");

  const ad = await post("/api/ads/create", {
    token: alpha,
    title: "Smoke test ad",
    text: "Testing the in-game advertising loop",
    link: "https://example.com",
    budget: 100
  });
  assert.equal(ad.status, 200);
  const adId = ad.data.ad.id;
  assert.equal(ad.data.profile.gold, 5850);
  ok("ad campaign creation", `adId=${adId}`);

  const feed = await api(`/api/ads/feed?token=${bravo}`);
  assert.equal(feed.data.ads.length, 1);
  ok("ad feed for other player");

  const selfView = await post("/api/ads/view", { token: alpha, adId });
  assert.equal(selfView.status, 400);
  ok("self-view rejected");

  const view = await post("/api/ads/view", { token: bravo, adId });
  assert.equal(view.status, 200);
  assert.equal(view.data.reward, 1);
  assert.equal(view.data.profile.gold, 301);
  ok("ad view reward", `gold=${view.data.profile.gold}`);

  const duplicate = await post("/api/ads/view", { token: bravo, adId });
  assert.equal(duplicate.status, 400);
  ok("duplicate daily view rejected");

  const click = await post("/api/ads/click", { token: bravo, adId });
  assert.equal(click.status, 200);
  assert.equal(click.data.reward, 3);
  assert.equal(click.data.link, "https://example.com");
  ok("ad click reward", `gold=${click.data.profile.gold}`);

  const match = await post("/api/match/result", {
    token: bravo,
    won: true,
    captures: 3,
    levelIndex: 2,
    mode: "solo"
  });
  assert.equal(match.status, 200);
  assert.ok(match.data.reward.goldGain > 0);
  assert.ok(match.data.reward.xpGain > 0);
  assert.equal(match.data.profile.wins, 1);
  ok("solo match reward", `gold+${match.data.reward.goldGain} xp+${match.data.reward.xpGain}`);

  const board = await api("/api/leaderboard");
  assert.equal(board.data.players.length, 2);
  ok("leaderboard", `top=${board.data.players[0].name}`);

  const claim = await post("/api/claims/request", {
    token: alpha,
    address: "0x1234567890abcdef1234567890abcdef12345678",
    amount: 500
  });
  assert.equal(claim.status, 200);
  assert.equal(claim.data.claim.status, "pending");
  assert.equal(claim.data.profile.gold, 5350);
  ok("blockchain claim queue", `claimId=${claim.data.claim.id}`);

  const badClaim = await post("/api/claims/request", {
    token: alpha,
    address: "not-an-address",
    amount: 500
  });
  assert.equal(badClaim.status, 400);
  ok("invalid wallet address rejected");

  const clientA = await connectWs(alpha);
  const clientB = await connectWs(bravo);
  const matchA = await waitForType(clientA, "match");
  const matchB = await waitForType(clientB, "match");
  assert.equal(matchA.room, matchB.room);
  assert.notEqual(matchA.side, matchB.side);
  ok("websocket matchmaking", `room=${matchA.room}`);

  clientA.socket.send(JSON.stringify({ type: "send", sourceId: "b0", targetId: "b1", ratio: 1 }));
  const relay = await waitForType(clientB, "send");
  assert.equal(relay.sourceId, "b0");
  ok("websocket move relay");

  clientB.socket.send(JSON.stringify({ type: "matchResult", won: true, captures: 2, levelIndex: 0 }));
  const reward = await waitForType(clientB, "reward");
  assert.ok(reward.reward.goldGain > 0);
  ok("online match reward", `gold+${reward.reward.goldGain}`);

  clientA.socket.close();
  clientB.socket.close();
}

let failure = null;
try {
  await run();
} catch (error) {
  failure = error;
  console.error(`FAIL ${error.message}`);
} finally {
  server.kill();
  await sleep(250);
  await rm(dataDir, { recursive: true, force: true });
}

if (failure) {
  console.error(logs);
  process.exitCode = 1;
} else {
  console.log(`\nAll ${passed.length} checks passed.`);
}
