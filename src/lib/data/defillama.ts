// DefiLlama Yields: base/reward APY for Solana lending, staking and vault pools.

import type { Source } from "@/lib/types";
import { getJson, now } from "./http";

export interface LlamaPool {
  pool: string; // DefiLlama UUID
  chain: string;
  project: string;
  symbol: string;
  poolMeta: string | null;
  tvlUsd: number;
  apy: number | null;
  apyBase: number | null;
  apyReward: number | null;
  apyMean30d: number | null;
  apyPct7D: number | null;
  rewardTokens: string[] | null;
  underlyingTokens: string[] | null;
  stablecoin: boolean;
  ilRisk: "yes" | "no";
  exposure: "single" | "multi";
  outlier: boolean;
}

const URL = "https://yields.llama.fi/pools";

/** All Solana pools above a TVL floor. Cached for 10 minutes (the payload is ~10 MB). */
export async function getSolanaYieldPools(minTvlUsd = 500_000): Promise<{ pools: LlamaPool[]; source: Source }> {
  const res = await getJson<{ data: LlamaPool[] }>(URL, { ttlMs: 10 * 60_000 });
  const pools = res.data.filter((p) => p.chain === "Solana" && p.tvlUsd >= minTvlUsd && !p.outlier);
  return { pools, source: { provider: "DefiLlama", endpoint: "yields.llama.fi/pools", fetchedAt: now() } };
}

export function llamaUrl(p: LlamaPool) {
  return `https://defillama.com/yields/pool/${p.pool}`;
}
