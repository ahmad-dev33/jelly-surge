// End-to-end smoke test for the platform API.
// Usage: node scripts/smoke.mjs
import { readFileSync } from "node:fs";
import bs58 from "bs58";
import nacl from "tweetnacl";

const BASE = process.env.BASE_URL || "http://127.0.0.1:4300";
const SERVICE_KEY = process.env.SERVICE_KEY || "dev-service-key";

let passed = 0;
let failed = 0;

function check(label, condition, extra = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${label} ${extra}`);
  }
}

async function api(path, { method = "GET", body, token, headers = {} } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  return { status: response.status, data };
}

const stamp = Date.now();
const password = "SmokeTest12345";

console.log(`Testing ${BASE}\n`);

const health = await api("/v1/health");
check("health endpoint", health.status === 200 && health.data.ok === true);

const tokenInfo = await api("/v1/token");
check(
  "token metadata is public",
  tokenInfo.status === 200 && tokenInfo.data.token.symbol === "JELLY"
);
check(
  "emission is capped",
  tokenInfo.data.emission.dailyPlayerCap.amount === "5"
);

const alice = await api("/v1/auth/register", {
  method: "POST",
  body: { email: `alice.${stamp}@example.com`, password, displayName: `Alice${stamp % 10000}` }
});
check("register alice", alice.status === 201 && Boolean(alice.data.tokens.accessToken));

const bob = await api("/v1/auth/register", {
  method: "POST",
  body: { email: `bob.${stamp}@example.com`, password, displayName: `Bob${stamp % 10000}` }
});
check("register bob", bob.status === 201 && Boolean(bob.data.tokens.accessToken));

const aliceToken = alice.data.tokens.accessToken;
const bobToken = bob.data.tokens.accessToken;
const aliceId = alice.data.user.id;
const bobId = bob.data.user.id;

const duplicate = await api("/v1/auth/register", {
  method: "POST",
  body: { email: `alice.${stamp}@example.com`, password, displayName: "Dup" }
});
check("duplicate email rejected", duplicate.status === 409);

const wrongLogin = await api("/v1/auth/login", {
  method: "POST",
  body: { email: `alice.${stamp}@example.com`, password: "WrongPassword123" }
});
check("wrong password rejected", wrongLogin.status === 401);

const refreshed = await api("/v1/auth/refresh", {
  method: "POST",
  body: { refreshToken: alice.data.tokens.refreshToken }
});
check("refresh token rotates", refreshed.status === 200);

const reuse = await api("/v1/auth/refresh", {
  method: "POST",
  body: { refreshToken: alice.data.tokens.refreshToken }
});
check("old refresh token is rejected", reuse.status === 401);

const economyBefore = await api("/v1/economy", { token: aliceToken });
check("new account starts at zero JELLY", economyBefore.data.balances.jelly.units === 0);

const unauthorized = await api("/internal/matches", {
  method: "POST",
  body: { id: "x", mode: "solo", levelIndex: 0, durationMs: 1000, players: [] }
});
check("internal endpoint requires service key", unauthorized.status === 401);

const multiplierBps = tokenInfo.data.emission.multiplierBps;
const perWinUnits = Math.floor((250_000 * multiplierBps) / 10_000);
const missionUnits = Math.floor((1_000_000 * multiplierBps) / 10_000);

function formatUnits(units) {
  const whole = Math.trunc(units / 1_000_000);
  const fraction = String(units % 1_000_000).padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

// Enough online wins to afford the 2 JELLY skin at the current epoch multiplier.
const winsNeeded = Math.min(200, Math.ceil(2_000_000 / perWinUnits));
const expectedUnits = winsNeeded * perWinUnits;

for (let index = 0; index < winsNeeded; index += 1) {
  const match = await api("/internal/matches", {
    method: "POST",
    headers: { "x-service-key": SERVICE_KEY },
    body: {
      id: `smoke-${stamp}-${index}`,
      mode: "online",
      levelIndex: 0,
      durationMs: 90_000,
      players: [
        { userId: aliceId, side: "player", captures: 5, result: "win" },
        { userId: bobId, side: "enemy", captures: 2, result: "loss" }
      ]
    }
  });
  if (match.status !== 201) {
    check(`match ${index} accepted`, false, JSON.stringify(match.data));
    break;
  }
}

const duplicateMatch = await api("/internal/matches", {
  method: "POST",
  headers: { "x-service-key": SERVICE_KEY },
  body: {
    id: `smoke-${stamp}-0`,
    mode: "online",
    levelIndex: 0,
    durationMs: 90_000,
    players: [
      { userId: aliceId, side: "player", captures: 5, result: "win" },
      { userId: bobId, side: "enemy", captures: 2, result: "loss" }
    ]
  }
});
check("duplicate match is idempotent", duplicateMatch.data.duplicate === true);

const economyAfter = await api("/v1/economy", { token: aliceToken });
check(
  `alice earned ${formatUnits(expectedUnits)} JELLY`,
  economyAfter.data.balances.jelly.units === expectedUnits,
  JSON.stringify(economyAfter.data.balances)
);
check(
  "JELLY is formatted for humans",
  economyAfter.data.balances.jelly.amount === formatUnits(expectedUnits)
);

const bobEconomy = await api("/v1/economy", { token: bobToken });
check("losing pays nothing", bobEconomy.data.balances.jelly.units === 0);

const missions = await api("/v1/missions", { token: aliceToken });
const dailyWin = missions.data.missions.find((mission) => mission.id === "daily_win_2");
check("daily win mission progressed", dailyWin?.progress === 2);
check("daily win mission claimable", dailyWin?.claimable === true);
check("mission reward is priced in JELLY", dailyWin?.reward === formatUnits(missionUnits));

const claim = await api("/v1/missions/daily_win_2/claim", { method: "POST", token: aliceToken });
check("mission claim pays out", claim.status === 200 && claim.data.mission.claimed === true);

const claimAgain = await api("/v1/missions/daily_win_2/claim", { method: "POST", token: aliceToken });
check("double claim rejected", claimAgain.status === 409);

const shop = await api("/v1/shop", { token: aliceToken });
check("shop lists skins", shop.status === 200 && shop.data.skins.length >= 4);
const neon = shop.data.skins.find((skin) => skin.id === "neon_tide");
check("skin price is in JELLY", neon?.price.amount === "2");

const purchase = await api("/v1/shop/neon_tide/purchase", { method: "POST", token: aliceToken });
check("purchase succeeds", purchase.status === 200);
const expectedAfterPurchase = expectedUnits + missionUnits - 2_000_000;
check(
  `purchase leaves ${formatUnits(expectedAfterPurchase)} JELLY`,
  purchase.data.balance.units === expectedAfterPurchase,
  JSON.stringify(purchase.data)
);

const purchaseAgain = await api("/v1/shop/neon_tide/purchase", { method: "POST", token: aliceToken });
check("cannot buy twice", purchaseAgain.status === 409);

const poorPurchase = await api("/v1/shop/aurora_bloom/purchase", { method: "POST", token: bobToken });
check("insufficient JELLY rejected", poorPurchase.status === 400);

const equip = await api("/v1/inventory/neon_tide/equip", { method: "POST", token: aliceToken });
check("equip owned skin", equip.status === 200);

const leaderboard = await api("/v1/leaderboard");
const aliceRow = leaderboard.data.leaderboard.find((row) => row.userId === aliceId);
check("leaderboard includes alice", Boolean(aliceRow) && aliceRow.rating > 1000);

// Solana wallet linking with a real Ed25519 signature.
const keypair = nacl.sign.keyPair();
const address = bs58.encode(keypair.publicKey);

const nonce = await api("/v1/wallets/nonce", {
  method: "POST",
  token: aliceToken,
  body: { address }
});
check("wallet nonce issued", nonce.status === 200 && typeof nonce.data.message === "string");

const signature = bs58.encode(
  nacl.sign.detached(Buffer.from(nonce.data.message, "utf8"), keypair.secretKey)
);
const link = await api("/v1/wallets/link", {
  method: "POST",
  token: aliceToken,
  body: { nonce: nonce.data.nonce, signature }
});
check(
  "solana wallet linked",
  link.status === 201 && link.data.wallet.address === address && link.data.wallet.chain === "solana"
);

const replayedNonce = await api("/v1/wallets/link", {
  method: "POST",
  token: aliceToken,
  body: { nonce: nonce.data.nonce, signature }
});
check("nonce cannot be reused", replayedNonce.status === 400);

const stolen = await api("/v1/wallets/nonce", {
  method: "POST",
  token: bobToken,
  body: { address }
});
const stolenSignature = bs58.encode(
  nacl.sign.detached(Buffer.from(stolen.data.message, "utf8"), keypair.secretKey)
);
const stolenLink = await api("/v1/wallets/link", {
  method: "POST",
  token: bobToken,
  body: { nonce: stolen.data.nonce, signature: stolenSignature }
});
check("wallet cannot be linked to two accounts", stolenLink.status === 409);

const wrongSignature = await api("/v1/wallets/link", {
  method: "POST",
  token: bobToken,
  body: { nonce: stolen.data.nonce, signature: bs58.encode(new Uint8Array(64)) }
});
check("invalid signature rejected", wrongSignature.status === 400);

const profile = await api("/v1/profile", { token: aliceToken });
check("profile aggregates data", profile.status === 200 && profile.data.wallets === 1);
check(
  "profile exposes JELLY balance",
  profile.data.balances.jelly.amount === formatUnits(expectedAfterPurchase)
);

// Replay-verified settlement: the API re-runs the deterministic simulation
// and derives the winner instead of trusting a reported result.
const fixtureUrl = new URL("../src/game/fixtures/win-replay.json", import.meta.url);
const winFixture = JSON.parse(readFileSync(fixtureUrl, "utf8"));
const verifiedPlayers = [
  { userId: aliceId, side: "player" },
  { userId: bobId, side: "enemy" }
];
const verifiedBody = {
  mode: "online",
  levelIndex: winFixture.levelIndex,
  seed: winFixture.seed,
  durationTicks: winFixture.durationTicks,
  events: winFixture.events,
  players: verifiedPlayers
};

const dryRun = await api("/internal/matches/verified", {
  method: "POST",
  headers: { "x-service-key": SERVICE_KEY },
  body: { ...verifiedBody, id: `verified-dry-${stamp}`, dryRun: true }
});
check(
  "verified replay dry-run accepts a real win",
  dryRun.status === 200 && dryRun.data.verified === true && dryRun.data.winner === "player",
  JSON.stringify(dryRun.data)
);
check(
  "verified replay derives captures",
  dryRun.data.captures?.player === winFixture.captures.player,
  JSON.stringify(dryRun.data.captures)
);

const settled = await api("/internal/matches/verified", {
  method: "POST",
  headers: { "x-service-key": SERVICE_KEY },
  body: { ...verifiedBody, id: `verified-${stamp}` }
});
check(
  "verified replay settles the match",
  settled.status === 201 && settled.data.verified === true,
  JSON.stringify(settled.data)
);
const verifiedWinner = settled.data.players?.find((player) => player.userId === aliceId);
const verifiedLoser = settled.data.players?.find((player) => player.userId === bobId);
check(
  "verified win pays JELLY from the emission pool",
  verifiedWinner?.reward.units === perWinUnits,
  JSON.stringify(verifiedWinner)
);
check("verified loss pays nothing", verifiedLoser?.reward.units === 0);

const settledAgain = await api("/internal/matches/verified", {
  method: "POST",
  headers: { "x-service-key": SERVICE_KEY },
  body: { ...verifiedBody, id: `verified-${stamp}` }
});
check("verified settlement is idempotent", settledAgain.data.duplicate === true);

const unfinished = await api("/internal/matches/verified", {
  method: "POST",
  headers: { "x-service-key": SERVICE_KEY },
  body: {
    ...verifiedBody,
    id: `verified-bad-${stamp}`,
    durationTicks: 40,
    events: []
  }
});
check(
  "unfinished replay is rejected without payment",
  unfinished.status === 409 && unfinished.data.error?.code === "match_unfinished",
  JSON.stringify(unfinished.data)
);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
