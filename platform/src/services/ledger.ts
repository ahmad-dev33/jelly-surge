import { HttpError } from "../lib/http.js";
import { db, newId, now, transaction } from "../db.js";

export type Currency = "jelly";

export const CURRENCIES: Currency[] = ["jelly"];

const TREASURY: Record<Currency, string> = {
  jelly: "system:treasury:jelly"
};

interface AccountRow {
  id: string;
  balance: number;
  allow_negative: number;
}

let initialized = false;

export function initLedger(): void {
  if (initialized) return;
  for (const currency of CURRENCIES) {
    db.prepare(
      `INSERT OR IGNORE INTO accounts (id, user_id, code, currency, balance, allow_negative, created_at)
       VALUES (?, NULL, 'treasury', ?, 0, 1, ?)`
    ).run(TREASURY[currency], currency, now());
  }
  initialized = true;
}

export function accountFor(userId: string, currency: Currency): string {
  const id = `account:${userId}:${currency}`;
  db.prepare(
    `INSERT OR IGNORE INTO accounts (id, user_id, code, currency, balance, allow_negative, created_at)
     VALUES (?, ?, 'user', ?, 0, 0, ?)`
  ).run(id, userId, currency, now());
  return id;
}

export interface LedgerLine {
  accountId: string;
  delta: number;
}

export interface PostOptions {
  kind: string;
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
  lines: LedgerLine[];
}

/**
 * Post a balanced, double-entry transaction. Every call must sum to zero.
 * The optional idempotency key makes retries safe: the first transaction wins
 * and later calls return the existing id without touching balances.
 */
export function post(options: PostOptions): string {
  return transaction(() => {
    if (options.idempotencyKey) {
      const existing = db
        .prepare("SELECT id FROM ledger_transactions WHERE idempotency_key = ?")
        .get(options.idempotencyKey) as { id: string } | undefined;
      if (existing) return existing.id;
    }

    const merged = new Map<string, number>();
    for (const line of options.lines) {
      if (!Number.isSafeInteger(line.delta) || line.delta === 0) {
        throw new HttpError(400, "invalid_ledger_line", "Ledger deltas must be non-zero integers");
      }
      merged.set(line.accountId, (merged.get(line.accountId) ?? 0) + line.delta);
    }

    const lines = [...merged.entries()]
      .filter(([, delta]) => delta !== 0)
      .map(([accountId, delta]) => ({ accountId, delta }));

    if (lines.length < 2 || lines.reduce((sum, line) => sum + line.delta, 0) !== 0) {
      throw new HttpError(400, "unbalanced_ledger", "Ledger transaction must balance to zero");
    }

    const txId = newId();
    const createdAt = now();

    db.prepare(
      "INSERT INTO ledger_transactions (id, kind, idempotency_key, metadata, created_at) VALUES (?, ?, ?, ?, ?)"
    ).run(
      txId,
      options.kind,
      options.idempotencyKey ?? null,
      options.metadata ? JSON.stringify(options.metadata) : null,
      createdAt
    );

    for (const line of lines) {
      const result = db
        .prepare("UPDATE accounts SET balance = balance + ? WHERE id = ?")
        .run(line.delta, line.accountId);

      if (result.changes === 0) {
        throw new HttpError(400, "unknown_account", `Unknown account: ${line.accountId}`);
      }

      const account = db
        .prepare("SELECT id, balance, allow_negative FROM accounts WHERE id = ?")
        .get(line.accountId) as unknown as AccountRow;

      if (account.balance < 0 && account.allow_negative !== 1) {
        throw new HttpError(400, "insufficient_funds", "Insufficient balance");
      }

      db.prepare(
        `INSERT INTO ledger_entries (id, transaction_id, account_id, delta, balance_after, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(newId(), txId, account.id, line.delta, account.balance, createdAt);
    }

    return txId;
  });
}

export function creditUser(
  userId: string,
  currency: Currency,
  amount: number,
  kind: string,
  idempotencyKey?: string,
  metadata?: Record<string, unknown>
): string {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new HttpError(400, "invalid_amount", "Credit amount must be a positive integer");
  }

  return post({
    kind,
    ...(idempotencyKey ? { idempotencyKey } : {}),
    ...(metadata ? { metadata } : {}),
    lines: [
      { accountId: TREASURY[currency], delta: -amount },
      { accountId: accountFor(userId, currency), delta: amount }
    ]
  });
}

export function debitUser(
  userId: string,
  currency: Currency,
  amount: number,
  kind: string,
  idempotencyKey?: string,
  metadata?: Record<string, unknown>
): string {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new HttpError(400, "invalid_amount", "Debit amount must be a positive integer");
  }

  return post({
    kind,
    ...(idempotencyKey ? { idempotencyKey } : {}),
    ...(metadata ? { metadata } : {}),
    lines: [
      { accountId: accountFor(userId, currency), delta: -amount },
      { accountId: TREASURY[currency], delta: amount }
    ]
  });
}

export function balanceOf(userId: string, currency: Currency): number {
  const row = db
    .prepare("SELECT balance FROM accounts WHERE id = ?")
    .get(`account:${userId}:${currency}`) as { balance: number } | undefined;
  return row?.balance ?? 0;
}

export function balances(userId: string): Record<Currency, number> {
  return { jelly: balanceOf(userId, "jelly") };
}

export interface LedgerHistoryItem {
  id: string;
  kind: string;
  delta: number;
  balanceAfter: number;
  createdAt: number;
  metadata: unknown;
}

export function history(userId: string, currency: Currency, limit = 50): LedgerHistoryItem[] {
  const rows = db
    .prepare(
      `SELECT e.id, t.kind, e.delta, e.balance_after, e.created_at, t.metadata
       FROM ledger_entries e
       JOIN ledger_transactions t ON t.id = e.transaction_id
       JOIN accounts a ON a.id = e.account_id
       WHERE a.user_id = ? AND a.currency = ?
       ORDER BY e.created_at DESC
       LIMIT ?`
    )
    .all(userId, currency, Math.min(Math.max(limit, 1), 200)) as Array<{
    id: string;
    kind: string;
    delta: number;
    balance_after: number;
    created_at: number;
    metadata: string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    delta: row.delta,
    balanceAfter: row.balance_after,
    createdAt: row.created_at,
    metadata: row.metadata ? JSON.parse(row.metadata) : null
  }));
}
