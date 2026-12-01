import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

// Load .env when present without adding a dependency.
const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".env");
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value)) {
    throw new Error(`Environment variable ${name} must be an integer`);
  }
  return value;
}

function list(name: string, fallback: string[]): string[] {
  const raw = process.env[name];
  if (!raw) return fallback;
  return raw.split(",").map((item) => item.trim()).filter(Boolean);
}

const isProduction = process.env.NODE_ENV === "production";
const jwtSecret = process.env.JWT_SECRET || "";

if (isProduction && jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters in production");
}

const solanaCluster = process.env.SOLANA_CLUSTER || "devnet";
const jellyDecimals = int("JELLY_DECIMALS", 6);

export const config = {
  isProduction,
  host: process.env.HOST || "127.0.0.1",
  port: int("PORT", 4300),
  publicUrl: process.env.PUBLIC_URL || "http://127.0.0.1:4300",
  jwtSecret: jwtSecret || "dev-only-insecure-secret-change-before-deploying",
  accessTokenTtlSeconds: int("ACCESS_TOKEN_TTL_SECONDS", 900),
  refreshTokenTtlDays: int("REFRESH_TOKEN_TTL_DAYS", 30),
  serviceKey: process.env.SERVICE_KEY || "dev-service-key",
  databasePath: process.env.DATABASE_PATH || "./data/jelly.db",
  corsOrigins: list("CORS_ORIGINS", [
    "http://127.0.0.1:4173",
    "http://localhost:4173"
  ]),

  solana: {
    cluster: solanaCluster,
    rpcUrl:
      process.env.SOLANA_RPC_URL ||
      (solanaCluster === "mainnet-beta"
        ? "https://api.mainnet-beta.solana.com"
        : `https://api.${solanaCluster}.solana.com`),
    explorerBase:
      solanaCluster === "mainnet-beta"
        ? "https://solscan.io"
        : `https://solscan.io/?cluster=${solanaCluster}`,
    // SPL token mint. Empty until the token is created on the chosen cluster.
    jellyMint: process.env.JELLY_MINT || "",
    jellyDecimals,
    // Public key that signs NFT claim vouchers / metadata updates.
    nftAuthority: process.env.NFT_AUTHORITY || ""
  },

  token: {
    name: "Jelly Surge",
    symbol: "JELLY",
    // 1,000,000,000 JELLY, expressed in atomic units.
    totalSupplyUnits: 1_000_000_000 * 10 ** jellyDecimals,
    playRewardsPoolUnits: 350_000_000 * 10 ** jellyDecimals
  },

  emission: {
    // Play-to-earn rewards are a fixed-budget distribution, not unlimited minting.
    epochStart: process.env.EMISSION_EPOCH_START || "2026-01-01T00:00:00.000Z",
    halvingDays: int("EMISSION_HALVING_DAYS", 180),
    minMultiplierBps: int("EMISSION_MIN_MULTIPLIER_BPS", 625),
    dailyPlayerCapUnits: int("EMISSION_DAILY_PLAYER_CAP", 5_000_000),
    dailyGlobalCapUnits: int("EMISSION_DAILY_GLOBAL_CAP", 50_000_000_000)
  },

  // On-chain payouts require real Solana infrastructure and legal review.
  withdrawalsEnabled: process.env.WITHDRAWALS_ENABLED === "true"
} as const;
