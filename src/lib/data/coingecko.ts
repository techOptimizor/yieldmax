// CoinGecko API client (onchain / GeckoTerminal endpoints on the CoinGecko API).
// Every function returns data plus a Source so answers can cite it.

import { config } from "@/lib/config";
import type { Source, TokenSecurity } from "@/lib/types";
import { chunk, getJson, num, now } from "./http";

const NETWORK = "solana";

function base() {
  return config.coingecko.plan === "demo"
    ? "https://api.coingecko.com/api/v3"
    : "https://pro-api.coingecko.com/api/v3";
}

function headers(): Record<string, string> {
  const key = config.coingecko.apiKey;
  if (!key) throw new Error("COINGECKO_API_KEY is not set");
  return config.coingecko.plan === "demo" ? { "x-cg-demo-api-key": key } : { "x-cg-pro-api-key": key };
}

async function cg<T>(path: string, ttlMs = 60_000): Promise<{ data: T; source: Source }> {
  const data = await getJson<T>(base() + path, { headers: headers(), ttlMs, cacheKey: path });
  return { data, source: { provider: "CoinGecko", endpoint: path.split("?")[0], fetchedAt: now() } };
}

type JsonApi<A> = { data: { id: string; attributes: A; relationships?: Record<string, { data: { id: string } }> } };
type JsonApiList<A> = { data: JsonApi<A>["data"][] };

// ---------- Tokens ----------

export interface TokenMarket {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  marketCapUsd: number | null;
  coingeckoId: string | null;
}

/** Price + metadata for many Solana mints. Unknown mints are omitted. */
export async function getTokensMulti(mints: string[]): Promise<{ tokens: Map<string, TokenMarket>; sources: Source[] }> {
  const tokens = new Map<string, TokenMarket>();
  const sources: Source[] = [];
  // 30 per call keeps us inside the limit on every plan.
  const groups = chunk([...new Set(mints)], 30);
  for (const [i, group] of groups.entries()) {
    let res: Awaited<ReturnType<typeof cg<JsonApiList<Record<string, unknown>>>>>;
    try {
      res = await cg<JsonApiList<Record<string, unknown>>>(`/onchain/networks/${NETWORK}/tokens/multi/${group.join(",")}`);
    } catch (e) {
      // The first batch (which holds SOL and the main tokens) must succeed; later batches are best-effort.
      if (i === 0) throw e;
      continue;
    }
    const { data, source } = res;
    sources.push(source);
    for (const t of data.data) {
      const a = t.attributes;
      const mint = String(a.address);
      tokens.set(mint, {
        mint,
        symbol: String(a.symbol ?? "?"),
        name: String(a.name ?? ""),
        decimals: Number(a.decimals ?? 0),
        priceUsd: num(a.price_usd),
        liquidityUsd: num(a.total_reserve_in_usd),
        volume24hUsd: num((a.volume_usd as Record<string, unknown> | undefined)?.h24),
        marketCapUsd: num(a.market_cap_usd) ?? num(a.fdv_usd),
        coingeckoId: (a.coingecko_coin_id as string) ?? null,
      });
    }
  }
  return { tokens, sources };
}

/** 24h price change % for mints, via the simple token price endpoint. */
export async function getPriceChanges(mints: string[]): Promise<{ changes: Map<string, number>; sources: Source[] }> {
  const changes = new Map<string, number>();
  const sources: Source[] = [];
  for (const group of chunk([...new Set(mints)], 30)) {
    const { data, source } = await cg<JsonApi<{ h24_price_change_percentage?: Record<string, string> }>>(
      `/onchain/simple/networks/${NETWORK}/token_price/${group.join(",")}?include_24hr_price_change=true`,
    );
    sources.push(source);
    const pc = data.data.attributes.h24_price_change_percentage ?? {};
    for (const [mint, v] of Object.entries(pc)) {
      const n = num(v);
      if (n !== null) changes.set(mint, n);
    }
  }
  return { changes, sources };
}

/** Token security and holder data: GT score, authorities, holders. */
export async function getTokenSecurity(mint: string): Promise<TokenSecurity> {
  const { data, source } = await cg<JsonApi<Record<string, unknown>>>(
    `/onchain/networks/${NETWORK}/tokens/${mint}/info`,
    10 * 60_000,
  );
  const a = data.data.attributes;
  const holders = a.holders as { count?: number; distribution_percentage?: Record<string, string> } | undefined;
  return {
    mint,
    gtScore: num(a.gt_score),
    mintAuthority: (a.mint_authority as string) ?? null,
    freezeAuthority: (a.freeze_authority as string) ?? null,
    isHoneypot: (a.is_honeypot as boolean | "unknown") ?? null,
    holdersCount: num(holders?.count),
    top10Pct: num(holders?.distribution_percentage?.top_10),
    source,
  };
}

// ---------- Pools ----------

export interface PoolMarket {
  address: string;
  name: string;
  dex: string;
  baseMint: string | null;
  quoteMint: string | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  volume6hUsd: number | null;
  priceChange24h: number | null;
  txns24h: number | null;
  uniqueTraders24h: number | null;
  createdAt: string | null;
  feePct: number | null;
  lockedLiquidityPct: number | null;
}

function toPool(p: JsonApi<Record<string, unknown>>["data"]): PoolMarket {
  const a = p.attributes;
  const vol = (a.volume_usd ?? {}) as Record<string, string>;
  const tx = ((a.transactions ?? {}) as Record<string, { buys?: number; sells?: number; unique_traders?: number }>).h24;
  const rel = p.relationships ?? {};
  const stripNet = (id?: string) => (id ? id.replace(/^solana_/, "") : null);
  return {
    address: String(a.address),
    name: String(a.name ?? ""),
    dex: rel.dex?.data?.id ?? "unknown",
    baseMint: stripNet(rel.base_token?.data?.id),
    quoteMint: stripNet(rel.quote_token?.data?.id),
    reserveUsd: num(a.reserve_in_usd),
    volume24hUsd: num(vol.h24),
    volume6hUsd: num(vol.h6),
    priceChange24h: num((a.price_change_percentage as Record<string, string> | undefined)?.h24),
    txns24h: tx ? (tx.buys ?? 0) + (tx.sells ?? 0) : null,
    uniqueTraders24h: tx?.unique_traders ?? null,
    createdAt: (a.pool_created_at as string) ?? null,
    feePct: num(a.pool_fee_percentage),
    lockedLiquidityPct: num(a.locked_liquidity_percentage),
  };
}

/** Top pools that contain a token (any DEX). */
export async function getTokenPools(mint: string): Promise<{ pools: PoolMarket[]; source: Source }> {
  const { data, source } = await cg<JsonApiList<Record<string, unknown>>>(
    `/onchain/networks/${NETWORK}/tokens/${mint}/pools?page=1`,
    5 * 60_000,
  );
  return { pools: data.data.map(toPool), source };
}

/** Live market data for specific pools (up to 30 per call). */
export async function getPoolsMulti(addresses: string[]): Promise<{ pools: Map<string, PoolMarket>; sources: Source[] }> {
  const pools = new Map<string, PoolMarket>();
  const sources: Source[] = [];
  for (const group of chunk([...new Set(addresses)], 30)) {
    const { data, source } = await cg<JsonApiList<Record<string, unknown>>>(
      `/onchain/networks/${NETWORK}/pools/multi/${group.join(",")}`,
    );
    sources.push(source);
    for (const p of data.data) {
      const pool = toPool(p);
      pools.set(pool.address, pool);
    }
  }
  return { pools, sources };
}

/** Daily or hourly candles for a pool: [timestamp, open, high, low, close, volume]. */
export async function getPoolOhlcv(
  pool: string,
  timeframe: "day" | "hour" = "day",
  limit = 30,
  aggregate = 1,
  /** Which token's price to return (default: the pool's base token), and in USD or in the pool's other token. */
  opts: { token?: string; currency?: "usd" | "token" } = {},
): Promise<{ candles: number[][]; source: Source }> {
  const unit = `currency=${opts.currency ?? "usd"}${opts.token ? `&token=${opts.token}` : ""}`;
  const { data, source } = await cg<{ data: { attributes: { ohlcv_list: number[][] } } }>(
    `/onchain/networks/${NETWORK}/pools/${pool}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}&${unit}`,
    10 * 60_000,
  );
  // API returns newest first; return oldest first.
  return { candles: [...data.data.attributes.ohlcv_list].reverse(), source };
}

/** Liquidity add/remove events (Analyst plan). Returns null if unavailable on this plan. */
export async function getLiquidityEvents(
  pool: string,
): Promise<{ addedUsd: number; removedUsd: number; events: number; source: Source } | null> {
  try {
    const { data, source } = await cg<{ data: { attributes: Record<string, unknown> }[] }>(
      `/onchain/networks/${NETWORK}/pools/${pool}/liquidity_events`,
      5 * 60_000,
    );
    let addedUsd = 0;
    let removedUsd = 0;
    for (const e of data.data ?? []) {
      const a = e.attributes;
      const usd = num(a.volume_in_usd ?? a.value_usd ?? a.amount_usd) ?? 0;
      const kind = String(a.kind ?? a.event_type ?? a.type ?? "").toLowerCase();
      if (kind.includes("remove") || kind.includes("withdraw")) removedUsd += usd;
      else addedUsd += usd;
    }
    return { addedUsd, removedUsd, events: data.data?.length ?? 0, source };
  } catch {
    return null;
  }
}

// ---------- Order flow and news (used to size LP ranges) ----------

export interface FlowWindow {
  buys: number;
  sells: number;
  buyers: number;
  sellers: number;
  volumeUsd: number | null;
  priceChangePct: number | null;
}

/** Buys, sells and volume for one pool over 1h / 6h / 24h. On-chain, so it covers every token. */
export async function getPoolFlow(pool: string): Promise<{ flow: Record<"h1" | "h6" | "h24", FlowWindow>; source: Source }> {
  const { data, source } = await cg<JsonApi<Record<string, unknown>>>(`/onchain/networks/${NETWORK}/pools/${pool}`, 60_000);
  const a = data.data.attributes;
  const tx = (a.transactions ?? {}) as Record<string, { buys?: number; sells?: number; buyers?: number; sellers?: number }>;
  const vol = (a.volume_usd ?? {}) as Record<string, string>;
  const chg = (a.price_change_percentage ?? {}) as Record<string, string>;
  const w = (k: "h1" | "h6" | "h24"): FlowWindow => ({
    buys: tx[k]?.buys ?? 0,
    sells: tx[k]?.sells ?? 0,
    buyers: tx[k]?.buyers ?? 0,
    sellers: tx[k]?.sellers ?? 0,
    volumeUsd: num(vol[k]),
    priceChangePct: num(chg[k]),
  });
  return { flow: { h1: w("h1"), h6: w("h6"), h24: w("h24") }, source };
}

/** CoinGecko coin id for a Solana mint, or null if CoinGecko doesn't list it. */
export async function getCoinId(mint: string): Promise<string | null> {
  try {
    const { data } = await cg<JsonApi<{ coingecko_coin_id?: string | null }>>(`/onchain/networks/${NETWORK}/tokens/${mint}/info`, 24 * 3600_000);
    return data.data.attributes.coingecko_coin_id ?? null;
  } catch {
    return null;
  }
}

export interface NewsItem {
  title: string;
  source: string;
  postedAt: string;
  url: string;
  relatedCoinIds: string[];
}

/** The latest headlines CoinGecko links to a coin (up to 10, headline only). */
export async function getCoinNews(coinId: string): Promise<{ news: NewsItem[]; source: Source }> {
  const { data, source } = await cg<
    { title: string; url: string; source_name: string; posted_at: string; related_coin_ids?: string[] }[]
  >(`/news?coin_id=${encodeURIComponent(coinId)}`, 15 * 60_000);
  return {
    news: (Array.isArray(data) ? data : []).map((n) => ({
      title: n.title,
      source: n.source_name,
      postedAt: n.posted_at,
      url: n.url,
      relatedCoinIds: n.related_coin_ids ?? [],
    })),
    source,
  };
}
