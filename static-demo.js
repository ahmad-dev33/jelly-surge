/*
  Jelly Surge — local demo backend for static hosting (GitHub Pages).

  The real game server is server.js (REST + WebSocket + shared JSON store).
  GitHub Pages only serves static files, so this shim implements the same REST
  responses with localStorage when JELLY_STATIC_DEMO is enabled. Progress stays
  on this device only; online matchmaking and the public leaderboard are not
  available in this mode.
*/
(function () {
  "use strict";

  if (!window.JELLY_STATIC_DEMO) return;

  var STORE_KEY = "jelly-surge-demo-store-v1";
  var API_BASE = new URL(".", location.href).pathname.replace(/\/?$/, "/");
  var API_PREFIX = API_BASE + "api/";

  var RANKS = [
    { id: "bronze", name: "برونزي", icon: "🥉", min: 0, color: "#cd7f32" },
    { id: "silver", name: "فضي", icon: "🥈", min: 300, color: "#c7d0d4" },
    { id: "gold", name: "ذهبي", icon: "🥇", min: 900, color: "#ffd166" },
    { id: "platinum", name: "بلاتيني", icon: "💠", min: 2000, color: "#7fe7dc" },
    { id: "diamond", name: "ماسي", icon: "💎", min: 4000, color: "#8ab4ff" },
    { id: "legend", name: "أسطوري", icon: "👑", min: 8000, color: "#ff8ae0" }
  ];

  var SKINS = [
    { id: "default", name: "الهلام الأصلي", price: 0, palette: { core: "#23d3b8", rim: "#8fffee", dark: "#0c7067", glow: "rgba(35, 211, 184, 0.42)" } },
    { id: "neon", name: "نيون", price: 400, palette: { core: "#39ff88", rim: "#d4ffe8", dark: "#0b7a45", glow: "rgba(57, 255, 136, 0.45)" } },
    { id: "sunset", name: "غروب", price: 600, palette: { core: "#ff9f43", rim: "#ffe2b8", dark: "#a34d10", glow: "rgba(255, 159, 67, 0.45)" } },
    { id: "ice", name: "جليد", price: 800, palette: { core: "#7fd8ff", rim: "#e8fbff", dark: "#1a6b96", glow: "rgba(127, 216, 255, 0.45)" } },
    { id: "toxic", name: "سام", price: 1000, palette: { core: "#c6ff3d", rim: "#f4ffd0", dark: "#5d7a10", glow: "rgba(198, 255, 61, 0.42)" } },
    { id: "royal", name: "ملكي", price: 1500, palette: { core: "#b06bff", rim: "#ecd9ff", dark: "#5a2c96", glow: "rgba(176, 107, 255, 0.45)" } },
    { id: "galaxy", name: "مجرة", price: 2500, palette: { core: "#ff6bd6", rim: "#ffd9f5", dark: "#8a2a6f", glow: "rgba(255, 107, 214, 0.45)" } }
  ];

  var GOLD_PACKS = [
    { id: "starter", name: "حزمة البداية", gold: 1000, price: 0.99, bonus: 0 },
    { id: "adventurer", name: "حزمة المغامر", gold: 5500, price: 4.99, bonus: 10 },
    { id: "champion", name: "حزمة البطل", gold: 12000, price: 9.99, bonus: 20 },
    { id: "legend", name: "حزمة الأسطورة", gold: 30000, price: 19.99, bonus: 30 }
  ];

  var XP_BOOST_PRICE = 500;
  var XP_BOOST_MATCHES = 5;
  var XP_BOOST_MULTIPLIER = 1.5;
  var AD_PRICE_PER_IMPRESSION = 2;
  var AD_CLICK_COST = 5;
  var AD_MIN_BUDGET = 100;
  var AD_MAX_BUDGET = 5000;
  var AD_VIEW_REWARD = 1;
  var AD_CLICK_REWARD = 3;
  var DAILY_AD_GOLD_CAP = 25;
  var DAILY_CLICK_GOLD_CAP = 60;
  var DAILY_MATCH_GOLD_CAP = 1500;
  var CLAIM_MIN_GOLD = 500;

  function emptyStore() {
    return { version: 1, players: {}, ads: [], nextAdId: 1, nextClaimId: 1 };
  }

  function seedDemoAd(data) {
    if (data.ads.some(function (ad) { return ad.ownerToken === "demo-advertiser"; })) return;
    data.ads.push({
      id: data.nextAdId++,
      ownerToken: "demo-advertiser",
      ownerName: "إعلان تجريبي",
      title: "جلي سيرج",
      text: "إعلان تجريبي محلي لتجربة المشاهدة والنقر. التقدّم محفوظ على جهازك فقط.",
      link: "https://github.com/ahmad-dev33/jelly-surge",
      budgetGold: 500,
      spentGold: 0,
      impressions: 0,
      clicks: 0,
      active: true,
      createdAt: Date.now()
    });
  }

  function loadStore() {
    var data;
    try {
      data = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    } catch {
      data = null;
    }
    if (!data || typeof data !== "object") data = emptyStore();
    if (!data.players || typeof data.players !== "object") data.players = {};
    if (!Array.isArray(data.ads)) data.ads = [];
    data.nextAdId = Number(data.nextAdId) || 1;
    data.nextClaimId = Number(data.nextClaimId) || 1;
    seedDemoAd(data);
    return data;
  }

  var store = loadStore();

  function persist() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch {
      /* Storage full or disabled: keep playing in memory. */
    }
  }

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
    var current = RANKS[0];
    var next = null;
    for (var i = 0; i < RANKS.length; i += 1) {
      if (xp >= RANKS[i].min) {
        current = RANKS[i];
        next = RANKS[i + 1] || null;
      }
    }
    var span = next ? next.min - current.min : 0;
    var progress = next ? Math.min(1, Math.max(0, (xp - current.min) / span)) : 1;
    return {
      id: current.id,
      name: current.name,
      icon: current.icon,
      color: current.color,
      min: current.min,
      xp: xp,
      next: next ? { id: next.id, name: next.name, icon: next.icon, min: next.min } : null,
      progress: progress,
      toNext: next ? Math.max(0, next.min - xp) : 0
    };
  }

  function sanitizeName(value) {
    if (typeof value !== "string") return "";
    return value.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 18);
  }

  function cleanText(value, max) {
    if (typeof value !== "string") return "";
    return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);
  }

  function cleanToken(value) {
    if (typeof value !== "string") return null;
    var token = value.trim();
    return /^[A-Za-z0-9_-]{8,64}$/.test(token) ? token : null;
  }

  function isHttpUrl(value) {
    if (typeof value !== "string") return false;
    try {
      var url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }

  function isEvmAddress(value) {
    return typeof value === "string" && /^0x[a-fA-F0-9]{40}$/.test(value);
  }

  function clampInt(value, min, max) {
    var number = Number(value);
    if (!Number.isFinite(number)) return min;
    return Math.max(min, Math.min(max, Math.round(number)));
  }

  function getPlayer(token) {
    return token && store.players[token] ? store.players[token] : null;
  }

  function getOrCreatePlayer(token, name) {
    var player = getPlayer(token);
    if (!player) {
      player = {
        token: token,
        name: sanitizeName(name) || "لاعب " + Math.floor(1000 + Math.random() * 9000),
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
      store.players[token] = player;
      persist();
    }
    var clean = sanitizeName(name);
    if (clean && clean.length >= 2 && player.name !== clean) {
      player.name = clean;
      persist();
    }
    player.lastSeen = Date.now();
    ensureDaily(player);
    return player;
  }

  function publicProfile(player) {
    var daily = ensureDaily(player);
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

  function awardMatch(player, payload) {
    var daily = ensureDaily(player);
    var safeCaptures = clampInt(payload.captures, 0, 50);
    var safeLevel = clampInt(payload.levelIndex, 0, 50);
    var won = Boolean(payload.won);

    var xpGain = (won ? 60 : 15) + safeCaptures * 8 + safeLevel * 6;
    var goldGain = (won ? 120 : 30) + safeCaptures * 10 + safeLevel * 12;
    var boostUsed = false;
    if (player.boostMatches > 0) {
      xpGain = Math.round(xpGain * XP_BOOST_MULTIPLIER);
      player.boostMatches -= 1;
      boostUsed = true;
    }

    var room = Math.max(0, DAILY_MATCH_GOLD_CAP - daily.matchGold);
    goldGain = Math.min(goldGain, room);
    daily.matchGold += goldGain;

    var beforeRank = rankInfo(player.xp).id;
    player.xp += xpGain;
    player.gold += goldGain;
    player.matches += 1;
    if (won) player.wins += 1;
    else player.losses += 1;
    player.captures += safeCaptures;
    persist();

    var afterRank = rankInfo(player.xp);
    return {
      xpGain: xpGain,
      goldGain: goldGain,
      boostUsed: boostUsed,
      rankedUp: beforeRank !== afterRank.id,
      rank: afterRank
    };
  }

  function ok(data) {
    return { status: 200, data: data };
  }

  function fail(message, status) {
    return { status: status || 400, data: { error: message } };
  }

  function handle(pathname, method, url, body) {
    if (pathname === "/api/health" && method === "GET") {
      return ok({ ok: true, players: Object.keys(store.players).length, ads: store.ads.length, demo: true, time: Date.now() });
    }

    if (pathname === "/api/shop" && method === "GET") {
      return ok({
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
    }

    if (pathname === "/api/profile" && method === "GET") {
      var token = cleanToken(url.searchParams.get("token"));
      if (!token) return fail("token غير صالح");
      return ok({ profile: publicProfile(getOrCreatePlayer(token)) });
    }

    if (pathname === "/api/leaderboard" && method === "GET") {
      var players = Object.keys(store.players).map(function (key) { return store.players[key]; })
        .filter(function (player) { return player && player.name; })
        .sort(function (a, b) { return b.xp - a.xp; })
        .slice(0, 20)
        .map(function (player) {
          return {
            name: player.name,
            xp: player.xp,
            rank: rankInfo(player.xp),
            wins: player.wins,
            losses: player.losses
          };
        });
      return ok({ players: players });
    }

    if (method === "GET" && pathname === "/api/ads/feed") {
      var feedToken = cleanToken(url.searchParams.get("token"));
      var viewer = feedToken ? getOrCreatePlayer(feedToken) : null;
      var daily = viewer ? ensureDaily(viewer) : null;
      var ads = store.ads
        .filter(function (ad) { return ad.active && ad.budgetGold - ad.spentGold >= AD_PRICE_PER_IMPRESSION; })
        .filter(function (ad) { return !viewer || ad.ownerToken !== viewer.token; })
        .sort(function (a, b) { return a.impressions - b.impressions || a.createdAt - b.createdAt; })
        .slice(0, 12)
        .map(publicAd);
      return ok({
        ads: ads,
        daily: daily ? {
          adGold: daily.adGold,
          adGoldCap: DAILY_AD_GOLD_CAP,
          clickGold: daily.clickGold,
          clickGoldCap: DAILY_CLICK_GOLD_CAP,
          viewedAds: daily.viewedAds,
          clickedAds: daily.clickedAds
        } : null,
        rules: { viewReward: AD_VIEW_REWARD, clickReward: AD_CLICK_REWARD, pricePerImpression: AD_PRICE_PER_IMPRESSION }
      });
    }

    if (method === "GET" && pathname === "/api/ads/mine") {
      var mineToken = cleanToken(url.searchParams.get("token"));
      if (!mineToken) return fail("token غير صالح");
      return ok({
        ads: store.ads
          .filter(function (ad) { return ad.ownerToken === mineToken; })
          .sort(function (a, b) { return b.createdAt - a.createdAt; })
          .map(publicAd)
      });
    }

    if (method !== "POST") return fail("مسار غير معروف", 404);

    if (pathname === "/api/profile/name") {
      var nameToken = cleanToken(body.token);
      var name = sanitizeName(body.name);
      if (!nameToken) return fail("token غير صالح");
      if (name.length < 2) return fail("الاسم قصير جداً");
      var named = getOrCreatePlayer(nameToken);
      named.name = name;
      persist();
      return ok({ profile: publicProfile(named) });
    }

    if (pathname === "/api/shop/skin") {
      var skinToken = cleanToken(body.token);
      var skin = SKINS.filter(function (item) { return item.id === body.skinId; })[0];
      if (!skinToken) return fail("token غير صالح");
      if (!skin) return fail("سكن غير معروف");
      var buyer = getOrCreatePlayer(skinToken);
      if (buyer.skins.indexOf(skin.id) !== -1) return fail("تملك هذا السكن بالفعل");
      if (buyer.gold < skin.price) return fail("ذهب غير كافٍ");
      buyer.gold -= skin.price;
      buyer.skins.push(skin.id);
      buyer.skin = skin.id;
      persist();
      return ok({ profile: publicProfile(buyer) });
    }

    if (pathname === "/api/shop/equip") {
      var equipToken = cleanToken(body.token);
      var equipSkin = SKINS.filter(function (item) { return item.id === body.skinId; })[0];
      if (!equipToken) return fail("token غير صالح");
      if (!equipSkin) return fail("سكن غير معروف");
      var equipper = getOrCreatePlayer(equipToken);
      if (equipper.skins.indexOf(equipSkin.id) === -1) return fail("لا تملك هذا السكن");
      equipper.skin = equipSkin.id;
      persist();
      return ok({ profile: publicProfile(equipper) });
    }

    if (pathname === "/api/shop/boost") {
      var boostToken = cleanToken(body.token);
      if (!boostToken) return fail("token غير صالح");
      var booster = getOrCreatePlayer(boostToken);
      if (booster.gold < XP_BOOST_PRICE) return fail("ذهب غير كافٍ");
      booster.gold -= XP_BOOST_PRICE;
      booster.boostMatches += XP_BOOST_MATCHES;
      persist();
      return ok({ profile: publicProfile(booster) });
    }

    if (pathname === "/api/shop/gold") {
      var goldToken = cleanToken(body.token);
      var pack = GOLD_PACKS.filter(function (item) { return item.id === body.packId; })[0];
      if (!goldToken) return fail("token غير صالح");
      if (!pack) return fail("حزمة غير معروفة");
      var receiver = getOrCreatePlayer(goldToken);
      var granted = Math.round(pack.gold * (1 + pack.bonus / 100));
      receiver.gold += granted;
      persist();
      return ok({ profile: publicProfile(receiver), demo: true, granted: granted, message: "شراء تجريبي: لم يتم خصم أي مبلغ حقيقي" });
    }

    if (pathname === "/api/match/result") {
      var matchToken = cleanToken(body.token);
      if (!matchToken) return fail("token غير صالح");
      var player = getOrCreatePlayer(matchToken, body.name);
      var reward = awardMatch(player, { won: body.won, captures: body.captures, levelIndex: body.levelIndex });
      return ok({ reward: reward, profile: publicProfile(player) });
    }

    if (pathname === "/api/ads/create") {
      var createToken = cleanToken(body.token);
      if (!createToken) return fail("token غير صالح");
      var title = cleanText(body.title, 48);
      var text = cleanText(body.text, 140);
      var budget = clampInt(body.budget, AD_MIN_BUDGET, AD_MAX_BUDGET);
      if (title.length < 3) return fail("العنوان قصير جداً");
      if (text.length < 5) return fail("نص الإعلان قصير جداً");
      if (body.link && !isHttpUrl(body.link)) return fail("الرابط غير صالح");
      var advertiser = getOrCreatePlayer(createToken);
      if (advertiser.gold < budget) return fail("ذهب غير كافٍ لتمويل الحملة");
      advertiser.gold -= budget;
      var ad = {
        id: store.nextAdId++,
        ownerToken: createToken,
        ownerName: advertiser.name,
        title: title,
        text: text,
        link: body.link ? String(body.link).slice(0, 300) : "",
        budgetGold: budget,
        spentGold: 0,
        impressions: 0,
        clicks: 0,
        active: true,
        createdAt: Date.now()
      };
      store.ads.push(ad);
      persist();
      return ok({ ad: publicAd(ad), profile: publicProfile(advertiser) });
    }

    if (pathname === "/api/ads/view" || pathname === "/api/ads/click") {
      var adToken = cleanToken(body.token);
      if (!adToken) return fail("token غير صالح");
      var target = store.ads.filter(function (item) { return item.id === Number(body.adId); })[0];
      if (!target) return fail("الإعلان غير موجود", 404);
      var watcher = getOrCreatePlayer(adToken);
      var adDaily = ensureDaily(watcher);
      var isClick = pathname === "/api/ads/click";

      if (target.ownerToken === adToken) return fail(isClick ? "لا يمكنك النقر على إعلانك" : "لا يمكنك مشاهدة إعلانك");
      if (!isClick) {
        if (!target.active || target.budgetGold - target.spentGold < AD_PRICE_PER_IMPRESSION) return fail("انتهت ميزانية الإعلان");
        if (adDaily.viewedAds.indexOf(target.id) !== -1) return fail("شاهدت هذا الإعلان اليوم");
        if (adDaily.adGold + AD_VIEW_REWARD > DAILY_AD_GOLD_CAP) return fail("وصلت للحد اليومي من ذهب الإعلانات");
      } else {
        if (adDaily.clickedAds.indexOf(target.id) !== -1) return fail("نقرت على هذا الإعلان اليوم");
        if (adDaily.clickGold + AD_CLICK_REWARD > DAILY_CLICK_GOLD_CAP) return fail("وصلت للحد اليومي من ذهب النقرات");
      }

      if (!isClick) {
        target.spentGold += AD_PRICE_PER_IMPRESSION;
        target.impressions += 1;
        watcher.gold += AD_VIEW_REWARD;
        adDaily.adGold += AD_VIEW_REWARD;
        adDaily.adsWatched += 1;
        adDaily.viewedAds.push(target.id);
      } else {
        if (target.budgetGold - target.spentGold >= AD_CLICK_COST) {
          target.spentGold += AD_CLICK_COST;
          target.clicks += 1;
        }
        watcher.gold += AD_CLICK_REWARD;
        adDaily.clickGold += AD_CLICK_REWARD;
        adDaily.clicks += 1;
        adDaily.clickedAds.push(target.id);
      }
      if (target.budgetGold - target.spentGold < AD_PRICE_PER_IMPRESSION) target.active = false;
      persist();

      return ok({
        reward: isClick ? AD_CLICK_REWARD : AD_VIEW_REWARD,
        link: isClick ? (target.link || "") : undefined,
        ad: publicAd(target),
        profile: publicProfile(watcher)
      });
    }

    if (pathname === "/api/claims/request") {
      var claimToken = cleanToken(body.token);
      if (!claimToken) return fail("token غير صالح");
      if (!isEvmAddress(body.address)) return fail("عنوان محفظة EVM غير صالح");
      var amount = clampInt(body.amount, CLAIM_MIN_GOLD, 1000000);
      if (amount < CLAIM_MIN_GOLD) return fail("الحد الأدنى " + CLAIM_MIN_GOLD + " ذهب");
      var claimer = getOrCreatePlayer(claimToken);
      if (claimer.gold < amount) return fail("ذهب غير كافٍ");
      claimer.gold -= amount;
      var claim = {
        id: store.nextClaimId++,
        amount: amount,
        address: String(body.address),
        status: "pending",
        createdAt: Date.now()
      };
      claimer.claims = Array.isArray(claimer.claims) ? claimer.claims : [];
      claimer.claims.push(claim);
      if (claimer.claims.length > 50) claimer.claims = claimer.claims.slice(-50);
      persist();
      return ok({
        claim: claim,
        profile: publicProfile(claimer),
        message: "تم تسجيل الطلب. في النسخة التجريبية لا يتم إرسال معاملة على الشبكة."
      });
    }

    return fail("مسار غير معروف", 404);
  }

  var originalFetch = window.fetch.bind(window);

  window.fetch = function (input, options) {
    var opts = options || {};
    var raw = typeof input === "string" || input instanceof URL ? String(input) : input && input.url;
    var url;
    try {
      url = new URL(raw, location.href);
    } catch {
      return originalFetch(input, opts);
    }
    if (url.origin !== location.origin || url.pathname.indexOf(API_PREFIX) !== 0) {
      return originalFetch(input, opts);
    }

    var body = {};
    if (opts.body) {
      try {
        body = JSON.parse(typeof opts.body === "string" ? opts.body : String(opts.body));
      } catch {
        body = {};
      }
    }
    var apiPath = "/api/" + url.pathname.slice(API_PREFIX.length);
    var result = handle(apiPath, (opts.method || "GET").toUpperCase(), url, body);
    return Promise.resolve(new Response(JSON.stringify(result.data), {
      status: result.status,
      headers: { "Content-Type": "application/json; charset=utf-8" }
    }));
  };

  document.addEventListener("DOMContentLoaded", function () {
    var notice = document.getElementById("demoNotice");
    if (notice) notice.classList.remove("hidden");

    var onlineButton = document.getElementById("onlineBtn");
    if (onlineButton) {
      onlineButton.disabled = true;
      onlineButton.title = "الأونلاين غير متاح في النسخة التجريبية على GitHub Pages";
      onlineButton.classList.add("opacity-60", "cursor-not-allowed");
    }

    var config = document.querySelector(".online-config");
    if (config) config.hidden = true;

    var status = document.getElementById("onlineStatus");
    if (status) status.textContent = "الأونلاين يحتاج سيرفر (غير متاح على Pages)";
  });
})();
