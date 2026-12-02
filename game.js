(() => {
  "use strict";

  const WORLD_WIDTH = 1000;
  const WORLD_HEIGHT = 1800;
  const LAYOUT_HEIGHT = 1500;
  const MAX_LEVEL = 4;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const mainMenu = document.getElementById("mainMenu");
  const levelsPanel = document.getElementById("levelsPanel");
  const levelList = document.getElementById("levelList");
  const gameTopbar = document.getElementById("gameTopbar");
  const gameBottombar = document.getElementById("gameBottombar");
  const soloBtn = document.getElementById("soloBtn");
  const onlineBtn = document.getElementById("onlineBtn");
  const levelsBtn = document.getElementById("levelsBtn");
  const levelsBackBtn = document.getElementById("levelsBackBtn");
  const homeBtn = document.getElementById("homeBtn");
  const overlay = document.getElementById("overlay");
  const overlayLabel = document.getElementById("overlayLabel");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayMessage = document.getElementById("overlayMessage");
  const startBtn = document.getElementById("startBtn");
  const pauseBtn = document.getElementById("pauseBtn");
  const restartBtn = document.getElementById("restartBtn");
  const soundBtn = document.getElementById("soundBtn");
  const sendModeBtn = document.getElementById("sendModeBtn");
  const sendModeText = document.getElementById("sendModeText");
  const upgradeBtn = document.getElementById("upgradeBtn");
  const upgradeText = document.getElementById("upgradeText");
  const toast = document.getElementById("toast");
  const onlineStatus = document.getElementById("onlineStatus");
  const serverUrlInput = document.getElementById("serverUrlInput");
  const levelName = document.getElementById("levelName");
  const playerBaseCount = document.getElementById("playerBaseCount");
  const playerGoldCount = document.getElementById("playerGoldCount");
  const playerUnitCount = document.getElementById("playerUnitCount");
  const selectionName = document.getElementById("selectionName");
  const selectionUnits = document.getElementById("selectionUnits");
  const rankChip = document.getElementById("rankChip");
  const rankIcon = document.getElementById("rankIcon");
  const rankName = document.getElementById("rankName");
  const menuRankIcon = document.getElementById("menuRankIcon");
  const menuName = document.getElementById("menuName");
  const menuRankName = document.getElementById("menuRankName");
  const menuGold = document.getElementById("menuGold");
  const menuXpBar = document.getElementById("menuXpBar");
  const menuXpText = document.getElementById("menuXpText");
  const profileBtn = document.getElementById("profileBtn");
  const shopBtn = document.getElementById("shopBtn");
  const adsBtn = document.getElementById("adsBtn");
  const settingsBtn = document.getElementById("settingsBtn");
  const leaderboardBtn = document.getElementById("leaderboardBtn");
  const sidePanel = document.getElementById("sidePanel");
  const panelTitle = document.getElementById("panelTitle");
  const panelBody = document.getElementById("panelBody");
  const panelCloseBtn = document.getElementById("panelCloseBtn");
  const adBillboard = document.getElementById("adBillboard");
  const overlayRewards = document.getElementById("overlayRewards");

  const colors = {
    player: {
      core: "#23d3b8",
      rim: "#8fffee",
      dark: "#0c7067",
      glow: "rgba(35, 211, 184, 0.42)"
    },
    enemy: {
      core: "#ff6860",
      rim: "#ffd0bc",
      dark: "#9d2f35",
      glow: "rgba(255, 104, 96, 0.38)"
    },
    neutral: {
      core: "#c7beb1",
      rim: "#fff0d2",
      dark: "#696158",
      glow: "rgba(255, 240, 210, 0.2)"
    }
  };

  const skinPalettes = {
    default: { core: "#23d3b8", rim: "#8fffee", dark: "#0c7067", glow: "rgba(35, 211, 184, 0.42)" },
    neon: { core: "#39ff88", rim: "#d4ffe8", dark: "#0b7a45", glow: "rgba(57, 255, 136, 0.45)" },
    sunset: { core: "#ff9f43", rim: "#ffe2b8", dark: "#a34d10", glow: "rgba(255, 159, 67, 0.45)" },
    ice: { core: "#7fd8ff", rim: "#e8fbff", dark: "#1a6b96", glow: "rgba(127, 216, 255, 0.45)" },
    toxic: { core: "#c6ff3d", rim: "#f4ffd0", dark: "#5d7a10", glow: "rgba(198, 255, 61, 0.42)" },
    royal: { core: "#b06bff", rim: "#ecd9ff", dark: "#5a2c96", glow: "rgba(176, 107, 255, 0.45)" },
    galaxy: { core: "#ff6bd6", rim: "#ffd9f5", dark: "#8a2a6f", glow: "rgba(255, 107, 214, 0.45)" }
  };

  const levels = [
    {
      name: "Lagoon 1",
      aiDelay: 2.9,
      bases: [
        { x: 205, y: 1185, owner: "player", units: 30, level: 1 },
        { x: 795, y: 310, owner: "enemy", units: 26, level: 1 },
        { x: 505, y: 735, owner: "neutral", units: 18, level: 1 }
      ]
    },
    {
      name: "Reef 2",
      aiDelay: 2.5,
      bases: [
        { x: 190, y: 1190, owner: "player", units: 34, level: 1 },
        { x: 820, y: 280, owner: "enemy", units: 30, level: 1 },
        { x: 760, y: 940, owner: "neutral", units: 22, level: 1 },
        { x: 405, y: 620, owner: "neutral", units: 16, level: 1 }
      ]
    },
    {
      name: "Bloom 3",
      aiDelay: 2.25,
      bases: [
        { x: 170, y: 1260, owner: "player", units: 42, level: 2 },
        { x: 820, y: 240, owner: "enemy", units: 38, level: 2 },
        { x: 235, y: 520, owner: "enemy", units: 20, level: 1 },
        { x: 805, y: 1030, owner: "neutral", units: 28, level: 1 },
        { x: 500, y: 760, owner: "neutral", units: 20, level: 1 }
      ]
    },
    {
      name: "Current 4",
      aiDelay: 2.0,
      bases: [
        { x: 165, y: 1300, owner: "player", units: 45, level: 2 },
        { x: 845, y: 220, owner: "enemy", units: 44, level: 2 },
        { x: 160, y: 420, owner: "enemy", units: 24, level: 1 },
        { x: 820, y: 1150, owner: "neutral", units: 30, level: 2 },
        { x: 500, y: 760, owner: "neutral", units: 36, level: 2 },
        { x: 330, y: 990, owner: "neutral", units: 16, level: 1 }
      ]
    },
    {
      name: "Pulse 5",
      aiDelay: 1.75,
      bases: [
        { x: 180, y: 1290, owner: "player", units: 50, level: 2 },
        { x: 815, y: 210, owner: "enemy", units: 50, level: 2 },
        { x: 210, y: 330, owner: "enemy", units: 30, level: 2 },
        { x: 830, y: 1180, owner: "enemy", units: 24, level: 1 },
        { x: 500, y: 735, owner: "neutral", units: 42, level: 2 },
        { x: 285, y: 890, owner: "neutral", units: 20, level: 1 },
        { x: 715, y: 600, owner: "neutral", units: 20, level: 1 }
      ]
    },
    {
      name: "Abyss 6",
      aiDelay: 1.6,
      bases: [
        { x: 175, y: 1280, owner: "player", units: 52, level: 2 },
        { x: 820, y: 205, owner: "enemy", units: 52, level: 2 },
        { x: 205, y: 420, owner: "enemy", units: 28, level: 2 },
        { x: 790, y: 1010, owner: "enemy", units: 26, level: 1 },
        { x: 500, y: 700, owner: "neutral", units: 46, level: 2 },
        { x: 300, y: 900, owner: "neutral", units: 24, level: 2 },
        { x: 690, y: 480, owner: "neutral", units: 22, level: 1 },
        { x: 500, y: 1280, owner: "neutral", units: 18, level: 1 }
      ]
    },
    {
      name: "Storm 7",
      aiDelay: 1.5,
      bases: [
        { x: 165, y: 1300, owner: "player", units: 56, level: 3 },
        { x: 835, y: 200, owner: "enemy", units: 56, level: 3 },
        { x: 190, y: 360, owner: "enemy", units: 32, level: 2 },
        { x: 815, y: 1120, owner: "enemy", units: 30, level: 2 },
        { x: 500, y: 700, owner: "neutral", units: 50, level: 3 },
        { x: 330, y: 500, owner: "neutral", units: 26, level: 2 },
        { x: 670, y: 960, owner: "neutral", units: 26, level: 2 },
        { x: 500, y: 1200, owner: "neutral", units: 20, level: 1 }
      ]
    },
    {
      name: "Fracture 8",
      aiDelay: 1.4,
      bases: [
        { x: 160, y: 1310, owner: "player", units: 58, level: 3 },
        { x: 840, y: 190, owner: "enemy", units: 58, level: 3 },
        { x: 175, y: 520, owner: "enemy", units: 34, level: 2 },
        { x: 825, y: 960, owner: "enemy", units: 32, level: 2 },
        { x: 500, y: 760, owner: "neutral", units: 54, level: 3 },
        { x: 500, y: 380, owner: "neutral", units: 28, level: 2 },
        { x: 500, y: 1140, owner: "neutral", units: 28, level: 2 },
        { x: 300, y: 760, owner: "neutral", units: 22, level: 1 },
        { x: 700, y: 760, owner: "neutral", units: 22, level: 1 }
      ]
    },
    {
      name: "Nebula 9",
      aiDelay: 1.3,
      bases: [
        { x: 155, y: 1320, owner: "player", units: 60, level: 3 },
        { x: 845, y: 185, owner: "enemy", units: 62, level: 3 },
        { x: 165, y: 340, owner: "enemy", units: 36, level: 2 },
        { x: 835, y: 1180, owner: "enemy", units: 34, level: 2 },
        { x: 500, y: 740, owner: "neutral", units: 58, level: 3 },
        { x: 320, y: 470, owner: "neutral", units: 30, level: 2 },
        { x: 680, y: 1020, owner: "neutral", units: 30, level: 2 },
        { x: 320, y: 1040, owner: "neutral", units: 24, level: 2 },
        { x: 680, y: 450, owner: "neutral", units: 24, level: 2 }
      ]
    },
    {
      name: "Core 10",
      aiDelay: 1.2,
      bases: [
        { x: 150, y: 1330, owner: "player", units: 64, level: 4 },
        { x: 850, y: 180, owner: "enemy", units: 66, level: 4 },
        { x: 155, y: 300, owner: "enemy", units: 40, level: 3 },
        { x: 845, y: 1240, owner: "enemy", units: 38, level: 2 },
        { x: 500, y: 740, owner: "neutral", units: 62, level: 4 },
        { x: 300, y: 480, owner: "neutral", units: 34, level: 2 },
        { x: 700, y: 1000, owner: "neutral", units: 34, level: 2 },
        { x: 300, y: 1010, owner: "neutral", units: 28, level: 2 },
        { x: 700, y: 470, owner: "neutral", units: 28, level: 2 },
        { x: 500, y: 1180, owner: "neutral", units: 22, level: 1 }
      ]
    }
  ];

  const view = {
    width: 1,
    height: 1,
    dpr: 1,
    scale: 1,
    offsetX: 0,
    offsetY: 0
  };

  const state = {
    phase: "menu",
    mode: "solo",
    localOwner: "player",
    sendMode: localStorage.getItem("jelly-surge-send-mode") || "half",
    levelIndex: 0,
    bases: [],
    blobs: [],
    effects: [],
    selectedId: null,
    drag: null,
    aiClock: 1.5,
    time: 0,
    lastFrame: performance.now(),
    muted: localStorage.getItem("jelly-surge-muted") === "1",
    toastTimer: 0,
    token: getToken(),
    profile: null,
    adsFeed: [],
    adsDaily: null,
    adsRules: null,
    adIndex: 0,
    captures: 0,
    reportedResult: false,
    panel: null,
    online: {
      socket: null,
      room: null,
      side: null,
      intentionalClose: false
    }
  };

  let audioContext = null;

  /* ------------------------------------------------------------------ */
  /* Identity + API                                                     */
  /* ------------------------------------------------------------------ */

  function getToken() {
    const saved = localStorage.getItem("jelly-surge-token");
    if (saved && /^[A-Za-z0-9_-]{8,64}$/.test(saved)) {
      return saved;
    }
    const token = createToken();
    localStorage.setItem("jelly-surge-token", token);
    return token;
  }

  function createToken() {
    const bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function apiUrl(path) {
    const base = new URL(".", location.href).pathname;
    return base + path.replace(/^\/+/, "");
  }

  async function api(path, options = {}) {
    const response = await fetch(apiUrl(path), {
      headers: { "Content-Type": "application/json" },
      ...options
    });
    let data = {};
    try {
      data = await response.json();
    } catch {
      data = {};
    }
    if (!response.ok) {
      throw new Error(data.error || "تعذر تنفيذ الطلب");
    }
    return data;
  }

  function formatGold(value) {
    return Math.round(Number(value) || 0).toLocaleString("en-US");
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));
  }

  function applySkin(skinId) {
    Object.assign(colors.player, skinPalettes[skinId] || skinPalettes.default);
  }

  function applyProfile(profile) {
    if (!profile) return;
    state.profile = profile;
    playerGoldCount.textContent = formatGold(profile.gold);
    menuGold.textContent = formatGold(profile.gold);
    rankIcon.textContent = profile.rank.icon;
    rankName.textContent = profile.rank.name;
    menuRankIcon.textContent = profile.rank.icon;
    menuName.textContent = profile.name;
    menuRankName.textContent = profile.rank.name;
    menuXpBar.style.width = `${Math.round(profile.rank.progress * 100)}%`;
    menuXpText.textContent = profile.rank.next
      ? `${formatGold(profile.xp)} / ${formatGold(profile.rank.next.min)} XP · متبقٍ ${formatGold(profile.rank.toNext)}`
      : `${formatGold(profile.xp)} XP · أعلى رتبة`;
    applySkin(profile.skin);
  }

  async function loadProfile() {
    try {
      const data = await api(`/api/profile?token=${encodeURIComponent(state.token)}`);
      applyProfile(data.profile);
    } catch (error) {
      showToast(error.message);
    }
  }

  function maxUnlockedLevel() {
    return Math.min(levels.length - 1, Math.max(0, Number(localStorage.getItem("jelly-surge-max-level") || 0)));
  }

  function unlockLevel(index) {
    const next = Math.max(maxUnlockedLevel(), Math.min(levels.length - 1, index));
    localStorage.setItem("jelly-surge-max-level", String(next));
  }

  function clearRewards() {
    overlayRewards.classList.add("hidden");
    overlayRewards.innerHTML = "";
  }

  function showRewards(reward) {
    if (!reward) {
      clearRewards();
      return;
    }
    const parts = [];
    if (reward.goldGain > 0) parts.push(`<span class="reward-gold">+${formatGold(reward.goldGain)} ذهب</span>`);
    if (reward.xpGain > 0) parts.push(`<span class="reward-xp">+${formatGold(reward.xpGain)} XP${reward.boostUsed ? " (مضاعف)" : ""}</span>`);
    if (reward.rankedUp) parts.push(`<span class="reward-rank">ترقية رتبة! ${reward.rank.icon} ${escapeHtml(reward.rank.name)}</span>`);
    if (!parts.length) {
      clearRewards();
      return;
    }
    overlayRewards.innerHTML = parts.join("");
    overlayRewards.classList.remove("hidden");
  }

  function reportMatch(won) {
    if (state.reportedResult) return;
    state.reportedResult = true;
    const payload = {
      won,
      captures: state.captures,
      levelIndex: state.levelIndex
    };

    if (state.mode === "online") {
      sendOnline({ type: "matchResult", ...payload });
      return;
    }

    api("/api/match/result", {
      method: "POST",
      body: JSON.stringify({ token: state.token, mode: "solo", ...payload })
    })
      .then((data) => {
        applyProfile(data.profile);
        showRewards(data.reward);
      })
      .catch((error) => showToast(error.message));
  }

  /* ------------------------------------------------------------------ */
  /* Panels                                                             */
  /* ------------------------------------------------------------------ */

  function openPanel(title) {
    if (state.phase === "playing") {
      togglePause();
    }
    panelTitle.textContent = title;
    state.panel = title;
    showGrid(sidePanel);
    panelBody.scrollTop = 0;
  }

  function closePanel() {
    state.panel = null;
    hideElement(sidePanel);
  }

  function renderClaims(claims) {
    if (!claims || !claims.length) {
      return `<div class="empty-state">لا توجد طلبات سحب بعد.</div>`;
    }
    return claims.map((claim) => `
      <div class="claim-row">
        <div class="row-between">
          <strong>${formatGold(claim.amount)} ذهب</strong>
          <span class="tag ${claim.status === "pending" ? "tag-gold" : "tag-player"}">${claim.status === "pending" ? "قيد الانتظار" : escapeHtml(claim.status)}</span>
        </div>
        <span class="ltr-code">${escapeHtml(claim.address)}</span>
      </div>
    `).join("");
  }

  async function openProfilePanel() {
    openPanel("ملفي الشخصي");
    panelBody.innerHTML = `<div class="empty-state">جارٍ التحميل…</div>`;
    try {
      const data = await api(`/api/profile?token=${encodeURIComponent(state.token)}`);
      applyProfile(data.profile);
      const profile = data.profile;
      panelBody.innerHTML = `
        <div class="stack">
          <div class="stat-grid">
            <div class="stat-cell"><strong>${formatGold(profile.gold)}</strong><small>ذهب</small></div>
            <div class="stat-cell"><strong>${profile.rank.icon} ${escapeHtml(profile.rank.name)}</strong><small>الرتبة</small></div>
            <div class="stat-cell"><strong>${profile.wins} / ${profile.losses}</strong><small>فوز / خسارة</small></div>
            <div class="stat-cell"><strong>${profile.matches}</strong><small>مباريات</small></div>
            <div class="stat-cell"><strong>${profile.captures}</strong><small>نوى مستولى عليها</small></div>
            <div class="stat-cell"><strong>${formatGold(profile.xp)}</strong><small>XP</small></div>
          </div>

          <div class="daily-meter">
            <div class="row-between">
              <span class="text-xs text-muted">ذهب الإعلانات اليوم</span>
              <span class="text-xs text-gold">${profile.daily.adGold} / ${profile.daily.adGoldCap}</span>
            </div>
            <div class="daily-meter-bar"><span class="daily-meter-fill" style="width:${Math.min(100, (profile.daily.adGold / Math.max(1, profile.daily.adGoldCap)) * 100)}%"></span></div>
          </div>

          <div class="form-row">
            <label class="form-label" for="profileNameInput">اسم اللاعب</label>
            <div class="row-between">
              <input id="profileNameInput" class="input-field" maxlength="18" value="${escapeHtml(profile.name)}">
              <button id="saveNameBtn" class="btn-sm player" type="button">حفظ</button>
            </div>
          </div>

          <p class="section-title">جسر البلوكشين · Polygon</p>
          <p class="shop-note">حوّل ذهب اللعبة إلى رموز JELLY على شبكة Polygon. النسخة التجريبية تسجّل الطلب فقط ولا ترسل معاملة حقيقية.</p>
          <div class="form-row">
            <label class="form-label" for="claimAddress">عنوان المحفظة (0x…)</label>
            <input id="claimAddress" class="input-field ltr" placeholder="0x0000000000000000000000000000000000000000">
          </div>
          <div class="form-row">
            <label class="form-label" for="claimAmount">المبلغ بالذهب (الحد الأدنى 500)</label>
            <input id="claimAmount" class="input-field ltr" type="number" min="500" step="100" value="500">
          </div>
          <button id="claimBtn" class="menu-button button-press" type="button">طلب سحب</button>
          <p class="section-title">طلبات السحب</p>
          ${renderClaims(profile.claims)}
        </div>
      `;

      panelBody.querySelector("#saveNameBtn").addEventListener("click", saveName);
      panelBody.querySelector("#claimBtn").addEventListener("click", requestClaim);
    } catch (error) {
      panelBody.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
    }
  }

  async function saveName() {
    const input = panelBody.querySelector("#profileNameInput");
    if (!input) return;
    try {
      const data = await api("/api/profile/name", {
        method: "POST",
        body: JSON.stringify({ token: state.token, name: input.value })
      });
      applyProfile(data.profile);
      showToast("تم حفظ الاسم");
      await openProfilePanel();
    } catch (error) {
      showToast(error.message);
    }
  }

  async function requestClaim() {
    const address = panelBody.querySelector("#claimAddress");
    const amount = panelBody.querySelector("#claimAmount");
    if (!address || !amount) return;
    try {
      const data = await api("/api/claims/request", {
        method: "POST",
        body: JSON.stringify({ token: state.token, address: address.value.trim(), amount: Number(amount.value) })
      });
      applyProfile(data.profile);
      showToast(data.message || "تم تسجيل الطلب");
      await openProfilePanel();
    } catch (error) {
      showToast(error.message);
    }
  }

  async function openShopPanel() {
    openPanel("المتجر");
    panelBody.innerHTML = `<div class="empty-state">جارٍ التحميل…</div>`;
    try {
      const [shopData, profileData] = await Promise.all([
        api("/api/shop"),
        api(`/api/profile?token=${encodeURIComponent(state.token)}`)
      ]);
      applyProfile(profileData.profile);
      renderShop(shopData);
    } catch (error) {
      panelBody.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
    }
  }

  function renderShop(shopData) {
    const profile = state.profile;
    const skinsHtml = shopData.skins.map((skin) => {
      const owned = profile.skins.includes(skin.id);
      const equipped = profile.skin === skin.id;
      let action;
      if (equipped) {
        action = `<span class="tag tag-player">مُجهّز</span>`;
      } else if (owned) {
        action = `<button class="btn-sm player" data-equip="${skin.id}" type="button">تجهيز</button>`;
      } else {
        action = `<button class="btn-sm gold" data-buy-skin="${skin.id}" type="button" ${profile.gold < skin.price ? "disabled" : ""}>شراء</button>`;
      }
      return `
        <div class="shop-card">
          <div class="shop-card-head">
            <strong>${escapeHtml(skin.name)}</strong>
            <span class="swatch" style="background:${skin.palette.core};box-shadow:inset 0 0 0 2px rgba(255,255,255,.25),0 0 14px ${skin.palette.glow}"></span>
          </div>
          <span class="shop-price">${skin.price === 0 ? "مجاني" : `${formatGold(skin.price)} ذهب`}</span>
          ${action}
        </div>
      `;
    }).join("");

    const packsHtml = shopData.goldPacks.map((pack) => {
      const total = Math.round(pack.gold * (1 + pack.bonus / 100));
      return `
        <div class="shop-card wide">
          <div class="shop-card-head">
            <strong>${escapeHtml(pack.name)}</strong>
            <span class="tag tag-gold">$${pack.price.toFixed(2)}</span>
          </div>
          <span class="shop-note">${formatGold(total)} ذهب${pack.bonus ? ` · +${pack.bonus}% إضافي` : ""}</span>
          <button class="btn-sm gold" data-buy-pack="${pack.id}" type="button">شراء تجريبي</button>
        </div>
      `;
    }).join("");

    const boost = shopData.boost;
    panelBody.innerHTML = `
      <div class="stack">
        <p class="section-title">سعر الذهب</p>
        <div class="shop-grid">${packsHtml}</div>
        <p class="shop-note">باقات تجريبية: لا يتم خصم مال حقيقي. اربط بوابة دفع قبل الإطلاق.</p>

        <p class="section-title">مضاعف الخبرة</p>
        <div class="shop-card wide">
          <div class="shop-card-head">
            <strong>مضاعف XP ×${boost.multiplier}</strong>
            <span class="shop-price">${formatGold(boost.price)} ذهب</span>
          </div>
          <span class="shop-note">لمدة ${boost.matches} مباريات. لديك حالياً ${profile.boostMatches} مباراة مضاعفة.</span>
          <button class="btn-sm gold" data-buy-boost type="button" ${profile.gold < boost.price ? "disabled" : ""}>شراء المضاعف</button>
        </div>

        <p class="section-title">سكنات الهلام</p>
        <div class="shop-grid">${skinsHtml}</div>
      </div>
    `;

    panelBody.querySelectorAll("[data-buy-pack]").forEach((button) => {
      button.addEventListener("click", () => buyGoldPack(button.dataset.buyPack));
    });
    panelBody.querySelectorAll("[data-buy-skin]").forEach((button) => {
      button.addEventListener("click", () => buySkin(button.dataset.buySkin));
    });
    panelBody.querySelectorAll("[data-equip]").forEach((button) => {
      button.addEventListener("click", () => equipSkin(button.dataset.equip));
    });
    const boostButton = panelBody.querySelector("[data-buy-boost]");
    if (boostButton) boostButton.addEventListener("click", buyBoost);
  }

  async function buyGoldPack(packId) {
    try {
      const data = await api("/api/shop/gold", {
        method: "POST",
        body: JSON.stringify({ token: state.token, packId })
      });
      applyProfile(data.profile);
      showToast(`+${formatGold(data.granted)} ذهب (شراء تجريبي)`);
      blip(700, 0.08, "triangle");
      await openShopPanel();
    } catch (error) {
      showToast(error.message);
    }
  }

  async function buySkin(skinId) {
    try {
      const data = await api("/api/shop/skin", {
        method: "POST",
        body: JSON.stringify({ token: state.token, skinId })
      });
      applyProfile(data.profile);
      showToast("تم شراء السكن وتجهيزه");
      blip(660, 0.07, "triangle");
      await openShopPanel();
    } catch (error) {
      showToast(error.message);
    }
  }

  async function equipSkin(skinId) {
    try {
      const data = await api("/api/shop/equip", {
        method: "POST",
        body: JSON.stringify({ token: state.token, skinId })
      });
      applyProfile(data.profile);
      showToast("تم تجهيز السكن");
      await openShopPanel();
    } catch (error) {
      showToast(error.message);
    }
  }

  async function buyBoost() {
    try {
      const data = await api("/api/shop/boost", {
        method: "POST",
        body: JSON.stringify({ token: state.token })
      });
      applyProfile(data.profile);
      showToast("تم تفعيل مضاعف الخبرة");
      await openShopPanel();
    } catch (error) {
      showToast(error.message);
    }
  }

  async function openLeaderboardPanel() {
    openPanel("المتصدرون");
    panelBody.innerHTML = `<div class="empty-state">جارٍ التحميل…</div>`;
    try {
      const data = await api("/api/leaderboard");
      if (!data.players.length) {
        panelBody.innerHTML = `<div class="empty-state">لا يوجد لاعبون بعد.</div>`;
        return;
      }
      panelBody.innerHTML = `<div class="stack">${data.players.map((player, index) => `
        <div class="leader-row">
          <span class="leader-rank">${index + 1}</span>
          <span class="leader-name">${escapeHtml(player.name)} <span class="tag tag-gold">${player.rank.icon} ${escapeHtml(player.rank.name)}</span></span>
          <span class="leader-xp">${formatGold(player.xp)} XP</span>
        </div>
      `).join("")}</div>`;
    } catch (error) {
      panelBody.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Ads                                                                */
  /* ------------------------------------------------------------------ */

  async function loadAds() {
    try {
      const data = await api(`/api/ads/feed?token=${encodeURIComponent(state.token)}`);
      state.adsFeed = data.ads || [];
      state.adsDaily = data.daily || null;
      state.adsRules = data.rules || null;
      if (state.adIndex >= state.adsFeed.length) state.adIndex = 0;
      renderBillboard();
    } catch {
      state.adsFeed = [];
      renderBillboard();
    }
  }

  function renderBillboard() {
    if (!state.adsFeed.length) {
      adBillboard.innerHTML = `<div class="ad-billboard-empty">لا توجد إعلانات نشطة بعد. أنشئ حملتك من زر «الإعلانات» وستظهر هنا.</div>`;
      return;
    }

    const ad = state.adsFeed[state.adIndex % state.adsFeed.length];
    const daily = state.adsDaily;
    const rules = state.adsRules || { viewReward: 1, clickReward: 3 };
    const viewed = Boolean(daily && daily.viewedAds.includes(ad.id));
    const capReached = Boolean(daily && daily.adGold + rules.viewReward > daily.adGoldCap);

    adBillboard.innerHTML = `
      <div class="ad-head">
        <span class="ad-title">${escapeHtml(ad.title)}</span>
        <span class="tag tag-gold">إعلان</span>
      </div>
      <div class="ad-body">${escapeHtml(ad.text)}</div>
      <div class="ad-meta">
        <span>${ad.impressions} مشاهدة · ${formatGold(ad.remaining)} ذهب متبقٍ</span>
        <div class="ad-actions">
          <button class="btn-sm" data-ad-next type="button">التالي</button>
          ${ad.link ? `<button class="btn-sm" data-ad-visit="${ad.id}" type="button">زيارة</button>` : ""}
          <button class="btn-sm gold" data-ad-view="${ad.id}" type="button" ${viewed || capReached ? "disabled" : ""}>${viewed ? "تمت المشاهدة" : `مشاهدة +${rules.viewReward}`}</button>
        </div>
      </div>
    `;

    const nextButton = adBillboard.querySelector("[data-ad-next]");
    if (nextButton) {
      nextButton.addEventListener("click", () => {
        state.adIndex = (state.adIndex + 1) % state.adsFeed.length;
        renderBillboard();
      });
    }

    const viewButton = adBillboard.querySelector("[data-ad-view]");
    if (viewButton) {
      viewButton.addEventListener("click", () => viewAd(Number(viewButton.dataset.adView), false));
    }

    const visitButton = adBillboard.querySelector("[data-ad-visit]");
    if (visitButton) {
      visitButton.addEventListener("click", () => visitAd(Number(visitButton.dataset.adVisit)));
    }
  }

  async function openAdsPanel() {
    openPanel("الإعلانات");
    panelBody.innerHTML = `<div class="empty-state">جارٍ التحميل…</div>`;
    try {
      const [feed, mine] = await Promise.all([
        api(`/api/ads/feed?token=${encodeURIComponent(state.token)}`),
        api(`/api/ads/mine?token=${encodeURIComponent(state.token)}`)
      ]);
      state.adsFeed = feed.ads || [];
      state.adsDaily = feed.daily || null;
      state.adsRules = feed.rules || null;
      renderAdsPanel(feed, mine.ads || []);
    } catch (error) {
      panelBody.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
    }
  }

  function renderAdsPanel(feed, mine) {
    const daily = feed.daily;
    const rules = feed.rules;

    const adsHtml = feed.ads.length ? feed.ads.map((ad) => {
      const viewed = daily.viewedAds.includes(ad.id);
      const canView = !viewed && daily.adGold + rules.viewReward <= daily.adGoldCap;
      return `
        <div class="shop-card wide">
          <div class="shop-card-head">
            <strong>${escapeHtml(ad.title)}</strong>
            <span class="tag tag-gold">+${rules.viewReward} ذهب</span>
          </div>
          <span class="shop-note">${escapeHtml(ad.text)}</span>
          <div class="row-between">
            <span class="shop-note">${ad.impressions} مشاهدة · ${formatGold(ad.remaining)} ذهب متبقٍ</span>
            <div class="ad-actions">
              ${ad.link ? `<button class="btn-sm" data-visit="${ad.id}" type="button">زيارة +${rules.clickReward}</button>` : ""}
              <button class="btn-sm gold" data-view="${ad.id}" type="button" ${canView ? "" : "disabled"}>${viewed ? "تمت المشاهدة" : "مشاهدة"}</button>
            </div>
          </div>
        </div>
      `;
    }).join("") : `<div class="empty-state">لا توجد إعلانات متاحة الآن. كن أول من ينشئ حملة!</div>`;

    const mineHtml = mine.length ? mine.map((ad) => `
      <div class="shop-card wide">
        <div class="shop-card-head">
          <strong>${escapeHtml(ad.title)}</strong>
          <span class="tag ${ad.active ? "tag-player" : "tag-danger"}">${ad.active ? "نشط" : "منتهي"}</span>
        </div>
        <span class="shop-note">${ad.impressions} مشاهدة · ${ad.clicks} نقرة · ${formatGold(ad.spent)} / ${formatGold(ad.budget)} ذهب</span>
        <div class="daily-meter-bar"><span class="daily-meter-fill" style="width:${Math.min(100, (ad.spent / Math.max(1, ad.budget)) * 100)}%"></span></div>
      </div>
    `).join("") : `<div class="empty-state">لم تنشئ حملات بعد.</div>`;

    panelBody.innerHTML = `
      <div class="stack">
        <div class="stat-grid">
          <div class="stat-cell"><strong>${daily.adGold} / ${daily.adGoldCap}</strong><small>ذهب الإعلانات اليوم</small></div>
          <div class="stat-cell"><strong>${formatGold(state.profile ? state.profile.gold : 0)}</strong><small>رصيدك</small></div>
        </div>
        <p class="shop-note">كل مشاهدة تمنحك ${rules.viewReward} ذهب، وكل نقرة ${rules.clickReward} ذهب. المعلن يدفع ${rules.pricePerImpression} ذهب لكل مشاهدة.</p>

        <p class="section-title">إعلانات متاحة</p>
        ${adsHtml}

        <p class="section-title">أنشئ حملتك</p>
        <div class="form-row"><label class="form-label" for="adTitle">العنوان</label><input id="adTitle" class="input-field" maxlength="48" placeholder="مثال: انضم لفريقي"></div>
        <div class="form-row"><label class="form-label" for="adText">النص</label><textarea id="adText" class="textarea-field" maxlength="140" placeholder="وصف قصير يظهر للاعبين"></textarea></div>
        <div class="form-row"><label class="form-label" for="adLink">رابط (اختياري)</label><input id="adLink" class="input-field ltr" maxlength="300" placeholder="https://"></div>
        <div class="form-row"><label class="form-label" for="adBudget">الميزانية بالذهب (100 - 5000)</label><input id="adBudget" class="input-field ltr" type="number" min="100" max="5000" step="100" value="100"></div>
        <button id="createAdBtn" class="menu-primary button-press" type="button">إنشاء الحملة</button>

        <p class="section-title">حملاتي</p>
        ${mineHtml}
      </div>
    `;

    panelBody.querySelectorAll("[data-view]").forEach((button) => {
      button.addEventListener("click", () => viewAd(Number(button.dataset.view), true));
    });
    panelBody.querySelectorAll("[data-visit]").forEach((button) => {
      button.addEventListener("click", () => visitAd(Number(button.dataset.visit)));
    });
    const createButton = panelBody.querySelector("#createAdBtn");
    if (createButton) createButton.addEventListener("click", createAd);
  }

  async function createAd() {
    const titleInput = panelBody.querySelector("#adTitle");
    const textInput = panelBody.querySelector("#adText");
    const linkInput = panelBody.querySelector("#adLink");
    const budgetInput = panelBody.querySelector("#adBudget");
    if (!titleInput || !textInput || !budgetInput) return;

    try {
      const data = await api("/api/ads/create", {
        method: "POST",
        body: JSON.stringify({
          token: state.token,
          title: titleInput.value,
          text: textInput.value,
          link: linkInput ? linkInput.value.trim() : "",
          budget: Number(budgetInput.value)
        })
      });
      applyProfile(data.profile);
      showToast("تم إنشاء الحملة ونشرها");
      blip(620, 0.08, "triangle");
      await openAdsPanel();
      await loadAds();
    } catch (error) {
      showToast(error.message);
    }
  }

  async function viewAd(adId, refreshPanel) {
    try {
      const data = await api("/api/ads/view", {
        method: "POST",
        body: JSON.stringify({ token: state.token, adId })
      });
      applyProfile(data.profile);
      showToast(`+${data.reward} ذهب من مشاهدة الإعلان`);
      blip(640, 0.07, "triangle");
      await loadAds();
      if (refreshPanel) await openAdsPanel();
    } catch (error) {
      showToast(error.message);
    }
  }

  async function visitAd(adId) {
    try {
      const data = await api("/api/ads/click", {
        method: "POST",
        body: JSON.stringify({ token: state.token, adId })
      });
      applyProfile(data.profile);
      showToast(`+${data.reward} ذهب`);
      if (data.link) {
        window.open(data.link, "_blank", "noopener,noreferrer");
      }
      await loadAds();
      if (state.panel === "الإعلانات") await openAdsPanel();
    } catch (error) {
      showToast(error.message);
    }
  }

  const pauseIcons = {
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3v14H7zM14 5h3v14h-3z"></path></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"></path></svg>'
  };

  function capFor(level) {
    return 34 + level * 22;
  }

  function rateFor(level) {
    return 1.2 + level * 0.72;
  }

  function radiusFor(base) {
    return 48 + base.level * 9;
  }

  function upgradeCost(base) {
    return 18 + base.level * 17;
  }

  function createBase(raw, index) {
    const base = {
      id: `b${index}`,
      x: raw.x,
      y: raw.y * (WORLD_HEIGHT / LAYOUT_HEIGHT),
      owner: raw.owner,
      units: raw.units,
      level: raw.level,
      cap: capFor(raw.level),
      pulse: Math.random() * 10,
      captureFlash: 0
    };
    return base;
  }

  function loadLevel(index, options = {}) {
    const clamped = ((index % levels.length) + levels.length) % levels.length;
    const definition = levels[clamped];
    state.phase = options.phase || "menu";
    state.levelIndex = clamped;
    state.bases = definition.bases.map(createBase);
    state.blobs = [];
    state.effects = [];
    state.selectedId = null;
    state.drag = null;
    state.aiClock = definition.aiDelay;
    state.captures = 0;
    state.reportedResult = false;
    closePanel();
    clearRewards();
    levelName.textContent = definition.name;
    updateHud();
    setPauseIcon(false);
    hideOverlay();
  }

  function startSolo(index = state.levelIndex) {
    closeOnline();
    state.mode = "solo";
    state.localOwner = "player";
    hideMainMenu();
    hideLevelsPanel();
    loadLevel(index, { phase: "playing" });
    startLevel();
  }

  function startLevel() {
    state.phase = "playing";
    state.lastFrame = performance.now();
    hideMainMenu();
    hideLevelsPanel();
    setGameChrome(true);
    hideOverlay();
    setPauseIcon(false);
    updateHud();
    blip(360, 0.07, "triangle");
  }

  function restartLevel() {
    if (state.mode === "online") {
      sendOnline({ type: "restart", levelIndex: state.levelIndex });
    }
    loadLevel(state.levelIndex, { phase: "playing" });
    startLevel();
    showToast("تمت إعادة المرحلة");
  }

  function nextLevel() {
    const nextIndex = state.levelIndex + 1;
    if (state.mode === "online") {
      sendOnline({ type: "nextLevel", levelIndex: nextIndex });
    }
    loadLevel(nextIndex, { phase: "playing" });
    startLevel();
  }

  function returnToMainMenu() {
    closeOnline();
    state.mode = "solo";
    state.localOwner = "player";
    loadLevel(state.levelIndex, { phase: "menu" });
    showMainMenu();
    hideLevelsPanel();
    hideOverlay();
    setGameChrome(false);
    setPauseIcon(false);
  }

  function togglePause() {
    if (state.phase === "paused") {
      state.phase = "playing";
      state.lastFrame = performance.now();
      hideOverlay();
      setPauseIcon(false);
      return;
    }

    if (state.phase !== "playing") {
      return;
    }

    state.phase = "paused";
    showOverlay("اللعبة متوقفة مؤقتاً.", "متابعة", { title: "توقف", action: "resume" });
    setPauseIcon(true);
  }

  function showOverlay(message, label, options = {}) {
    overlayLabel.textContent = options.label || (state.mode === "online" ? "online" : "match");
    overlayTitle.textContent = options.title || "Jelly Surge";
    overlayMessage.textContent = message;
    startBtn.textContent = label;
    startBtn.dataset.action = options.action || "";
    showGrid(overlay);
  }

  function hideOverlay() {
    hideElement(overlay);
  }

  function showMainMenu() {
    setGameChrome(false);
    showGrid(mainMenu);
    hideOverlay();
    setOnlineStatus("جاهز");
  }

  function hideMainMenu() {
    hideElement(mainMenu);
  }

  function showLevelsPanel() {
    setGameChrome(false);
    renderLevelButtons();
    showGrid(levelsPanel);
  }

  function hideLevelsPanel() {
    hideElement(levelsPanel);
  }

  function showGrid(element) {
    element.classList.remove("hidden");
    element.classList.add("grid");
  }

  function hideElement(element) {
    element.classList.add("hidden");
    element.classList.remove("grid");
  }

  function setGameChrome(visible) {
    gameTopbar.classList.toggle("hidden", !visible);
    gameBottombar.classList.toggle("hidden", !visible);
  }

  function setPauseIcon(isPaused) {
    pauseBtn.innerHTML = isPaused ? pauseIcons.play : pauseIcons.pause;
    pauseBtn.title = isPaused ? "متابعة" : "إيقاف";
    pauseBtn.setAttribute("aria-label", pauseBtn.title);
  }

  function setSoundUi() {
    soundBtn.style.opacity = state.muted ? "0.52" : "1";
    soundBtn.title = state.muted ? "تشغيل الصوت" : "إيقاف الصوت";
    soundBtn.setAttribute("aria-label", soundBtn.title);
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("is-visible");
    state.toastTimer = 1.7;
  }

  function getBase(id) {
    return state.bases.find((base) => base.id === id) || null;
  }

  function findBaseAt(point) {
    let best = null;
    let bestDistance = Infinity;

    for (const base of state.bases) {
      const dx = point.x - base.x;
      const dy = point.y - base.y;
      const distance = Math.hypot(dx, dy);
      const hitRadius = radiusFor(base) * 1.18;

      if (distance <= hitRadius && distance < bestDistance) {
        best = base;
        bestDistance = distance;
      }
    }

    return best;
  }

  function eventToWorld(event) {
    const rect = canvas.getBoundingClientRect();
    const cssX = event.clientX - rect.left;
    const cssY = event.clientY - rect.top;
    return {
      x: (cssX - view.offsetX) / view.scale,
      y: (cssY - view.offsetY) / view.scale
    };
  }

  function selectBase(base) {
    state.selectedId = base ? base.id : null;
    updateSelection();
  }

  function currentSendRatio() {
    return state.sendMode === "all" ? 1 : 0.5;
  }

  function oppositeOwner(owner) {
    return owner === "player" ? "enemy" : "player";
  }

  function toggleSendMode() {
    state.sendMode = state.sendMode === "all" ? "half" : "all";
    localStorage.setItem("jelly-surge-send-mode", state.sendMode);
    setSendModeUi();
    showToast(state.sendMode === "all" ? "الإرسال: كل الهلام" : "الإرسال: نصف الهلام");
  }

  function setSendModeUi() {
    sendModeText.textContent = state.sendMode === "all" ? "كل" : "نصف";
    sendModeBtn.title = state.sendMode === "all" ? "إرسال كل الهلام" : "إرسال نصف الهلام";
    sendModeBtn.setAttribute("aria-label", sendModeBtn.title);
  }

  function sendUnits(source, target, owner, ratio = 0.5, broadcast = true) {
    if (!source || !target || source.id === target.id || source.owner !== owner) {
      return false;
    }

    const amount = Math.floor(source.units * ratio);
    if (amount < 4) {
      if (owner === state.localOwner) {
        showToast("النواة تحتاج هلاماً أكثر");
      }
      return false;
    }

    source.units -= amount;
    const packetCount = Math.max(5, Math.min(34, Math.ceil(amount / 2.4)));
    const packetAmount = amount / packetCount;
    const streamDelay = ratio >= 0.99 ? 0.045 : 0.028;
    const angle = Math.atan2(target.y - source.y, target.x - source.x);
    const launchRadius = radiusFor(source) * 0.42;

    for (let i = 0; i < packetCount; i += 1) {
      const spread = (Math.random() - 0.5) * Math.PI * 0.75;
      const offset = Math.random() * launchRadius;
      state.blobs.push({
        id: `${Date.now()}-${Math.random()}`,
        owner,
        targetId: target.id,
        x: source.x + Math.cos(angle + spread) * offset,
        y: source.y + Math.sin(angle + spread) * offset,
        amount: packetAmount,
        speed: 225 + Math.random() * 72 + source.level * 9,
        wobble: Math.random() * Math.PI * 2,
        delay: i * streamDelay
      });
    }

    if (broadcast && state.mode === "online" && owner === state.localOwner) {
      sendOnline({
        type: "send",
        sourceId: source.id,
        targetId: target.id,
        ratio
      });
    }

    burst(source.x, source.y, colors[owner].core, 0.35);
    if (owner === state.localOwner) {
      blip(250, 0.045, "sine");
      vibrate(12);
    }
    return true;
  }

  function impact(blob, target) {
    if (!target) {
      return;
    }

    if (target.owner === blob.owner) {
      target.units = Math.min(target.cap, target.units + blob.amount);
      burst(target.x, target.y, colors[blob.owner].rim, 0.16);
      return;
    }

    target.units -= blob.amount;
    burst(target.x, target.y, colors[blob.owner].core, 0.2);

    if (target.units <= 0) {
      target.owner = blob.owner;
      target.units = Math.min(target.cap, Math.abs(target.units) + blob.amount * 0.4);
      target.captureFlash = 1;
      burst(target.x, target.y, colors[blob.owner].core, 1);

      if (blob.owner === state.localOwner) {
        state.captures += 1;
        blip(540, 0.08, "triangle");
        showToast("تم الاستيلاء على نواة");
        vibrate([18, 30, 18]);
      } else if (state.selectedId === target.id) {
        selectBase(null);
      }
    }
  }

  function upgradeSelected() {
    const base = getBase(state.selectedId);
    upgradeBase(base, state.localOwner, true);
  }

  function upgradeBase(base, owner, broadcast) {
    if (!base || base.owner !== owner || base.level >= MAX_LEVEL) {
      return;
    }

    const cost = upgradeCost(base);
    if (base.units < cost) {
      if (owner === state.localOwner) {
        showToast(`الترقية تحتاج ${cost} هلام`);
      }
      return;
    }

    base.units -= cost;
    base.level += 1;
    base.cap = capFor(base.level);
    base.captureFlash = 1;
    burst(base.x, base.y, "#ffd166", 1);
    if (broadcast && state.mode === "online" && owner === state.localOwner) {
      sendOnline({ type: "upgrade", baseId: base.id });
    }
    if (owner === state.localOwner) {
      blip(720, 0.08, "triangle");
      vibrate(20);
    }
    updateSelection();
  }

  function update(dt) {
    state.time += dt;

    if (state.toastTimer > 0) {
      state.toastTimer -= dt;
      if (state.toastTimer <= 0) {
        toast.classList.remove("is-visible");
      }
    }

    if (state.phase !== "playing") {
      return;
    }

    for (const base of state.bases) {
      base.pulse += dt;
      base.captureFlash = Math.max(0, base.captureFlash - dt * 1.7);

      if (base.owner !== "neutral") {
        const bonus = state.mode === "solo" && base.owner === "enemy" ? 1 + state.levelIndex * 0.035 : 1;
        base.units = Math.min(base.cap, base.units + rateFor(base.level) * bonus * dt);
      }
    }

    updateBlobs(dt);
    updateEffects(dt);
    updateAi(dt);
    maybeFinishLevel();
    updateHud();
  }

  function updateBlobs(dt) {
    const remaining = [];

    for (const blob of state.blobs) {
      if (blob.delay > 0) {
        blob.delay -= dt;
        remaining.push(blob);
        continue;
      }

      const target = getBase(blob.targetId);
      if (!target) {
        continue;
      }

      blob.wobble += dt * 8;
      const dx = target.x - blob.x;
      const dy = target.y - blob.y;
      const distance = Math.hypot(dx, dy);
      const hitRadius = radiusFor(target) * 0.68;

      if (distance <= hitRadius) {
        impact(blob, target);
        continue;
      }

      const step = Math.min(distance, blob.speed * dt);
      const nx = dx / distance;
      const ny = dy / distance;
      const sway = Math.sin(blob.wobble) * 24 * dt;
      blob.x += nx * step + -ny * sway;
      blob.y += ny * step + nx * sway;
      remaining.push(blob);
    }

    state.blobs = remaining;
  }

  function updateEffects(dt) {
    state.effects = state.effects
      .map((effect) => ({ ...effect, age: effect.age + dt }))
      .filter((effect) => effect.age < effect.life);
  }

  function updateAi(dt) {
    if (state.mode === "online") {
      return;
    }

    state.aiClock -= dt;
    if (state.aiClock > 0) {
      return;
    }

    const definition = levels[state.levelIndex];
    state.aiClock = definition.aiDelay + Math.random() * 0.65;

    const sources = state.bases
      .filter((base) => base.owner === "enemy" && base.units > 10)
      .sort((a, b) => b.units - a.units);

    if (sources.length === 0) {
      return;
    }

    const source = sources[0];
    const targets = state.bases.filter((base) => base.owner !== "enemy" && base.id !== source.id);
    if (targets.length === 0) {
      return;
    }

    targets.sort((a, b) => targetScore(source, a) - targetScore(source, b));
    sendUnits(source, targets[0], "enemy", 0.44);
  }

  function targetScore(source, target) {
    const distance = Math.hypot(source.x - target.x, source.y - target.y);
    const ownerWeight = target.owner === "player" ? -150 : 0;
    const weakness = target.units * 7;
    return distance + weakness + ownerWeight + Math.random() * 80;
  }

  function maybeFinishLevel() {
    const localOwner = state.localOwner;
    const opponentOwner = oppositeOwner(localOwner);
    const localBases = state.bases.filter((base) => base.owner === localOwner);
    const opponentBases = state.bases.filter((base) => base.owner === opponentOwner);
    const localBlobs = state.blobs.some((blob) => blob.owner === localOwner);
    const opponentBlobs = state.blobs.some((blob) => blob.owner === opponentOwner);

    if (opponentBases.length === 0 && !opponentBlobs) {
      state.phase = "won";
      setPauseIcon(false);
      unlockLevel(state.levelIndex + 1);
      const finalLevel = state.levelIndex === levels.length - 1;
      showOverlay(finalLevel ? "انتصرت في كل المراحل." : "مرحلة نظيفة. المرحلة التالية جاهزة.", finalLevel ? "إعادة من البداية" : "التالي", {
        title: "فوز",
        action: finalLevel ? "restart-all" : "next"
      });
      blip(820, 0.12, "triangle");
      reportMatch(true);
      return;
    }

    if (localBases.length === 0 && !localBlobs) {
      state.phase = "lost";
      setPauseIcon(false);
      showOverlay("سيطر الخصم على الخريطة.", "إعادة", { title: "خسارة", action: "retry" });
      blip(160, 0.16, "sawtooth");
      reportMatch(false);
    }
  }

  function updateHud() {
    const playerBases = state.bases.filter((base) => base.owner === state.localOwner);
    const playerUnits = playerBases.reduce((total, base) => total + base.units, 0);

    playerBaseCount.textContent = String(playerBases.length);
    playerUnitCount.textContent = String(Math.round(playerUnits));
    updateSelection();
  }

  function updateSelection() {
    const base = getBase(state.selectedId);

    if (!base) {
      selectionName.textContent = "اختر نواة لك";
      selectionUnits.textContent = "--";
      upgradeBtn.disabled = true;
      upgradeText.textContent = "ترقية";
      return;
    }

    const ownerLabel = base.owner === state.localOwner ? "نواة لك" : base.owner === "neutral" ? "نواة حيادية" : "نواة الخصم";
    selectionName.textContent = `${ownerLabel} - مستوى ${base.level}`;
    selectionUnits.textContent = `${Math.round(base.units)} / ${base.cap}`;

    const canUpgrade = base.owner === state.localOwner && base.level < MAX_LEVEL;
    const cost = canUpgrade ? upgradeCost(base) : 0;
    upgradeBtn.disabled = !canUpgrade || base.units < cost;
    upgradeText.textContent = base.level >= MAX_LEVEL ? "مكتمل" : `ترقية ${cost}`;
  }

  function burst(x, y, color, power) {
    state.effects.push({
      x,
      y,
      color,
      power,
      age: 0,
      life: 0.45 + power * 0.25
    });
  }

  function blip(frequency, duration, type) {
    if (state.muted) {
      return;
    }

    try {
      audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.frequency.value = frequency;
      oscillator.type = type;
      gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.035, audioContext.currentTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration + 0.02);
    } catch {
      state.muted = true;
      setSoundUi();
    }
  }

  function vibrate(pattern) {
    if (navigator.vibrate) {
      navigator.vibrate(pattern);
    }
  }

  function render() {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.width, view.height);
    ctx.fillStyle = "#111816";
    ctx.fillRect(0, 0, view.width, view.height);

    ctx.save();
    ctx.translate(view.offsetX, view.offsetY);
    ctx.scale(view.scale, view.scale);
    drawWorld();
    ctx.restore();
  }

  function drawWorld() {
    drawBackground();
    drawRoutes();
    drawDragLine();

    for (const blob of state.blobs) {
      drawBlob(blob);
    }

    for (const base of state.bases) {
      drawBase(base);
    }

    for (const effect of state.effects) {
      drawEffect(effect);
    }
  }

  function drawBackground() {
    const gradient = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    gradient.addColorStop(0, "#123126");
    gradient.addColorStop(0.45, "#1f2f24");
    gradient.addColorStop(1, "#151815");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = "#edf8f3";
    ctx.lineWidth = 1;
    for (let x = 80; x < WORLD_WIDTH; x += 120) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x - 90, WORLD_HEIGHT);
      ctx.stroke();
    }
    for (let y = 100; y < WORLD_HEIGHT; y += 150) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_WIDTH, y + 90);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.22;
    for (let i = 0; i < 28; i += 1) {
      const x = (i * 173 + 90) % WORLD_WIDTH;
      const y = (i * 251 + 145) % WORLD_HEIGHT;
      const r = 10 + (i % 5) * 8;
      ctx.beginPath();
      ctx.fillStyle = i % 3 === 0 ? "#ffd166" : i % 3 === 1 ? "#23d3b8" : "#ff6860";
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRoutes() {
    ctx.save();
    ctx.globalAlpha = 0.15;
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 18]);

    for (let i = 0; i < state.bases.length; i += 1) {
      for (let j = i + 1; j < state.bases.length; j += 1) {
        const a = state.bases[i];
        const b = state.bases[j];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance < 620) {
          ctx.strokeStyle = "#edf8f3";
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  function drawDragLine() {
    if (!state.drag) {
      return;
    }

    const source = getBase(state.drag.fromId);
    if (!source) {
      return;
    }

    const target = findBaseAt(state.drag);
    const color = colors.player;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "rgba(35, 211, 184, 0.18)";
    ctx.beginPath();
    ctx.moveTo(source.x, source.y);
    ctx.lineTo(state.drag.x, state.drag.y);
    ctx.stroke();

    ctx.lineWidth = 5;
    ctx.strokeStyle = color.rim;
    ctx.beginPath();
    ctx.moveTo(source.x, source.y);
    ctx.lineTo(state.drag.x, state.drag.y);
    ctx.stroke();

    if (target && target.id !== source.id) {
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = colors[target.owner].rim;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(target.x, target.y, radiusFor(target) + 13, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBlob(blob) {
    if (blob.delay > 0) {
      return;
    }

    const palette = colors[blob.owner];
    const size = 9 + Math.min(9, blob.amount * 0.7);
    const wobbleX = Math.cos(blob.wobble) * 2.6;
    const wobbleY = Math.sin(blob.wobble * 1.2) * 2.2;

    ctx.save();
    ctx.shadowBlur = 14;
    ctx.shadowColor = palette.glow;
    ctx.fillStyle = palette.core;
    ctx.beginPath();
    ctx.ellipse(blob.x + wobbleX, blob.y + wobbleY, size * 1.08, size * 0.9, blob.wobble * 0.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.72;
    ctx.fillStyle = palette.rim;
    ctx.beginPath();
    ctx.arc(blob.x - size * 0.24, blob.y - size * 0.28, size * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBase(base) {
    const palette = colors[base.owner];
    const radius = radiusFor(base);
    const selected = state.selectedId === base.id;
    const wobbleSeed = state.time * 2.2 + base.pulse;

    ctx.save();
    ctx.translate(base.x, base.y);

    ctx.shadowBlur = selected ? 34 : 24;
    ctx.shadowColor = palette.glow;
    ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
    ctx.beginPath();
    ctx.ellipse(0, radius * 0.72, radius * 0.95, radius * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();

    const bodyGradient = ctx.createRadialGradient(-radius * 0.28, -radius * 0.32, radius * 0.08, 0, 0, radius * 1.15);
    bodyGradient.addColorStop(0, palette.rim);
    bodyGradient.addColorStop(0.4, palette.core);
    bodyGradient.addColorStop(1, palette.dark);

    ctx.fillStyle = bodyGradient;
    ctx.strokeStyle = palette.rim;
    ctx.lineWidth = selected ? 7 : 4;
    ctx.beginPath();
    for (let i = 0; i <= 30; i += 1) {
      const angle = (i / 30) * Math.PI * 2;
      const wobble = 1 + Math.sin(angle * 3 + wobbleSeed) * 0.045 + Math.cos(angle * 5 - wobbleSeed * 0.8) * 0.025;
      const pointRadius = radius * wobble;
      const x = Math.cos(angle) * pointRadius;
      const y = Math.sin(angle) * pointRadius;
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (base.captureFlash > 0) {
      ctx.globalAlpha = base.captureFlash * 0.55;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 8 + (1 - base.captureFlash) * 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.rotate(-Math.PI / 2);
    ctx.strokeStyle = "rgba(6, 15, 13, 0.52)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 13, 0, Math.PI * 2);
    ctx.stroke();

    const ratio = Math.max(0.02, Math.min(1, base.units / base.cap));
    ctx.strokeStyle = palette.rim;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 13, 0, Math.PI * 2 * ratio);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = base.owner === "neutral" ? "#171b16" : "#061511";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 ${Math.max(28, radius * 0.56)}px "Segoe UI", Arial, sans-serif`;
    ctx.fillText(String(Math.round(base.units)), 0, -2);

    drawLevelPips(base.level, radius);
    ctx.restore();
  }

  function drawLevelPips(level, radius) {
    const gap = 13;
    const start = -((level - 1) * gap) / 2;
    ctx.fillStyle = "#ffd166";
    for (let i = 0; i < level; i += 1) {
      ctx.beginPath();
      ctx.arc(start + i * gap, radius * 0.56, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawEffect(effect) {
    const progress = effect.age / effect.life;
    const alpha = 1 - progress;
    const radius = 28 + progress * 96 * effect.power;

    ctx.save();
    ctx.globalAlpha = alpha * 0.78;
    ctx.strokeStyle = effect.color;
    ctx.lineWidth = 8 * (1 - progress) + 1;
    ctx.beginPath();
    ctx.arc(effect.x, effect.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    view.width = Math.max(1, rect.width);
    view.height = Math.max(1, rect.height);
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.scale = Math.min(view.width / WORLD_WIDTH, view.height / WORLD_HEIGHT);
    view.offsetX = (view.width - WORLD_WIDTH * view.scale) / 2;
    view.offsetY = (view.height - WORLD_HEIGHT * view.scale) / 2;

    canvas.width = Math.floor(view.width * view.dpr);
    canvas.height = Math.floor(view.height * view.dpr);
    canvas.style.width = `${view.width}px`;
    canvas.style.height = `${view.height}px`;
  }

  function onPointerDown(event) {
    event.preventDefault();
    if (state.phase !== "playing") {
      return;
    }

    const point = eventToWorld(event);
    const base = findBaseAt(point);

    if (!base) {
      selectBase(null);
      return;
    }

    selectBase(base);

    if (base.owner !== state.localOwner) {
      return;
    }

    state.drag = {
      fromId: base.id,
      x: point.x,
      y: point.y,
      pointerId: event.pointerId
    };

    if (canvas.setPointerCapture) {
      canvas.setPointerCapture(event.pointerId);
    }
  }

  function onPointerMove(event) {
    if (!state.drag || state.drag.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    const point = eventToWorld(event);
    state.drag.x = point.x;
    state.drag.y = point.y;
  }

  function onPointerUp(event) {
    if (!state.drag || state.drag.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    const point = eventToWorld(event);
    const target = findBaseAt(point);
    const source = getBase(state.drag.fromId);
    state.drag = null;

    if (source && target && target.id !== source.id) {
      sendUnits(source, target, state.localOwner, currentSendRatio());
    }

    updateHud();
  }

  function renderLevelButtons() {
    levelList.innerHTML = "";
    const unlocked = maxUnlockedLevel();
    levels.forEach((level, index) => {
      const locked = index > unlocked;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "menu-button button-press";
      button.disabled = locked;
      button.style.opacity = locked ? "0.45" : "1";
      button.textContent = locked ? `🔒 ${index + 1}. ${level.name}` : `${index + 1}. ${level.name}`;
      if (!locked) {
        button.addEventListener("click", () => startSolo(index));
      }
      levelList.appendChild(button);
    });
  }

  function defaultOnlineUrl() {
    const saved = localStorage.getItem("jelly-surge-online-url");
    if (saved) {
      return saved;
    }

    if (location.protocol === "http:" || location.protocol === "https:") {
      const protocol = location.protocol === "https:" ? "wss:" : "ws:";
      return `${protocol}//${location.host}/online`;
    }

    return "ws://127.0.0.1:4173/online";
  }

  function setOnlineStatus(message) {
    onlineStatus.textContent = message;
  }

  function withToken(rawUrl, token) {
    try {
      const url = new URL(rawUrl);
      url.searchParams.set("token", token);
      return url.toString();
    } catch {
      return rawUrl;
    }
  }

  function connectOnline() {
    if (!("WebSocket" in window)) {
      setOnlineStatus("المتصفح لا يدعم الأونلاين");
      return;
    }

    const url = serverUrlInput.value.trim() || defaultOnlineUrl();
    localStorage.setItem("jelly-surge-online-url", url);
    closeOnline();

    state.mode = "online";
    state.phase = "waiting";
    state.localOwner = "player";
    hideMainMenu();
    hideLevelsPanel();
    closePanel();
    showOverlay("بانتظار لاعب حقيقي يدخل نفس السيرفر.", "إلغاء", {
      label: "online",
      title: "أونلاين",
      action: "cancel-online"
    });
    setOnlineStatus("جاري الاتصال...");

    const socket = new WebSocket(withToken(url, state.token));
    state.online.socket = socket;
    state.online.intentionalClose = false;

    socket.addEventListener("open", () => {
      if (state.online.socket !== socket) {
        return;
      }
      setOnlineStatus("متصل - بانتظار لاعب");
      socket.send(JSON.stringify({ type: "hello", token: state.token, name: state.profile ? state.profile.name : "" }));
      socket.send(JSON.stringify({ type: "queue", levelIndex: state.levelIndex }));
    });

    socket.addEventListener("message", (event) => {
      if (state.online.socket !== socket) {
        return;
      }
      try {
        handleOnlineMessage(JSON.parse(event.data));
      } catch {
        setOnlineStatus("رسالة أونلاين غير مفهومة");
      }
    });

    socket.addEventListener("error", () => {
      if (state.online.socket !== socket) {
        return;
      }
      setOnlineStatus("تعذر الاتصال بالسيرفر");
    });

    socket.addEventListener("close", () => {
      if (state.online.socket !== socket) {
        return;
      }
      if (!state.online.intentionalClose && state.mode === "online") {
        setOnlineStatus("انقطع الاتصال");
        state.phase = "menu";
        showOverlay("انقطع الاتصال بالأونلاين.", "الرئيسية", {
          label: "online",
          title: "أونلاين",
          action: "menu"
        });
      }
    });
  }

  function startOnlineMatch(message) {
    state.mode = "online";
    state.localOwner = message.side === "enemy" ? "enemy" : "player";
    state.online.room = message.room || null;
    state.online.side = state.localOwner;
    loadLevel(Number(message.levelIndex || 0), { phase: "playing" });
    startLevel();
    setOnlineStatus(state.localOwner === "player" ? "أنت الأزرق" : "أنت الأحمر");
    showToast(state.localOwner === "player" ? "أنت الأزرق" : "أنت الأحمر");
  }

  function handleOnlineMessage(message) {
    if (message.type === "connected") {
      if (message.profile) {
        applyProfile(message.profile);
      } else {
        playerGoldCount.textContent = String(message.gold || 0);
      }
      return;
    }

    if (message.type === "profile") {
      applyProfile(message.profile);
      return;
    }

    if (message.type === "reward") {
      if (message.profile) applyProfile(message.profile);
      showRewards(message.reward);
      return;
    }

    if (message.type === "waiting") {
      setOnlineStatus("بانتظار لاعب");
      return;
    }

    if (message.type === "match") {
      startOnlineMatch(message);
      return;
    }

    if (message.type === "send") {
      const owner = oppositeOwner(state.localOwner);
      sendUnits(getBase(message.sourceId), getBase(message.targetId), owner, Number(message.ratio || 0.5), false);
      return;
    }

    if (message.type === "upgrade") {
      upgradeBase(getBase(message.baseId), oppositeOwner(state.localOwner), false);
      return;
    }

    if (message.type === "restart") {
      loadLevel(Number(message.levelIndex || state.levelIndex), { phase: "playing" });
      startLevel();
      showToast("أعاد اللاعب الآخر المرحلة");
      return;
    }

    if (message.type === "nextLevel") {
      loadLevel(Number(message.levelIndex || state.levelIndex + 1), { phase: "playing" });
      startLevel();
      showToast("انتقلت المباراة للمرحلة التالية");
      return;
    }

    if (message.type === "opponentLeft") {
      state.phase = "menu";
      setOnlineStatus("غادر اللاعب الآخر");
      showOverlay("غادر اللاعب الآخر المباراة.", "الرئيسية", {
        label: "online",
        title: "أونلاين",
        action: "menu"
      });
    }
  }

  function sendOnline(message) {
    const socket = state.online.socket;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }

  function closeOnline() {
    const socket = state.online.socket;
    if (socket) {
      state.online.intentionalClose = true;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close();
      }
    }

    state.online.socket = null;
    state.online.room = null;
    state.online.side = null;
  }

  function handleStartButton() {
    const action = startBtn.dataset.action;
    startBtn.dataset.action = "";

    if (action === "menu") {
      returnToMainMenu();
      return;
    }

    if (action === "cancel-online") {
      returnToMainMenu();
      return;
    }

    if (action === "resume") {
      togglePause();
      return;
    }

    if (action === "next") {
      nextLevel();
      return;
    }

    if (action === "restart-all") {
      loadLevel(0, { phase: "playing" });
      startLevel();
      return;
    }

    if (action === "retry") {
      loadLevel(state.levelIndex, { phase: "playing" });
      startLevel();
      return;
    }

    if (state.phase === "paused") {
      togglePause();
      return;
    }

    if (state.phase === "menu") {
      startSolo(state.levelIndex);
    }
  }

  function gameLoop(now) {
    const dt = Math.min(0.05, (now - state.lastFrame) / 1000 || 0);
    state.lastFrame = now;
    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("sw.js").catch(() => {});
      });
    }
  }

  window.addEventListener("resize", resize);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  soloBtn.addEventListener("click", () => startSolo(state.levelIndex));
  onlineBtn.addEventListener("click", connectOnline);
  levelsBtn.addEventListener("click", showLevelsPanel);
  levelsBackBtn.addEventListener("click", hideLevelsPanel);
  homeBtn.addEventListener("click", returnToMainMenu);
  startBtn.addEventListener("click", handleStartButton);
  pauseBtn.addEventListener("click", togglePause);
  restartBtn.addEventListener("click", restartLevel);
  sendModeBtn.addEventListener("click", toggleSendMode);
  upgradeBtn.addEventListener("click", upgradeSelected);
  profileBtn.addEventListener("click", openProfilePanel);
  shopBtn.addEventListener("click", openShopPanel);
  adsBtn.addEventListener("click", openAdsPanel);
  leaderboardBtn.addEventListener("click", openLeaderboardPanel);
  rankChip.addEventListener("click", openProfilePanel);
  panelCloseBtn.addEventListener("click", closePanel);
  soundBtn.addEventListener("click", () => {
    state.muted = !state.muted;
    localStorage.setItem("jelly-surge-muted", state.muted ? "1" : "0");
    setSoundUi();
    if (!state.muted) {
      blip(420, 0.05, "sine");
    }
  });

  registerServiceWorker();
  serverUrlInput.value = defaultOnlineUrl();
  setSoundUi();
  setSendModeUi();
  resize();
  loadLevel(0, { phase: "menu" });
  showMainMenu();
  loadProfile();
  loadAds();
  setInterval(() => {
    if (state.phase === "menu" && !state.panel) {
      loadAds();
    }
  }, 45000);
  requestAnimationFrame(gameLoop);

  window.JellySurge = {
    state,
    world: {
      width: WORLD_WIDTH,
      height: WORLD_HEIGHT
    },
    levels,
    loadLevel,
    sendUnits,
    upgradeSelected,
    connectOnline,
    startSolo,
    update,
    render,
    loadProfile,
    loadAds,
    openProfilePanel,
    openShopPanel,
    openAdsPanel,
    openLeaderboardPanel,
    closePanel
  };
})();
