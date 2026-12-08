// LP honesty: estimate impermanent loss from CoinGecko price history and compare with fee APR.

import { getPoolOhlcv } from "@/lib/data/coingecko";
import type { Source } from "@/lib/types";

export interface LpAnalysis {
  poolAddress: string;
  days: number;
  dailyVolatilityPct: number; // std dev of daily log returns, %
  priceChangePct: number; // first -> last close over the window
  /** Impermanent loss (full-range, constant product) for the window's price change, %. */
  ilWindowPct: number;
  /** Annualized expected IL from volatility (full-range approximation: sigma^2 / 8 per period), %. */
  ilAnnualizedPct: number;
  /** Concentrated pools amplify IL; rough multiplier applied for DLMM/CLMM. */
  concentrationMultiplier: number;
  feeAprPct: number;
  netAprEstimatePct: number;
  source: Source;
  note: string;
}

/** IL for a price ratio change r (full range, 50/50 constant product). Returns a positive loss %. */
export function impermanentLoss(r: number): number {
  return (1 - (2 * Math.sqrt(r)) / (1 + r)) * 100;
}

export async function analyzeLp(
  poolAddress: string,
  feeAprPct: number,
  opts: { concentrated?: boolean; days?: number } = {},
): Promise<LpAnalysis> {
  const days = opts.days ?? 30;
  const { candles, source } = await getPoolOhlcv(poolAddress, "day", days);
  const closes = candles.map((c) => c[4]).filter((x) => x > 0);
  if (closes.length < 3) throw new Error("Not enough price history for this pool");

  const rets: number[] = [];
  for (let i = 1; i < closes.length; i++) rets.push(Math.log(closes[i] / closes[i - 1]));
  const mean = rets.reduce((s, x) => s + x, 0) / rets.length;
  const variance = rets.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, rets.length - 1);
  const sigma = Math.sqrt(variance);

  const r = closes[closes.length - 1] / closes[0];
  const mult = opts.concentrated ? 3 : 1;
  // Expected IL rate for a constant-product LP ≈ sigma² / 8 per unit time.
  const ilAnnual = Math.min(100, ((sigma * sigma) / 8) * 365 * 100 * mult);

  return {
    poolAddress,
    days: closes.length,
    dailyVolatilityPct: sigma * 100,
    priceChangePct: (r - 1) * 100,
    ilWindowPct: impermanentLoss(r),
    ilAnnualizedPct: ilAnnual,
    concentrationMultiplier: mult,
    feeAprPct,
    netAprEstimatePct: feeAprPct - ilAnnual,
    source,
    note: opts.concentrated
      ? "Concentrated liquidity earns more fees in range but takes larger IL; the 3x multiplier is a rough estimate, and fees stop when price leaves your range."
      : "Full-range estimate.",
  };
}
