import { config } from "../config.js";

export const JELLY_DECIMALS = config.solana.jellyDecimals;
export const JELLY_UNIT = 10 ** JELLY_DECIMALS;

/** Convert a whole-token amount (e.g. 0.25) to atomic units. */
export function jelly(amount: number): number {
  return Math.round(amount * JELLY_UNIT);
}

/** Format atomic units for display, trimming trailing zeros. */
export function formatJelly(units: number): string {
  const sign = units < 0 ? "-" : "";
  const absolute = Math.abs(units);
  const whole = Math.trunc(absolute / JELLY_UNIT);
  const fraction = String(absolute % JELLY_UNIT)
    .padStart(JELLY_DECIMALS, "0")
    .replace(/0+$/, "");
  return `${sign}${whole}${fraction ? `.${fraction}` : ""}`;
}

export interface JellyAmount {
  units: number;
  amount: string;
  symbol: typeof config.token.symbol;
  decimals: number;
}

export function jellyAmount(units: number): JellyAmount {
  return {
    units,
    amount: formatJelly(units),
    symbol: config.token.symbol,
    decimals: JELLY_DECIMALS
  };
}
