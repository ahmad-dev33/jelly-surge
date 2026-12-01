import { db, now, transaction } from "../db.js";

export interface RatingRow {
  user_id: string;
  rating: number;
  wins: number;
  losses: number;
  streak: number;
}

export function ratingOf(userId: string): RatingRow {
  const row = db
    .prepare("SELECT user_id, rating, wins, losses, streak FROM ratings WHERE user_id = ?")
    .get(userId) as RatingRow | undefined;

  if (row) return row;

  db.prepare(
    "INSERT OR IGNORE INTO ratings (user_id, rating, wins, losses, streak, updated_at) VALUES (?, 1000, 0, 0, 0, ?)"
  ).run(userId, now());

  return { user_id: userId, rating: 1000, wins: 0, losses: 0, streak: 0 };
}

const K_FACTOR = 24;
const expectedScore = (rating: number, opponent: number): number =>
  1 / (1 + 10 ** ((opponent - rating) / 400));

export interface RatingChange {
  winner: RatingRow;
  loser: RatingRow;
  winnerDelta: number;
  loserDelta: number;
}

/**
 * Apply an Elo update for a decisive online match. Draws are not currently
 * possible in Jelly Surge, but the score parameter keeps this reusable.
 */
export function applyResult(
  winnerId: string,
  loserId: string,
  winnerScore = 1
): RatingChange {
  return transaction(() => {
    const winner = ratingOf(winnerId);
    const loser = ratingOf(loserId);

    const winnerExpected = expectedScore(winner.rating, loser.rating);
    const winnerNext = Math.round(winner.rating + K_FACTOR * (winnerScore - winnerExpected));
    const loserNext = Math.round(loser.rating + K_FACTOR * (1 - winnerScore - (1 - winnerExpected)));

    db.prepare(
      "UPDATE ratings SET rating = ?, wins = wins + 1, streak = CASE WHEN streak < 0 THEN 1 ELSE streak + 1 END, updated_at = ? WHERE user_id = ?"
    ).run(winnerNext, now(), winnerId);

    db.prepare(
      "UPDATE ratings SET rating = ?, losses = losses + 1, streak = CASE WHEN streak > 0 THEN -1 ELSE streak - 1 END, updated_at = ? WHERE user_id = ?"
    ).run(loserNext, now(), loserId);

    return {
      winner: { ...winner, rating: winnerNext, wins: winner.wins + 1 },
      loser: { ...loser, rating: loserNext, losses: loser.losses + 1 },
      winnerDelta: winnerNext - winner.rating,
      loserDelta: loserNext - loser.rating
    };
  });
}

export interface LeaderboardRow {
  userId: string;
  displayName: string;
  rating: number;
  wins: number;
  losses: number;
}

export function leaderboard(limit = 50): LeaderboardRow[] {
  const rows = db
    .prepare(
      `SELECT r.user_id, u.display_name, r.rating, r.wins, r.losses
       FROM ratings r
       JOIN users u ON u.id = r.user_id
       WHERE u.banned_at IS NULL
       ORDER BY r.rating DESC, r.wins DESC
       LIMIT ?`
    )
    .all(Math.min(Math.max(limit, 1), 100)) as Array<{
    user_id: string;
    display_name: string;
    rating: number;
    wins: number;
    losses: number;
  }>;

  return rows.map((row) => ({
    userId: row.user_id,
    displayName: row.display_name,
    rating: row.rating,
    wins: row.wins,
    losses: row.losses
  }));
}
