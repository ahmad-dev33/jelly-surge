/**
 * Deterministic, headless Jelly Surge simulation.
 *
 * The authoritative game server runs this module as the single source of truth.
 * The browser may run the same code for prediction, but it never decides the
 * result. Determinism rules:
 *
 *   - fixed timestep (`TICK_DT`), never wall-clock delta
 *   - all randomness comes from a seeded PRNG stored in the state
 *   - no DOM, audio, canvas or `Math.random`
 *
 * Integers are used where the original client used integers (send amount,
 * upgrade cost). Units themselves are fractional because bases regenerate.
 */

import {
  LAYOUT_HEIGHT,
  MAX_LEVEL,
  WORLD_HEIGHT,
  levelAt,
  normalizeLevelIndex,
  type LevelDefinition,
  type Owner
} from "./levels.js";

export const TICK_RATE = 20;
export const TICK_DT = 1 / TICK_RATE;
export const MAX_MATCH_TICKS = TICK_RATE * 60 * 20; // 20 minutes hard stop

export interface SimBase {
  id: string;
  x: number;
  y: number;
  owner: Owner;
  units: number;
  level: number;
  cap: number;
}

export interface SimBlob {
  id: string;
  owner: Owner;
  targetId: string;
  x: number;
  y: number;
  amount: number;
  speed: number;
  wobble: number;
  delay: number;
}

export interface SimState {
  version: 1;
  tick: number;
  levelIndex: number;
  mode: "solo" | "online";
  phase: "playing" | "won" | "lost";
  winner: Owner | null;
  bases: SimBase[];
  blobs: SimBlob[];
  captures: { player: number; enemy: number };
  rng: number;
  aiClock: number;
  nextBlobId: number;
}

export type SimIntent =
  | { type: "send"; sourceId: string; targetId: string; ratio: number }
  | { type: "upgrade"; baseId: string };

export interface IntentResult {
  ok: boolean;
  error?: "wrong_owner" | "unknown_base" | "same_base" | "too_few_units" | "invalid_ratio" | "max_level" | "not_enough_units" | "not_playing";
}

export function capFor(level: number): number {
  return 34 + level * 22;
}

export function rateFor(level: number): number {
  return 1.2 + level * 0.72;
}

export function radiusFor(base: SimBase): number {
  return 48 + base.level * 9;
}

export function upgradeCost(base: SimBase): number {
  return 18 + base.level * 17;
}

function createBase(definition: LevelDefinition["bases"][number], index: number): SimBase {
  return {
    id: `b${index}`,
    x: definition.x,
    y: definition.y * (WORLD_HEIGHT / LAYOUT_HEIGHT),
    owner: definition.owner,
    units: definition.units,
    level: definition.level,
    cap: capFor(definition.level)
  };
}

function seedRng(seed: number): number {
  return (Math.trunc(seed) >>> 0) || 0x9e3779b9;
}

/** Mulberry32 step. Mutates `state.rng` so the whole state stays serializable. */
function random(state: SimState): number {
  let t = (state.rng + 0x6d2b79f5) >>> 0;
  state.rng = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
}

export interface CreateMatchOptions {
  levelIndex?: number;
  mode?: "solo" | "online";
  seed: number;
}

export function createMatch(options: CreateMatchOptions): SimState {
  const levelIndex = normalizeLevelIndex(options.levelIndex ?? 0);
  const definition = levelAt(levelIndex);
  const mode = options.mode ?? "solo";

  return {
    version: 1,
    tick: 0,
    levelIndex,
    mode,
    phase: "playing",
    winner: null,
    bases: definition.bases.map(createBase),
    blobs: [],
    captures: { player: 0, enemy: 0 },
    rng: seedRng(options.seed),
    aiClock: definition.aiDelay,
    nextBlobId: 1
  };
}

export function getBase(state: SimState, id: string): SimBase | undefined {
  return state.bases.find((base) => base.id === id);
}

export function oppositeOwner(owner: Owner): Owner {
  return owner === "player" ? "enemy" : "player";
}

/** Validate and apply one player intent. Never trusts the caller's numbers. */
export function applyIntent(state: SimState, owner: Owner, intent: SimIntent): IntentResult {
  if (state.phase !== "playing") return { ok: false, error: "not_playing" };

  if (intent.type === "send") {
    const source = getBase(state, intent.sourceId);
    const target = getBase(state, intent.targetId);

    if (!source || !target) return { ok: false, error: "unknown_base" };
    if (source.id === target.id) return { ok: false, error: "same_base" };
    if (source.owner !== owner) return { ok: false, error: "wrong_owner" };
    if (!Number.isFinite(intent.ratio) || intent.ratio <= 0 || intent.ratio > 1) {
      return { ok: false, error: "invalid_ratio" };
    }

    const amount = Math.floor(source.units * intent.ratio);
    if (amount < 4) return { ok: false, error: "too_few_units" };

    sendUnits(state, source, target, owner, amount, intent.ratio);
    return { ok: true };
  }

  const base = getBase(state, intent.baseId);
  if (!base) return { ok: false, error: "unknown_base" };
  if (base.owner !== owner) return { ok: false, error: "wrong_owner" };
  if (base.level >= MAX_LEVEL) return { ok: false, error: "max_level" };

  const cost = upgradeCost(base);
  if (base.units < cost) return { ok: false, error: "not_enough_units" };

  base.units -= cost;
  base.level += 1;
  base.cap = capFor(base.level);
  return { ok: true };
}

function sendUnits(
  state: SimState,
  source: SimBase,
  target: SimBase,
  owner: Owner,
  amount: number,
  ratio: number
): void {
  source.units -= amount;

  const packetCount = Math.max(5, Math.min(34, Math.ceil(amount / 2.4)));
  const packetAmount = amount / packetCount;
  const streamDelay = ratio >= 0.99 ? 0.045 : 0.028;
  const angle = Math.atan2(target.y - source.y, target.x - source.x);
  const launchRadius = radiusFor(source) * 0.42;

  for (let index = 0; index < packetCount; index += 1) {
    const spread = (random(state) - 0.5) * Math.PI * 0.75;
    const offset = random(state) * launchRadius;
    state.blobs.push({
      id: `p${state.nextBlobId++}`,
      owner,
      targetId: target.id,
      x: source.x + Math.cos(angle + spread) * offset,
      y: source.y + Math.sin(angle + spread) * offset,
      amount: packetAmount,
      speed: 225 + random(state) * 72 + source.level * 9,
      wobble: random(state) * Math.PI * 2,
      delay: index * streamDelay
    });
  }
}

function impact(state: SimState, blob: SimBlob, target: SimBase): void {
  if (target.owner === blob.owner) {
    target.units = Math.min(target.cap, target.units + blob.amount);
    return;
  }

  target.units -= blob.amount;
  if (target.units <= 0) {
    target.owner = blob.owner;
    target.units = Math.min(target.cap, Math.abs(target.units) + blob.amount * 0.4);
    if (blob.owner !== "neutral") state.captures[blob.owner] += 1;
  }
}

function updateBlobs(state: SimState, dt: number): void {
  const remaining: SimBlob[] = [];

  for (const blob of state.blobs) {
    if (blob.delay > 0) {
      blob.delay -= dt;
      remaining.push(blob);
      continue;
    }

    const target = getBase(state, blob.targetId);
    if (!target) continue;

    blob.wobble += dt * 8;
    const dx = target.x - blob.x;
    const dy = target.y - blob.y;
    const distance = Math.hypot(dx, dy);
    const hitRadius = radiusFor(target) * 0.68;

    if (distance <= hitRadius) {
      impact(state, blob, target);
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

function targetScore(state: SimState, source: SimBase, target: SimBase): number {
  const distance = Math.hypot(source.x - target.x, source.y - target.y);
  const ownerWeight = target.owner === "player" ? -150 : 0;
  const weakness = target.units * 7;
  return distance + weakness + ownerWeight + random(state) * 80;
}

function updateAi(state: SimState, dt: number): void {
  if (state.mode === "online") return;

  state.aiClock -= dt;
  if (state.aiClock > 0) return;

  const definition = levelAt(state.levelIndex);
  state.aiClock = definition.aiDelay + random(state) * 0.65;

  const sources = state.bases
    .filter((base) => base.owner === "enemy" && base.units > 10)
    .sort((a, b) => b.units - a.units);

  const source = sources[0];
  if (!source) return;

  const targets = state.bases.filter((base) => base.owner !== "enemy" && base.id !== source.id);
  if (targets.length === 0) return;

  targets.sort((a, b) => targetScore(state, source, a) - targetScore(state, source, b));
  const target = targets[0]!;

  const amount = Math.floor(source.units * 0.44);
  if (amount < 4) return;
  sendUnits(state, source, target, "enemy", amount, 0.44);
}

function checkOutcome(state: SimState): void {
  const hasSide = (owner: Owner): boolean =>
    state.bases.some((base) => base.owner === owner) ||
    state.blobs.some((blob) => blob.owner === owner);

  const playerAlive = hasSide("player");
  const enemyAlive = hasSide("enemy");

  if (!enemyAlive) {
    state.phase = "won";
    state.winner = "player";
  } else if (!playerAlive) {
    state.phase = "lost";
    state.winner = "enemy";
  }
}

/** Advance exactly one fixed tick. */
export function step(state: SimState, dt = TICK_DT): void {
  if (state.phase !== "playing") return;

  state.tick += 1;

  for (const base of state.bases) {
    if (base.owner === "neutral") continue;

    // In solo the AI gets a small handicap so later levels stay challenging.
    const bonus =
      state.mode === "solo" && base.owner === "enemy" ? 1 + state.levelIndex * 0.035 : 1;
    base.units = Math.min(base.cap, base.units + rateFor(base.level) * bonus * dt);
  }

  updateBlobs(state, dt);
  updateAi(state, dt);
  checkOutcome(state);
}

/** Live view for one client. Hidden information (RNG, AI clock) is removed. */
export interface Snapshot {
  tick: number;
  phase: SimState["phase"];
  winner: Owner | null;
  levelIndex: number;
  captures: { player: number; enemy: number };
  bases: Array<Pick<SimBase, "id" | "x" | "y" | "owner" | "units" | "level" | "cap">>;
  blobs: Array<Pick<SimBlob, "id" | "owner" | "targetId" | "x" | "y" | "amount">>;
}

export function snapshot(state: SimState): Snapshot {
  return {
    tick: state.tick,
    phase: state.phase,
    winner: state.winner,
    levelIndex: state.levelIndex,
    captures: { ...state.captures },
    bases: state.bases.map((base) => ({
      id: base.id,
      x: base.x,
      y: base.y,
      owner: base.owner,
      units: Math.round(base.units * 100) / 100,
      level: base.level,
      cap: base.cap
    })),
    blobs: state.blobs.map((blob) => ({
      id: blob.id,
      owner: blob.owner,
      targetId: blob.targetId,
      x: Math.round(blob.x * 100) / 100,
      y: Math.round(blob.y * 100) / 100,
      amount: Math.round(blob.amount * 100) / 100
    }))
  };
}

/**
 * Stable checksum used to compare replays. Values are rounded so two runs that
 * differ only by sub-milli-unit float noise still agree.
 */
export function checksum(state: SimState): string {
  const parts: string[] = [
    String(state.tick),
    state.phase,
    state.winner ?? "-",
    String(state.levelIndex),
    `${state.captures.player}/${state.captures.enemy}`
  ];

  for (const base of state.bases) {
    parts.push(
      `${base.id}:${base.owner}:${Math.round(base.units * 1000)}:${base.level}:${Math.round(base.x)}:${Math.round(base.y)}`
    );
  }

  for (const blob of state.blobs) {
    parts.push(
      `${blob.id}:${blob.owner}:${blob.targetId}:${Math.round(blob.x * 100)}:${Math.round(blob.y * 100)}:${Math.round(blob.amount * 100)}`
    );
  }

  let hash = 0x811c9dc5;
  const input = parts.join("|");
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
