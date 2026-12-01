import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config.js";

const absolutePath = path.resolve(config.databasePath);
mkdirSync(path.dirname(absolutePath), { recursive: true });

export const db = new DatabaseSync(absolutePath);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");
db.exec("PRAGMA busy_timeout = 5000;");

let depth = 0;

/**
 * Run a function inside an immediate write transaction. Nested calls use
 * savepoints so services can compose without knowing about each other.
 */
export function transaction<T>(work: () => T): T {
  const isOuter = depth === 0;
  const savepoint = `sp_${depth}`;

  if (isOuter) {
    db.exec("BEGIN IMMEDIATE");
  } else {
    db.exec(`SAVEPOINT ${savepoint}`);
  }
  depth += 1;

  try {
    const result = work();
    if (isOuter) {
      db.exec("COMMIT");
    } else {
      db.exec(`RELEASE ${savepoint}`);
    }
    return result;
  } catch (error) {
    try {
      if (isOuter) {
        db.exec("ROLLBACK");
      } else {
        db.exec(`ROLLBACK TO ${savepoint}`);
        db.exec(`RELEASE ${savepoint}`);
      }
    } catch {
      // The transaction may already have been rolled back by SQLite.
    }
    throw error;
  } finally {
    depth -= 1;
  }
}

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id                TEXT PRIMARY KEY,
  email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash     TEXT NOT NULL,
  display_name      TEXT NOT NULL,
  country           TEXT,
  email_verified_at INTEGER,
  created_at        INTEGER NOT NULL,
  banned_at         INTEGER
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  revoked_at  INTEGER,
  user_agent  TEXT
);
CREATE INDEX IF NOT EXISTS idx_refresh_user ON refresh_tokens(user_id);

CREATE TABLE IF NOT EXISTS wallets (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chain       TEXT NOT NULL DEFAULT 'solana',
  address     TEXT NOT NULL,
  label       TEXT,
  is_primary  INTEGER NOT NULL DEFAULT 0,
  verified_at INTEGER NOT NULL,
  UNIQUE(chain, address)
);
CREATE INDEX IF NOT EXISTS idx_wallets_user ON wallets(user_id);

CREATE TABLE IF NOT EXISTS wallet_nonces (
  nonce      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chain      TEXT NOT NULL DEFAULT 'solana',
  address    TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at    INTEGER
);

-- Balances are stored on accounts. Only system accounts may go negative.
CREATE TABLE IF NOT EXISTS accounts (
  id             TEXT PRIMARY KEY,
  user_id        TEXT REFERENCES users(id) ON DELETE CASCADE,
  code           TEXT NOT NULL,
  currency       TEXT NOT NULL,
  balance        INTEGER NOT NULL DEFAULT 0,
  allow_negative INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  UNIQUE(user_id, currency, code)
);
CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id);

CREATE TABLE IF NOT EXISTS ledger_transactions (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  metadata        TEXT,
  created_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id             TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id) ON DELETE CASCADE,
  account_id     TEXT NOT NULL REFERENCES accounts(id),
  delta          INTEGER NOT NULL,
  balance_after  INTEGER NOT NULL,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_entries_tx ON ledger_entries(transaction_id);
CREATE INDEX IF NOT EXISTS idx_entries_account ON ledger_entries(account_id, created_at);

CREATE TABLE IF NOT EXISTS matches (
  id           TEXT PRIMARY KEY,
  mode         TEXT NOT NULL,
  level_index  INTEGER,
  winner_id    TEXT REFERENCES users(id),
  loser_id     TEXT REFERENCES users(id),
  winner_side  TEXT,
  duration_ms  INTEGER,
  captures     INTEGER,
  created_at   INTEGER NOT NULL,
  metadata     TEXT
);
CREATE INDEX IF NOT EXISTS idx_matches_winner ON matches(winner_id, created_at);

CREATE TABLE IF NOT EXISTS ratings (
  user_id     TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rating      INTEGER NOT NULL DEFAULT 1000,
  wins        INTEGER NOT NULL DEFAULT 0,
  losses      INTEGER NOT NULL DEFAULT 0,
  streak      INTEGER NOT NULL DEFAULT 0,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_missions (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mission_id TEXT NOT NULL,
  period_key TEXT NOT NULL,
  progress   INTEGER NOT NULL DEFAULT 0,
  claimed_at INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, mission_id, period_key)
);

CREATE TABLE IF NOT EXISTS skins (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  rarity      TEXT NOT NULL,
  price_jelly INTEGER NOT NULL,
  nft_edition INTEGER,
  max_supply  INTEGER,
  active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS user_skins (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skin_id     TEXT NOT NULL REFERENCES skins(id),
  acquired_at INTEGER NOT NULL,
  source      TEXT NOT NULL,
  PRIMARY KEY (user_id, skin_id)
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key        TEXT NOT NULL,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         TEXT PRIMARY KEY,
  user_id    TEXT,
  action     TEXT NOT NULL,
  metadata   TEXT,
  ip         TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user_id, created_at);
`;

db.exec(schema);

export const now = (): number => Date.now();

export function newId(): string {
  return crypto.randomUUID();
}
