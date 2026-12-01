import { config } from "../config.js";
import { db, transaction } from "../db.js";
import { HttpError } from "../lib/http.js";
import { creditUser } from "./ledger.js";

/**
 * Play-to-earn rewards are paid from a pre-funded pool. Two hard caps protect
 * the economy:
 *   1. per-player daily cap (anti-bot / anti-farm)
 *   2. global daily cap (anti-inflation / incident brake)
 *
 * The epoch multiplier halves rewards over time so early players are rewarded
 * for risk while late emissions trend to zero.
 */

const REWARD_KINDS = ["match_reward", "mission_reward", "season_reward", "airdrop"];

function startOfUtcDay(at: Date): number {
  return Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate());
}

export function dayKey(at = new Date()): string {
  return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, "0")}-${String(
    at.getUTCDate()
  ).padStart(2, "0")}`;
}

const rewardsPlaceholders = REWARD_KINDS.map(() => "?").join(", ");

function emittedToday(userId: string | null, at: Date): number {
  const since = startOfUtcDay(at);
  const sql = `
    SELECT COALESCE(SUM(e.delta), 0) AS total
    FROM ledger_entries e
    JOIN accounts a ON a.id = e.account_id
    JOIN ledger_transactions t ON t.id = e.transaction_id
    WHERE a.currency = 'jelly'
      AND e.delta > 0
      AND a.user_id IS NOT NULL
      AND e.created_at >= ?
      AND t.kind IN (${rewardsPlaceholders})
      ${userId ? "AND a.user_id = ?" : ""}
  `;

  const params: Array<string | number> = [since, ...REWARD_KINDS];
  if (userId) params.push(userId);

  const row = db.prepare(sql).get(...params) as { total: number };
  return row.total;
}

/** Sum of play rewards paid to one player during the current UTC day. */
export function playerEmittedToday(userId: string, at = new Date()): number {
  return emittedToday(userId, at);
}

/** Sum of all play rewards paid during the current UTC day. */
export function globalEmittedToday(at = new Date()): number {
  return emittedToday(null, at);
}

/** Basis points applied by the current halving epoch (10000 = 100%). */
export function emissionMultiplierBps(at = new Date()): number {
  const start = Date.parse(config.emission.epochStart);
  if (!Number.isFinite(start)) return 10_000;

  const days = Math.max(0, (at.getTime() - start) / 86_400_000);
  const epoch = Math.floor(days / config.emission.halvingDays);
  const bps = Math.floor(10_000 / 2 ** epoch);
  return Math.max(config.emission.minMultiplierBps, bps);
}

export interface EmissionQuote {
  baseUnits: number;
  targetUnits: number;
  grantedUnits: number;
  multiplierBps: number;
  playerRemainingUnits: number;
  globalRemainingUnits: number;
  capped: boolean;
}

export function quoteEmission(userId: string, baseUnits: number, at = new Date()): EmissionQuote {
  const multiplierBps = emissionMultiplierBps(at);
  const targetUnits = Math.floor((Math.max(0, baseUnits) * multiplierBps) / 10_000);

  const playerUsed = emittedToday(userId, at);
  const globalUsed = emittedToday(null, at);

  const playerRemainingUnits = Math.max(0, config.emission.dailyPlayerCapUnits - playerUsed);
  const globalRemainingUnits = Math.max(0, config.emission.dailyGlobalCapUnits - globalUsed);

  const grantedUnits = Math.max(
    0,
    Math.min(targetUnits, playerRemainingUnits, globalRemainingUnits)
  );

  return {
    baseUnits,
    targetUnits,
    grantedUnits,
    multiplierBps,
    playerRemainingUnits,
    globalRemainingUnits,
    capped: grantedUnits < targetUnits
  };
}

export interface EmissionGrant extends EmissionQuote {
  transactionId: string | null;
}

/**
 * Grant a play reward with caps applied. Returns the actual granted amount.
 * Callers that must pay a full amount (e.g. mission claims) should use
 * `quoteEmission` first and throw when `capped` is true.
 */
export function grantEmission(params: {
  userId: string;
  baseUnits: number;
  kind: "match_reward" | "mission_reward" | "season_reward" | "airdrop";
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
  at?: Date;
}): EmissionGrant {
  const at = params.at ?? new Date();
  const quote = quoteEmission(params.userId, params.baseUnits, at);

  if (quote.grantedUnits <= 0) {
    return { ...quote, transactionId: null };
  }

  const transactionId = transaction(() =>
    creditUser(
      params.userId,
      "jelly",
      quote.grantedUnits,
      params.kind,
      params.idempotencyKey,
      {
        ...params.metadata,
        baseUnits: params.baseUnits,
        grantedUnits: quote.grantedUnits,
        multiplierBps: quote.multiplierBps,
        day: dayKey(at)
      }
    )
  );

  return { ...quote, transactionId };
}

/** Mission claims must pay in full or fail loudly. */
export function requireEmission(userId: string, baseUnits: number, at = new Date()): EmissionQuote {
  const quote = quoteEmission(userId, baseUnits, at);
  if (quote.capped || quote.grantedUnits < quote.targetUnits) {
    throw new HttpError(
      429,
      "emission_cap_reached",
      "Daily reward cap reached. Try again tomorrow (UTC).",
      {
        requestedUnits: quote.targetUnits,
        availableUnits: quote.grantedUnits,
        resetsAt: new Date(startOfUtcDay(at) + 86_400_000).toISOString()
      }
    );
  }
  return quote;
}
