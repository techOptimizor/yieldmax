// Meteora DLMM on-chain reads through the official SDK (server only).

import { createRequire } from "node:module";
import { PublicKey } from "@solana/web3.js";
import type { Source } from "@/lib/types";
import { getPoolOhlcv, getTokensMulti } from "./coingecko";
import { now } from "./http";
import { connection } from "./wallet";

// Load the SDK's CommonJS build: its ESM build imports an Anchor directory path that Node's ESM loader rejects.
type Sdk = typeof import("@meteora-ag/dlmm");
const sdk = createRequire(import.meta.url)("@meteora-ag/dlmm") as Sdk & { default?: Sdk["default"] };
type DLMMClass = Sdk["default"];
export const DLMM: DLMMClass = sdk.default ?? (sdk as unknown as DLMMClass);
export const StrategyType: Sdk["StrategyType"] = sdk.StrategyType;
export type DlmmPool = Awaited<ReturnType<DLMMClass["create"]>>;

export async function openPool(address: string): Promise<DlmmPool> {
  return DLMM.create(connection(), new PublicKey(address));
}

export interface PoolState {
  pool: DlmmPool;
  address: string;
  mintX: string;
  mintY: string;
  decimalsX: number;
  decimalsY: number;
  binStep: number;
  activeBin: number;
  /** X priced in Y at the active bin, in token units. */
  price: number;
}

export async function poolState(address: string): Promise<PoolState> {
  const pool = await openPool(address);
  const active = await pool.getActiveBin();
  return {
    pool,
    address,
    mintX: pool.tokenX.publicKey.toBase58(),
    mintY: pool.tokenY.publicKey.toBase58(),
    decimalsX: pool.tokenX.mint.decimals,
    decimalsY: pool.tokenY.mint.decimals,
    binStep: pool.lbPair.binStep,
    activeBin: active.binId,
    price: Number(active.pricePerToken),
  };
}

/** Other LPs' liquidity in USD, by bin offset from the active bin (±120 bins). */
export async function liquidityProfile(s: PoolState, yUsd: number): Promise<Map<number, number>> {
  const { bins } = await s.pool.getBinsAroundActiveBin(120, 120);
  return new Map(
    bins.map((b) => [
      b.binId - s.activeBin,
      ((Number(b.xAmount.toString()) / 10 ** s.decimalsX) * s.price + Number(b.yAmount.toString()) / 10 ** s.decimalsY) * yUsd,
    ]),
  );
}

export interface PairCandles {
  candles: { t: number; h: number; l: number; c: number; volumeUsd: number }[];
  /** Share of hours that had at least one trade (CoinGecko omits empty hours; we fill them). */
  activeHoursPct: number;
  /** Latest USD price of X and Y, from the same candles. */
  xUsd: number;
  yUsd: number;
  sources: Source[];
}

/** 21 days of hourly candles: price as X in Y (what bins use), volume in USD (what fees are paid on). */
export async function pairCandles(address: string, mintX: string): Promise<PairCandles> {
  const [pair, usd] = await Promise.all([getPoolOhlcv(address, "hour", 504, 1, { token: mintX, currency: "token" }),
    getPoolOhlcv(address, "hour", 504, 1, { token: mintX, currency: "usd" }),
  ]);
  const vol = new Map(usd.candles.map((c) => [c[0], c[5]]));
  const raw = pair.candles.filter((c) => c[4] > 0);
  // CoinGecko has no candle for hours without trades. Fill them (flat price, no volume) so a window of N candles is N hours.
  const candles: PairCandles["candles"] = [];
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (candles.length) {
      const prev = candles[candles.length - 1];
      for (let t = prev.t + 3600; t < c[0]; t += 3600) candles.push({ t, h: prev.c, l: prev.c, c: prev.c, volumeUsd: 0 });
    }
    candles.push({ t: c[0], h: c[2], l: c[3], c: c[4], volumeUsd: vol.get(c[0]) ?? 0 });
  }
  const activeHoursPct = candles.length ? (raw.length / candles.length) * 100 : 0;
  const lastPair = pair.candles[pair.candles.length - 1]?.[4] ?? 0;
  const xUsd = usd.candles[usd.candles.length - 1]?.[4] ?? 0;
  return {
    candles,
    activeHoursPct,
    xUsd,
    yUsd: lastPair > 0 ? xUsd / lastPair : 0,
    sources: [pair.source, usd.source, { provider: "Meteora", endpoint: "DLMM SDK: lbPair, bin arrays", fetchedAt: now() }],
  };
}

export interface MeteoraPosition {
  position: string;
  pool: string;
  x: { mint: string; symbol: string; amount: number; feeAmount: number; priceUsd: number | null };
  y: { mint: string; symbol: string; amount: number; feeAmount: number; priceUsd: number | null };
  valueUsd: number | null;
  /** Fees earned and not yet claimed. */
  feesUsd: number | null;
  /** Range and current price, as X priced in Y. */
  lowerPrice: number;
  upperPrice: number;
  price: number;
  inRange: boolean;
  bins: number;
}

/** Every DLMM position the wallet owns, read on-chain (Meteora has no public positions API). */
export async function getMeteoraPositions(owner: string): Promise<{ positions: MeteoraPosition[]; sources: Source[] }> {
  const byPair = await DLMM.getAllLbPairPositionsByUser(connection(), new PublicKey(owner));
  const out: (Omit<MeteoraPosition, "x" | "y" | "valueUsd" | "feesUsd"> & { mintX: string; mintY: string; amounts: [number, number, number, number] })[] = [];
  for (const [pool, info] of byPair) {
    const dx = info.tokenX.mint.decimals;
    const dy = info.tokenY.mint.decimals;
    const step = info.lbPair.binStep;
    const priceOf = (bin: number) => (1 + step / 10_000) ** bin * 10 ** (dx - dy);
    for (const p of info.lbPairPositionsData) {
      const d = p.positionData;
      const active = info.lbPair.activeId;
      out.push({
        position: p.publicKey.toBase58(),
        pool,
        mintX: info.tokenX.publicKey.toBase58(),
        mintY: info.tokenY.publicKey.toBase58(),
        amounts: [Number(d.totalXAmount) / 10 ** dx, Number(d.totalYAmount) / 10 ** dy, Number(d.feeX.toString()) / 10 ** dx, Number(d.feeY.toString()) / 10 ** dy],
        lowerPrice: priceOf(d.lowerBinId),
        upperPrice: priceOf(d.upperBinId),
        price: priceOf(active),
        inRange: active >= d.lowerBinId && active <= d.upperBinId,
        bins: d.upperBinId - d.lowerBinId + 1,
      });
    }
  }
  const sources: Source[] = [{ provider: "Meteora", endpoint: "DLMM SDK: positions by owner", fetchedAt: now() }];
  if (!out.length) return { positions: [], sources };
  const { tokens, sources: ps } = await getTokensMulti([...new Set(out.flatMap((r) => [r.mintX, r.mintY]))]);
  const positions = out.map(({ mintX, mintY, amounts: [ax, ay, fx, fy], ...rest }) => {
    const tx = tokens.get(mintX), ty = tokens.get(mintY);
    const px = tx?.priceUsd ?? null, py = ty?.priceUsd ?? null;
    const both = px !== null && py !== null;
    return {
      ...rest,
      x: { mint: mintX, symbol: tx?.symbol ?? mintX.slice(0, 4), amount: ax, feeAmount: fx, priceUsd: px },
      y: { mint: mintY, symbol: ty?.symbol ?? mintY.slice(0, 4), amount: ay, feeAmount: fy, priceUsd: py },
      valueUsd: both ? ax * px! + ay * py! : null,
      feesUsd: both ? fx * px! + fy * py! : null,
    };
  });
  return { positions, sources: [...sources, ...ps] };
}
