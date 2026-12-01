import { HttpError } from "../lib/http.js";
import { db, now, transaction } from "../db.js";
import { grantEmission, requireEmission, emissionMultiplierBps } from "./emission.js";
import { formatJelly, jelly } from "./money.js";

export type MissionMetric = "matches_played" | "wins" | "captures";
export type MissionPeriod = "daily" | "weekly";

export interface MissionDef {
  id: string;
  title: string;
  description: string;
  metric: MissionMetric;
  target: number;
  period: MissionPeriod;
  rewardUnits: number;
}

/**
 * Missions are code-defined so a deploy is required before rewards change.
 * That is deliberate: reward values must go through review and tests.
 */
export const MISSIONS: MissionDef[] = [
  {
    id: "daily_play_3",
    title: "فتح الشهية",
    description: "العب 3 مباريات اليوم",
    metric: "matches_played",
    target: 3,
    period: "daily",
    rewardUnits: jelly(0.5)
  },
  {
    id: "daily_win_2",
    title: "قبضة قوية",
    description: "افز بمباراتين اليوم",
    metric: "wins",
    target: 2,
    period: "daily",
    rewardUnits: jelly(1)
  },
  {
    id: "daily_capture_25",
    title: "مد الطحلب",
    description: "استول على 25 نواة اليوم",
    metric: "captures",
    target: 25,
    period: "daily",
    rewardUnits: jelly(0.75)
  },
  {
    id: "weekly_play_15",
    title: "أسبوع نشيط",
    description: "العب 15 مباراة هذا الأسبوع",
    metric: "matches_played",
    target: 15,
    period: "weekly",
    rewardUnits: jelly(2.5)
  },
  {
    id: "weekly_win_8",
    title: "سيد البحيرة",
    description: "افز بـ 8 مباريات هذا الأسبوع",
    metric: "wins",
    target: 8,
    period: "weekly",
    rewardUnits: jelly(4)
  },
  {
    id: "weekly_capture_120",
    title: "اكتساح",
    description: "استول على 120 نواة هذا الأسبوع",
    metric: "captures",
    target: 120,
    period: "weekly",
    rewardUnits: jelly(3)
  }
];

const byId = new Map(MISSIONS.map((mission) => [mission.id, mission]));

function isoWeek(date: Date): string {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function periodKey(period: MissionPeriod, at = new Date()): string {
  if (period === "daily") {
    return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, "0")}-${String(
      at.getUTCDate()
    ).padStart(2, "0")}`;
  }
  return isoWeek(at);
}

interface MissionRow {
  progress: number;
  claimed_at: number | null;
}

export interface MissionView extends MissionDef {
  periodKey: string;
  progress: number;
  claimed: boolean;
  claimable: boolean;
  baseRewardUnits: number;
  reward: string;
  symbol: string;
}

export function listMissions(userId: string, at = new Date()): MissionView[] {
  return MISSIONS.map((mission) => {
    const key = periodKey(mission.period, at);
    const row = db
      .prepare(
        "SELECT progress, claimed_at FROM user_missions WHERE user_id = ? AND mission_id = ? AND period_key = ?"
      )
      .get(userId, mission.id, key) as MissionRow | undefined;

    const progress = row?.progress ?? 0;
    const claimed = row?.claimed_at != null;
    const effectiveUnits = Math.floor(
      (mission.rewardUnits * emissionMultiplierBps(at)) / 10_000
    );

    return {
      ...mission,
      // Expose the amount the player would actually receive today, not the
      // pre-halving base. baseUnits stays available for transparency.
      rewardUnits: effectiveUnits,
      baseRewardUnits: mission.rewardUnits,
      periodKey: key,
      progress,
      claimed,
      claimable: !claimed && progress >= mission.target,
      reward: formatJelly(effectiveUnits),
      symbol: "JELLY"
    };
  });
}

export interface MatchOutcome {
  won: boolean;
  captures: number;
}

/** Record progress for one player. Called only by the match ingestion route. */
export function applyMatchOutcome(userId: string, outcome: MatchOutcome, at = new Date()): void {
  const deltas: Record<MissionMetric, number> = {
    matches_played: 1,
    wins: outcome.won ? 1 : 0,
    captures: Math.max(0, outcome.captures)
  };

  transaction(() => {
    for (const mission of MISSIONS) {
      const delta = deltas[mission.metric];
      if (delta <= 0) continue;

      const key = periodKey(mission.period, at);
      db.prepare(
        `INSERT INTO user_missions (user_id, mission_id, period_key, progress, claimed_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, ?)
         ON CONFLICT (user_id, mission_id, period_key)
         DO UPDATE SET progress = MIN(?, progress + excluded.progress), updated_at = excluded.updated_at`
      ).run(
        userId,
        mission.id,
        key,
        Math.min(delta, mission.target),
        now(),
        mission.target
      );
    }
  });
}

export function claimMission(userId: string, missionId: string, at = new Date()): MissionView {
  const mission = byId.get(missionId);
  if (!mission) throw new HttpError(404, "mission_not_found", "Unknown mission");

  const key = periodKey(mission.period, at);

  transaction(() => {
    const row = db
      .prepare(
        "SELECT progress, claimed_at FROM user_missions WHERE user_id = ? AND mission_id = ? AND period_key = ?"
      )
      .get(userId, missionId, key) as MissionRow | undefined;

    if (!row) throw new HttpError(400, "mission_locked", "Mission has no progress yet");
    if (row.claimed_at !== null) throw new HttpError(409, "already_claimed", "Reward already claimed");
    if (row.progress < mission.target) {
      throw new HttpError(400, "mission_incomplete", "Mission target not reached");
    }

    // Fail before marking claimed if the daily emission cap is exhausted.
    requireEmission(userId, mission.rewardUnits, at);

    grantEmission({
      userId,
      baseUnits: mission.rewardUnits,
      kind: "mission_reward",
      idempotencyKey: `mission:${userId}:${missionId}:${key}`,
      metadata: { missionId, periodKey: key },
      at
    });

    db.prepare(
      "UPDATE user_missions SET claimed_at = ?, updated_at = ? WHERE user_id = ? AND mission_id = ? AND period_key = ?"
    ).run(now(), now(), userId, missionId, key);
  });

  const view = listMissions(userId, at).find((mission) => mission.id === missionId);
  if (!view) throw new HttpError(500, "internal_error", "Mission disappeared after claim");
  return view;
}
