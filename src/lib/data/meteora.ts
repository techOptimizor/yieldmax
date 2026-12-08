// Meteora DLMM pool data: fee tier, 24h fees, TVL and farm rewards per pool.

import type { Source } from "@/lib/types";
import { getJson, now } from "./http";

export interface MeteoraPool {
  address: string;
  name: string;
  mintX: string;
  mintY: string;
  symbolX: string;
  symbolY: string;
  binStep: number;
  baseFeePct: number;
  tvlUsd: number;
  fees24hUsd: number;
  volume24hUsd: number;
  feeApr: number; // annualized from 24h fees / TVL, %
  farmApr: number; // %
  isBlacklisted: boolean;
  createdAt: number;
}

type Raw = {
  address: string;
  name: string;
  token_x: { address: string; symbol: string };
  token_y: { address: string; symbol: string };
  pool_config: { bin_step: number; base_fee_pct: number };
  tvl: number;
  volume: Record<string, number>;
  fees: Record<string, number>;
  farm_apr: number;
  is_blacklisted: boolean;
  created_at: number;
};

const BASE = "https://dlmm.datapi.meteora.ag";

/** DLMM pools containing a mint, largest TVL first. */
export async function getMeteoraPoolsForMint(mint: string, limit = 10): Promise<{ pools: MeteoraPool[]; source: Source }> {
  const path = `/pools?query=${mint}&page_size=${limit}&sort_by=tvl:desc`;
  const res = await getJson<{ data: Raw[] }>(BASE + path, { ttlMs: 5 * 60_000 });
  const pools = (res.data ?? [])
    .filter((p) => p.token_x.address === mint || p.token_y.address === mint)
    .map((p) => {
      const fees24h = p.fees?.["24h"] ?? 0;
      return {
        address: p.address,
        name: p.name,
        mintX: p.token_x.address,
        mintY: p.token_y.address,
        symbolX: p.token_x.symbol,
        symbolY: p.token_y.symbol,
        binStep: p.pool_config?.bin_step ?? 0,
        baseFeePct: p.pool_config?.base_fee_pct ?? 0,
        tvlUsd: p.tvl ?? 0,
        fees24hUsd: fees24h,
        volume24hUsd: p.volume?.["24h"] ?? 0,
        feeApr: p.tvl > 0 ? (fees24h / p.tvl) * 365 * 100 : 0,
        farmApr: p.farm_apr ?? 0,
        isBlacklisted: !!p.is_blacklisted,
        createdAt: p.created_at,
      };
    });
  return { pools, source: { provider: "Meteora", endpoint: "dlmm.datapi.meteora.ag/pools", fetchedAt: now() } };
}
