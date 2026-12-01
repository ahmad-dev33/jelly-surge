/*
  Jelly Surge — zero-dependency game server.

  Responsibilities:
  - Static hosting for the PWA client.
  - REST API: profiles, gold economy, ranks, shop, ads, leaderboard, claims.
  - WebSocket: online matchmaking relay + server-side match rewards.
  - Durable JSON persistence in data/store.json (atomic writes).

  The server is intentionally dependency-free so `node server.js` works
  everywhere. It is a demo-grade authoritative layer: match simulation still
  runs in the browser, so rewards are sanity-checked but not fully verified.
  See docs/GOLD-ECONOMY-AR.md for the trust model and the roadmap.
*/

const fs = require("node:fs");
const http = require("node:http");
const crypto = require("node:crypto");
const path = require("node:path");

const root = __dirname;
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "0.0.0.0";

/* ------------------------------------------------------------------ */
/* Persistence                                                        */
/* ------------------------------------------------------------------ */

const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, "data");
const storePath = process.env.STORE_PATH
  ? path.resolve(process.env.STORE_PATH)
  : path.join(dataDir, "store.json");
fs.mkdirSync(path.dirname(storePath), { recursive: true });

function emptyStore() {
  return { version: 1, players: {}, ads: [], nextAdId: 1, nextClaimId: 1 };
}

function loadStore() {
  try {
    const parsed = JSON.parse(fs.readFileSync(storePath, "utf8"));
    if (!parsed || typeof parsed !== "object") {
      return emptyStore();
    }
    parsed.players = parsed.players && typeof parsed.players === "object" ? parsed.players : {};
    parsed.ads = Array.isArray(parsed.ads) ? parsed.ads : [];
    parsed.nextAdId = Number(parsed.nextAdId) || 1;
    parsed.nextClaimId = Number(parsed.nextClaimId) || 1;
    return parsed;
  } catch {
    return emptyStore();
  }
}

let store = loadStore();
let saveTimer = null;
let dirty = false;

function scheduleSave() {
  dirty = true;
  if (saveTimer) {
    return;
  }
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveStore();
  }, 350);
}

function saveStore() {
  if (!dirty) {
    return;
  }
  dirty = false;
  const tmp = `${storePath}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
    fs.renameSync(tmp, storePath);
  } catch (error) {
    console.error("Failed to save store:", error.message);
  }
}

process.on("SIGINT", () => {
  dirty = true;
  saveStore();
  process.exit(0);
});
process.on("SIGTERM", () => {
  dirty = true;
  saveStore();
  process.exit(0);
});

/* ------------------------------------------------------------------ */
/* Game economy constants                                             */
/* ------------------------------------------------------------------ */

const RANKS = [
  { id: "bronze", name: "برونزي", icon: "🥉", min: 0, color: "#cd7f32" },
  { id: "silver", name: "فضي", icon: "🥈", min: 300, color: "#c7d0d4" },
  { id: "gold", name: "ذهبي", icon: "🥇", min: 900, color: "#ffd166" },
  { id: "platinum", name: "بلاتيني", icon: "💠", min: 2000, color: "#7fe7dc" },
  { id: "diamond", name: "ماسي", icon: "💎", min: 4000, color: "#8ab4ff" },
  { id: "legend", name: "أسطوري", icon: "👑", min: 8000, color: "#ff8ae0" }
];

const SKINS = [
  { id: "default", name: "الهلام الأصلي", price: 0, palette: { core: "#23d3b8", rim: "#8fffee", dark: "#0c7067", glow: "rgba(35, 211, 184, 0.42)" } },
  { id: "neon", name: "نيون", price: 400, palette: { core: "#39ff88", rim: "#d4ffe8", dark: "#0b7a45", glow: "rgba(57, 255, 136, 0.45)" } },
  { id: "sunset", name: "غروب", price: 600, palette: { core: "#ff9f43", rim: "#ffe2b8", dark: "#a34d10", glow: "rgba(255, 159, 67, 0.45)" } },
  { id: "ice", name: "جليد", price: 800, palette: { core: "#7fd8ff", rim: "#e8fbff", dark: "#1a6b96", glow: "rgba(127, 216, 255, 0.45)" } },
  { id: "toxic", name: "سام", price: 1000, palette: { core: "#c6ff3d", rim: "#f4ffd0", dark: "#5d7a10", glow: "rgba(198, 255, 61, 0.42)" } },
  { id: "royal", name: "ملكي", price: 1500, palette: { core: "#b06bff", rim: "#ecd9ff", dark: "#5a2c96", glow: "rgba(176, 107, 255, 0.45)" } },
  { id: "galaxy", name: "مجرة", price: 2500, palette: { core: "#ff6bd6", rim: "#ffd9f5", dark: "#8a2a6f", glow: "rgba(255, 107, 214, 0.45)" } }
];

const GOLD_PACKS = [
  { id: "starter", name: "حزمة البداية", gold: 1000, price: 0.99, bonus: 0 },
  { id: "adventurer", name: "حزمة المغامر", gold: 5500, price: 4.99, bonus: 10 },
  { id: "champion", name: "حزمة البطل", gold: 12000, price: 9.99, bonus: 20 },
  { id: "legend", name: "حزمة الأسطورة", gold: 30000, price: 19.99, bonus: 30 }
];

const XP_BOOST_PRICE = 500;
const XP_BOOST_MATCHES = 5;
const XP_BOOST_MULTIPLIER = 1.5;

const AD_PRICE_PER_IMPRESSION = 2;
const AD_CLICK_COST = 5;
const AD_MIN_BUDGET = 100;
const AD_MAX_BUDGET = 5000;
const AD_VIEW_REWARD = 1;
const AD_CLICK_REWARD = 3;
const DAILY_AD_GOLD_CAP = 25;
const DAILY_CLICK_GOLD_CAP = 60;
const DAILY_MATCH_GOLD_CAP = 1500;

const CLAIM_MIN_GOLD = 500;

/* ------------------------------------------------------------------ */
/* Player helpers                                                     */
/* ------------------------------------------------------------------ */

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function ensureDaily(player) {
  if (!player.daily || player.daily.date !== todayKey()) {
    player.daily = {
      date: todayKey(),
      adsWatched: 0,
      adGold: 0,
      clicks: 0,
      clickGold: 0,
      matchGold: 0,
      viewedAds: [],
      clickedAds: []
    };
  }
  if (!Array.isArray(player.daily.viewedAds)) player.daily.viewedAds = [];
  if (!Array.isArray(player.daily.clickedAds)) player.daily.clickedAds = [];
  return player.daily;
}

function rankInfo(xp) {
  let current = RANKS[0];
  let next = null;
  for (let i = 0; i < RANKS.length; i += 1) {
    if (xp >= RANKS[i].min) {
      current = RANKS[i];
      next = RANKS[i + 1] || null;
    }
  }
  const span = next ? next.min - current.min : 0;
  const progress = next ? Math.min(1, Math.max(0, (xp - current.min) / span)) : 1;
  return {
    id: current.id,
    name: current.name,
    icon: current.icon,
    color: current.color,
    min: current.min,
    xp,
    next: next ? { id: next.id, name: next.name, icon: next.icon, min: next.min } : null,
    progress,
    toNext: next ? Math.max(0, next.min - xp) : 0
  };
}

function defaultName() {
  return `لاعب ${Math.floor(1000 + Math.random() * 9000)}`;
}

function createPlayer(token, name) {
  return {
    token,
    name: sanitizeName(name) || defaultName(),
    gold: 300,
    xp: 0,
    wins: 0,
    losses: 0,
    matches: 0,
    captures: 0,
    skins: ["default"],
    skin: "default",
    boostMatches: 0,
    createdAt: Date.now(),
    lastSeen: Date.now(),
    daily: null,
    claims: []
  };
}

function getPlayer(token) {
  return token && store.players[token] ? store.players[token] : null;
}

function getOrCreatePlayer(token, name) {
  let player = getPlayer(token);
  if (!player) {
    player = createPlayer(token, name);
    store.players[token] = player;
    scheduleSave();
  }
  if (name && sanitizeName(name) && player.name !== sanitizeName(name)) {
    player.name = sanitizeName(name);
    scheduleSave();
  }
  player.lastSeen = Date.now();
  ensureDaily(player);
  return player;
}

function publicProfile(player) {
  const daily = ensureDaily(player);
  return {
    token: player.token,
    name: player.name,
    gold: Math.round(player.gold),
    xp: player.xp,
    rank: rankInfo(player.xp),
    wins: player.wins,
    losses: player.losses,
    matches: player.matches,
    captures: player.captures,
    skin: player.skin,
    skins: player.skins,
    boostMatches: player.boostMatches,
    daily: {
      adsWatched: daily.adsWatched,
      adGold: daily.adGold,
      adGoldCap: DAILY_AD_GOLD_CAP,
      clickGold: daily.clickGold,
      clickGoldCap: DAILY_CLICK_GOLD_CAP,
      matchGold: daily.matchGold,
      matchGoldCap: DAILY_MATCH_GOLD_CAP
    },
    claims: (player.claims || []).slice(-10).reverse()
  };
}

function awardMatch(player, { won, captures, levelIndex, mode }) {
  ensureDaily(player);
  const safeCaptures = clampInt(captures, 0, 50);
  const safeLevel = clampInt(levelIndex, 0, 50);
  const online = mode === "online";

  let xpGain = (won ? 60 : 15) + safeCaptures * 8 + safeLevel * 6;
  let goldGain = (won ? 120 : 30) + safeCaptures * 10 + safeLevel * 12;
  if (online) {
    xpGain = Math.round(xpGain * 1.25);
    goldGain = Math.round(goldGain * 1.25);
  }

  let boostUsed = false;
  if (player.boostMatches > 0) {
    xpGain = Math.round(xpGain * XP_BOOST_MULTIPLIER);
    player.boostMatches -= 1;
    boostUsed = true;
  }

  const room = Math.max(0, DAILY_MATCH_GOLD_CAP - player.daily.matchGold);
  goldGain = Math.min(goldGain, room);
  player.daily.matchGold += goldGain;

  const beforeRank = rankInfo(player.xp).id;
  player.xp += xpGain;
  player.gold += goldGain;
  player.matches += 1;
  if (won) player.wins += 1;
  else player.losses += 1;
  player.captures += safeCaptures;

  const afterRank = rankInfo(player.xp);
  scheduleSave();

  return {
    xpGain,
    goldGain,
    boostUsed,
    rankedUp: beforeRank !== afterRank.id,
    rank: afterRank
  };
}

function publicAd(ad) {
  return {
    id: ad.id,
    title: ad.title,
    text: ad.text,
    link: ad.link,
    impressions: ad.impressions,
    clicks: ad.clicks,
    active: ad.active,
    budget: ad.budgetGold,
    spent: ad.spentGold,
    remaining: Math.max(0, ad.budgetGold - ad.spentGold),
    createdAt: ad.createdAt
  };
}

/* ------------------------------------------------------------------ */
/* Validation helpers                                                 */
/* ------------------------------------------------------------------ */

function sanitizeName(value) {
  if (typeof value !== "string") return "";
  const clean = value.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 18);
  return clean;
}

function cleanText(value, max) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);
}

function isHttpUrl(value) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function cleanToken(value) {
  if (typeof value !== "string") return null;
  const token = value.trim();
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) return null;
  return token;
}

function isEvmAddress(value) {
  return typeof value === "string" && /^0x[a-fA-F0-9]{40}$/.test(value);
}

function clampInt(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.max(min, Math.min(max, Math.round(number)));
}

/* ------------------------------------------------------------------ */
/* Rate limiting (in-memory, per token or IP)                         */
/* ------------------------------------------------------------------ */

const rateBuckets = new Map();

function rateLimited(key, max = 240, windowMs = 60000) {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.reset) {
    rateBuckets.set(key, { count: 1, reset: now + windowMs });
    return false;
  }
  bucket.count += 1;
  return bucket.count > max;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) {
    if (now > bucket.reset) rateBuckets.delete(key);
  }
}, 60000).unref();

/* ------------------------------------------------------------------ */
/* HTTP helpers                                                       */
/* ------------------------------------------------------------------ */

const types = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".sol": "text/plain; charset=utf-8"
};

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function readJson(req, limit = 65536) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("Payload too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Object.assign(new Error("Invalid JSON"), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function clientIp(req) {
  return req.socket.remoteAddress || "unknown";
}

/* ------------------------------------------------------------------ */
/* REST API                                                           */
/* ------------------------------------------------------------------ */

async function handleApi(req, res, url) {
  const method = req.method || "GET";
  const pathname = url.pathname;

  if (method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    res.end();
    return;
  }

  const ipKey = `ip:${clientIp(req)}`;
  if (rateLimited(ipKey)) {
    json(res, 429, { error: "طلبات كثيرة، حاول بعد قليل" });
    return;
  }

  try {
    if (pathname === "/api/health" && method === "GET") {
      json(res, 200, {
        ok: true,
        players: Object.keys(store.players).length,
        ads: store.ads.length,
        time: Date.now()
      });
      return;
    }

    if (pathname === "/api/shop" && method === "GET") {
      json(res, 200, {
        skins: SKINS,
        goldPacks: GOLD_PACKS,
        boost: { price: XP_BOOST_PRICE, matches: XP_BOOST_MATCHES, multiplier: XP_BOOST_MULTIPLIER },
        ad: {
          pricePerImpression: AD_PRICE_PER_IMPRESSION,
          minBudget: AD_MIN_BUDGET,
          maxBudget: AD_MAX_BUDGET,
          viewReward: AD_VIEW_REWARD,
          clickReward: AD_CLICK_REWARD,
          dailyCap: DAILY_AD_GOLD_CAP
        },
        claim: { minGold: CLAIM_MIN_GOLD }
      });
      return;
    }

    if (pathname === "/api/profile" && method === "GET") {
      const token = cleanToken(url.searchParams.get("token"));
      if (!token) {
        json(res, 400, { error: "token غير صالح" });
        return;
      }
      const player = getOrCreatePlayer(token);
      json(res, 200, { profile: publicProfile(player) });
      return;
    }

    if (pathname === "/api/leaderboard" && method === "GET") {
      const players = Object.values(store.players)
        .filter((player) => player && player.name)
        .sort((a, b) => b.xp - a.xp)
        .slice(0, 20)
        .map((player) => ({
          name: player.name,
          xp: player.xp,
          rank: rankInfo(player.xp),
          wins: player.wins,
          losses: player.losses
        }));
      json(res, 200, { players });
      return;
    }

    /* ----- profile ----- */

    if (pathname === "/api/profile/name" && method === "POST") {
      const body = await readJson(req);
      const token = cleanToken(body.token);
      const name = sanitizeName(body.name);
      if (!token) return json(res, 400, { error: "token غير صالح" });
      if (name.length < 2) return json(res, 400, { error: "الاسم قصير جداً" });
      const player = getOrCreatePlayer(token);
      player.name = name;
      scheduleSave();
      return json(res, 200, { profile: publicProfile(player) });
    }

    /* ----- shop ----- */

    if (pathname === "/api/shop/skin" && method === "POST") {
      const body = await readJson(req);
      const token = cleanToken(body.token);
      const skin = SKINS.find((item) => item.id === body.skinId);
      if (!token) return json(res, 400, { error: "token غير صالح" });
      if (!skin) return json(res, 400, { error: "سكن غير معروف" });
      const player = getOrCreatePlayer(token);
      if (player.skins.includes(skin.id)) return json(res, 400, { error: "تملك هذا السكن بالفعل" });
      if (player.gold < skin.price) return json(res, 400, { error: "ذهب غير كافٍ" });
      player.gold -= skin.price;
      player.skins.push(skin.id);
      player.skin = skin.id;
      scheduleSave();
      return json(res, 200, { profile: publicProfile(player) });
    }

    if (pathname === "/api/shop/equip" && method === "POST") {
      const body = await readJson(req);
      const token = cleanToken(body.token);
      const skin = SKINS.find((item) => item.id === body.skinId);
      if (!token) return json(res, 400, { error: "token غير صالح" });
      if (!skin) return json(res, 400, { error: "سكن غير معروف" });
      const player = getOrCreatePlayer(token);
      if (!player.skins.includes(skin.id)) return json(res, 400, { error: "لا تملك هذا السكن" });
      player.skin = skin.id;
      scheduleSave();
      return json(res, 200, { profile: publicProfile(player) });
    }

    if (pathname === "/api/shop/boost" && method === "POST") {
      const body = await readJson(req);
      const token = cleanToken(body.token);
      if (!token) return json(res, 400, { error: "token غير صالح" });
      const player = getOrCreatePlayer(token);
      if (player.gold < XP_BOOST_PRICE) return json(res, 400, { error: "ذهب غير كافٍ" });
      player.gold -= XP_BOOST_PRICE;
      player.boostMatches += XP_BOOST_MATCHES;
      scheduleSave();
      return json(res, 200, { profile: publicProfile(player) });
    }

    if (pathname === "/api/shop/gold" && method === "POST") {
      const body = await readJson(req);
      const token = cleanToken(body.token);
      const pack = GOLD_PACKS.find((item) => item.id === body.packId);
      if (!token) return json(res, 400, { error: "token غير صالح" });
      if (!pack) return json(res, 400, { error: "حزمة غير معروفة" });
      const player = getOrCreatePlayer(token);
      const amount = Math.round(pack.gold * (1 + pack.bonus / 100));
      player.gold += amount;
      scheduleSave();
      return json(res, 200, {
        profile: publicProfile(player),
        demo: true,
        granted: amount,
        message: "شراء تجريبي: لم يتم خصم أي مبلغ حقيقي"
      });
    }

    /* ----- match rewards ----- */

    if (pathname === "/api/match/result" && method === "POST") {
      const body = await readJson(req);
      const token = cleanToken(body.token);
      if (!token) return json(res, 400, { error: "token غير صالح" });
      const player = getOrCreatePlayer(token);
      const reward = awardMatch(player, {
        won: Boolean(body.won),
        captures: body.captures,
        levelIndex: body.levelIndex,
        mode: body.mode === "online" ? "online" : "solo"
      });
      return json(res, 200, { reward, profile: publicProfile(player) });
    }

    /* ----- ads ----- */

    if (pathname === "/api/ads/feed" && method === "GET") {
      const token = cleanToken(url.searchParams.get("token"));
      const player = token ? getOrCreatePlayer(token) : null;
      const daily = player ? ensureDaily(player) : null;
      const ads = store.ads
        .filter((ad) => ad.active && ad.budgetGold - ad.spentGold >= AD_PRICE_PER_IMPRESSION)
        .filter((ad) => !player || ad.ownerToken !== player.token)
        .sort((a, b) => a.impressions - b.impressions || a.createdAt - b.createdAt)
        .slice(0, 12)
        .map(publicAd);
      json(res, 200, {
        ads,
        daily: daily
          ? {
              adGold: daily.adGold,
              adGoldCap: DAILY_AD_GOLD_CAP,
              clickGold: daily.clickGold,
              clickGoldCap: DAILY_CLICK_GOLD_CAP,
              viewedAds: daily.viewedAds,
              clickedAds: daily.clickedAds
            }
          : null,
        rules: {
          viewReward: AD_VIEW_REWARD,
          clickReward: AD_CLICK_REWARD,
          pricePerImpression: AD_PRICE_PER_IMPRESSION
        }
      });
      return;
    }

    if (pathname === "/api/ads/mine" && method === "GET") {
      const token = cleanToken(url.searchParams.get("token"));
      if (!token) return json(res, 400, { error: "token غير صالح" });
      const ads = store.ads
        .filter((ad) => ad.ownerToken === token)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(publicAd);
      json(res, 200, { ads });
      return;
    }

    if (pathname === "/api/ads/create" && method === "POST") {
      const body = await readJson(req);
      const token = cleanToken(body.token);
      if (!token) return json(res, 400, { error: "token غير صالح" });
      const title = cleanText(body.title, 48);
      const text = cleanText(body.text, 140);
      const budget = clampInt(body.budget, AD_MIN_BUDGET, AD_MAX_BUDGET);
      if (title.length < 3) return json(res, 400, { error: "العنوان قصير جداً" });
      if (text.length < 5) return json(res, 400, { error: "نص الإعلان قصير جداً" });
      if (body.link && !isHttpUrl(body.link)) return json(res, 400, { error: "الرابط غير صالح" });
      const player = getOrCreatePlayer(token);
      if (player.gold < budget) return json(res, 400, { error: "ذهب غير كافٍ لتمويل الحملة" });

      player.gold -= budget;
      const ad = {
        id: store.nextAdId++,
        ownerToken: token,
        ownerName: player.name,
        title,
        text,
        link: body.link ? String(body.link).slice(0, 300) : "",
        budgetGold: budget,
        spentGold: 0,
        impressions: 0,
        clicks: 0,
        active: true,
        createdAt: Date.now()
      };
      store.ads.push(ad);
      scheduleSave();
      return json(res, 200, { ad: publicAd(ad), profile: publicProfile(player) });
    }

    if (pathname === "/api/ads/view" && method === "POST") {
      const body = await readJson(req);
      const token = cleanToken(body.token);
      if (!token) return json(res, 400, { error: "token غير صالح" });
      const ad = store.ads.find((item) => item.id === Number(body.adId));
      if (!ad) return json(res, 404, { error: "الإعلان غير موجود" });
      const player = getOrCreatePlayer(token);
      const daily = ensureDaily(player);
      if (ad.ownerToken === token) return json(res, 400, { error: "لا يمكنك مشاهدة إعلانك" });
      if (!ad.active || ad.budgetGold - ad.spentGold < AD_PRICE_PER_IMPRESSION) {
        return json(res, 400, { error: "انتهت ميزانية الإعلان" });
      }
      if (daily.viewedAds.includes(ad.id)) {
        return json(res, 400, { error: "شاهدت هذا الإعلان اليوم" });
      }
      if (daily.adGold + AD_VIEW_REWARD > DAILY_AD_GOLD_CAP) {
        return json(res, 400, { error: "وصلت للحد اليومي من ذهب الإعلانات" });
      }

      ad.spentGold += AD_PRICE_PER_IMPRESSION;
      ad.impressions += 1;
      if (ad.budgetGold - ad.spentGold < AD_PRICE_PER_IMPRESSION) {
        ad.active = false;
        refundAdRemainder(ad);
      }
      player.gold += AD_VIEW_REWARD;
      daily.adGold += AD_VIEW_REWARD;
      daily.adsWatched += 1;
      daily.viewedAds.push(ad.id);
      scheduleSave();
      return json(res, 200, {
        reward: AD_VIEW_REWARD,
        ad: publicAd(ad),
        profile: publicProfile(player)
      });
    }

    if (pathname === "/api/ads/click" && method === "POST") {
      const body = await readJson(req);
      const token = cleanToken(body.token);
      if (!token) return json(res, 400, { error: "token غير صالح" });
      const ad = store.ads.find((item) => item.id === Number(body.adId));
      if (!ad) return json(res, 404, { error: "الإعلان غير موجود" });
      const player = getOrCreatePlayer(token);
      const daily = ensureDaily(player);
      if (ad.ownerToken === token) return json(res, 400, { error: "لا يمكنك النقر على إعلانك" });
      if (daily.clickedAds.includes(ad.id)) {
        return json(res, 400, { error: "نقرت على هذا الإعلان اليوم" });
      }
      if (daily.clickGold + AD_CLICK_REWARD > DAILY_CLICK_GOLD_CAP) {
        return json(res, 400, { error: "وصلت للحد اليومي من ذهب النقرات" });
      }

      if (ad.budgetGold - ad.spentGold >= AD_CLICK_COST) {
        ad.spentGold += AD_CLICK_COST;
        ad.clicks += 1;
        if (ad.budgetGold - ad.spentGold < AD_PRICE_PER_IMPRESSION) {
          ad.active = false;
          refundAdRemainder(ad);
        }
      }
      player.gold += AD_CLICK_REWARD;
      daily.clickGold += AD_CLICK_REWARD;
      daily.clicks += 1;
      daily.clickedAds.push(ad.id);
      scheduleSave();
      return json(res, 200, {
        reward: AD_CLICK_REWARD,
        link: ad.link || "",
        profile: publicProfile(player)
      });
    }

    /* ----- blockchain claim bridge (demo queue) ----- */

    if (pathname === "/api/claims/request" && method === "POST") {
      const body = await readJson(req);
      const token = cleanToken(body.token);
      if (!token) return json(res, 400, { error: "token غير صالح" });
      if (!isEvmAddress(body.address)) return json(res, 400, { error: "عنوان محفظة EVM غير صالح" });
      const amount = clampInt(body.amount, CLAIM_MIN_GOLD, 1000000);
      if (amount < CLAIM_MIN_GOLD) return json(res, 400, { error: `الحد الأدنى ${CLAIM_MIN_GOLD} ذهب` });
      const player = getOrCreatePlayer(token);
      if (player.gold < amount) return json(res, 400, { error: "ذهب غير كافٍ" });
      player.gold -= amount;
      const claim = {
        id: store.nextClaimId++,
        amount,
        address: String(body.address),
        status: "pending",
        createdAt: Date.now()
      };
      player.claims = Array.isArray(player.claims) ? player.claims : [];
      player.claims.push(claim);
      if (player.claims.length > 50) player.claims = player.claims.slice(-50);
      scheduleSave();
      return json(res, 200, {
        claim,
        profile: publicProfile(player),
        message: "تم تسجيل طلب السحب. في النسخة التجريبية لا يتم إرسال معاملة على الشبكة."
      });
    }

    json(res, 404, { error: "مسار غير معروف" });
  } catch (error) {
    const status = error.status || 500;
    if (status === 500) console.error("API error:", error);
    json(res, status, { error: error.message || "خطأ في السيرفر" });
  }
}

function refundAdRemainder(ad) {
  const owner = store.players[ad.ownerToken];
  const leftover = ad.budgetGold - ad.spentGold;
  if (owner && leftover > 0) {
    owner.gold += leftover;
  }
  ad.spentGold = ad.budgetGold;
  scheduleSave();
}

/* ------------------------------------------------------------------ */
/* Static files                                                       */
/* ------------------------------------------------------------------ */

const blockedPrefixes = ["/data/", "/platform/", "/node_modules/", "/.git/"];

const server = http.createServer((request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host}`);

  if (requestUrl.pathname.startsWith("/api/")) {
    handleApi(request, response, requestUrl);
    return;
  }

  const decoded = decodeURIComponent(requestUrl.pathname);
  for (const prefix of blockedPrefixes) {
    if (decoded.startsWith(prefix)) {
      response.writeHead(403);
      response.end("Forbidden");
      return;
    }
  }

  let filePath = path.resolve(root, `.${decoded}`);
  if (!filePath.startsWith(path.resolve(root))) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  if (requestUrl.pathname === "/") {
    filePath = path.join(root, "index.html");
  }

  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": types[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    fs.createReadStream(filePath).pipe(response);
  });
});

/* ------------------------------------------------------------------ */
/* WebSocket (matchmaking + rewards)                                  */
/* ------------------------------------------------------------------ */

let waitingClient = null;
let nextClientId = 1;

server.on("upgrade", (request, socket) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host}`);
  if (requestUrl.pathname !== "/online") {
    socket.destroy();
    return;
  }

  const key = request.headers["sec-websocket-key"];
  if (!key) {
    socket.destroy();
    return;
  }

  const accept = crypto
    .createHash("sha1")
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest("base64");

  socket.write([
    "HTTP/1.1 101 Switching Protocols",
    "Upgrade: websocket",
    "Connection: Upgrade",
    `Sec-WebSocket-Accept: ${accept}`,
    "",
    ""
  ].join("\r\n"));

  const token = cleanToken(requestUrl.searchParams.get("token"));
  createOnlineClient(socket, token);
});

function createOnlineClient(socket, token) {
  const client = {
    id: nextClientId,
    socket,
    buffer: Buffer.alloc(0),
    peer: null,
    side: null,
    levelIndex: 0,
    token: token || null,
    player: token ? getOrCreatePlayer(token) : null
  };
  nextClientId += 1;

  socket.on("data", (chunk) => receiveFrames(client, chunk));
  socket.on("close", () => removeClient(client));
  socket.on("error", () => removeClient(client));

  const greeting = {
    type: "connected",
    id: client.id,
    gold: client.player ? Math.round(client.player.gold) : 0,
    rank: client.player ? rankInfo(client.player.xp) : null
  };
  if (client.player) greeting.profile = publicProfile(client.player);
  sendFrame(client, greeting);
}

function enqueueClient(client) {
  if (waitingClient && waitingClient !== client && !waitingClient.socket.destroyed) {
    const first = waitingClient;
    const second = client;
    waitingClient = null;
    first.peer = second;
    second.peer = first;
    first.side = "player";
    second.side = "enemy";
    const room = `${Date.now().toString(36)}-${first.id}-${second.id}`;
    const levelIndex = Number.isInteger(first.levelIndex) ? first.levelIndex : 0;
    sendFrame(first, { type: "match", room, side: "player", levelIndex });
    sendFrame(second, { type: "match", room, side: "enemy", levelIndex });
    return;
  }

  waitingClient = client;
  sendFrame(client, { type: "waiting" });
}

function removeClient(client) {
  if (waitingClient === client) {
    waitingClient = null;
  }

  if (client.peer) {
    const peer = client.peer;
    client.peer = null;
    peer.peer = null;
    sendFrame(peer, { type: "opponentLeft" });
  }
}

function receiveFrames(client, chunk) {
  client.buffer = Buffer.concat([client.buffer, chunk]);

  while (client.buffer.length >= 2) {
    let parsed;
    try {
      parsed = parseFrame(client.buffer);
    } catch {
      client.socket.destroy();
      return;
    }
    if (!parsed) {
      return;
    }

    client.buffer = client.buffer.subarray(parsed.nextOffset);

    if (parsed.opcode === 8) {
      client.socket.end();
      return;
    }

    if (parsed.opcode === 9) {
      sendControlFrame(client, 0x8a, parsed.payload);
      continue;
    }

    if (parsed.opcode !== 1) {
      continue;
    }

    try {
      handleClientMessage(client, JSON.parse(parsed.payload.toString("utf8")));
    } catch {
      sendFrame(client, { type: "error", message: "Bad message" });
    }
  }
}

function parseFrame(buffer) {
  const firstByte = buffer[0];
  const secondByte = buffer[1];
  const opcode = firstByte & 0x0f;
  const masked = (secondByte & 0x80) !== 0;
  let length = secondByte & 0x7f;
  let offset = 2;

  if (length === 126) {
    if (buffer.length < offset + 2) return null;
    length = buffer.readUInt16BE(offset);
    offset += 2;
  } else if (length === 127) {
    if (buffer.length < offset + 8) return null;
    const high = buffer.readUInt32BE(offset);
    const low = buffer.readUInt32BE(offset + 4);
    if (high !== 0) throw new Error("Frame too large");
    length = low;
    offset += 8;
  }

  const maskLength = masked ? 4 : 0;
  if (buffer.length < offset + maskLength + length) return null;

  let payload = buffer.subarray(offset + maskLength, offset + maskLength + length);
  if (masked) {
    const mask = buffer.subarray(offset, offset + 4);
    payload = Buffer.from(payload.map((byte, index) => byte ^ mask[index % 4]));
  }

  return { opcode, payload, nextOffset: offset + maskLength + length };
}

function handleClientMessage(client, message) {
  if (message.type === "hello") {
    const token = cleanToken(message.token);
    if (token) {
      client.token = token;
      client.player = getOrCreatePlayer(token, message.name);
      sendFrame(client, { type: "profile", profile: publicProfile(client.player) });
    }
    return;
  }

  if (message.type === "queue") {
    client.levelIndex = Number(message.levelIndex || 0);
    enqueueClient(client);
    return;
  }

  if (message.type === "matchResult") {
    const player = client.player || (client.token ? getOrCreatePlayer(client.token) : null);
    if (!player) {
      sendFrame(client, { type: "reward", reward: null });
      return;
    }
    const reward = awardMatch(player, {
      won: Boolean(message.won),
      captures: message.captures,
      levelIndex: message.levelIndex,
      mode: "online"
    });
    sendFrame(client, { type: "reward", reward, profile: publicProfile(player) });
    return;
  }

  const relayTypes = new Set(["send", "upgrade", "restart", "nextLevel"]);
  if (relayTypes.has(message.type) && client.peer) {
    sendFrame(client.peer, message);
  }
}

function sendControlFrame(client, firstByte, payload) {
  if (!client || client.socket.destroyed) return;
  const header = Buffer.from([firstByte, payload.length]);
  client.socket.write(Buffer.concat([header, payload]));
}

function sendFrame(client, message) {
  if (!client || client.socket.destroyed) {
    return;
  }

  const payload = Buffer.from(JSON.stringify(message), "utf8");
  let header;
  if (payload.length < 126) {
    header = Buffer.from([0x81, payload.length]);
  } else if (payload.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(payload.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeUInt32BE(0, 2);
    header.writeUInt32BE(payload.length, 6);
  }

  client.socket.write(Buffer.concat([header, payload]));
}

/* ------------------------------------------------------------------ */
/* Boot                                                               */
/* ------------------------------------------------------------------ */

server.listen(port, host, () => {
  console.log(`Jelly Surge running at http://127.0.0.1:${port}`);
  console.log(`Online WebSocket endpoint: ws://127.0.0.1:${port}/online`);
  console.log(`Data store: ${storePath}`);
});
