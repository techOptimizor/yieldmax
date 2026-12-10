// Match wallet holdings to yield opportunities and rank them.

import { adapterFor, warmAdapters } from "@/lib/adapters/registry";
import { MINTS } from "@/lib/config";
import { getSolanaYieldPools, llamaUrl, type LlamaPool } from "@/lib/data/defillama";
import { getMeteoraPoolsForMint } from "@/lib/data/meteora";
import type { Holding, Opportunity, Source } from "@/lib/types";
import { quickAssess } from "./risk";
import { isLendingProject, isStakingProject, lstForProject, protocolUrl } from "./tokens";

const MIN_METEORA_TVL = 20_000;

function prettyProject(p: string) {
  return p.split("-").map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ");
}

function fromLlama(p: LlamaPool, h: Holding): Opportunity | null {
  const under = p.underlyingTokens ?? [];
  if (!under.includes(h.mint)) return null;
  if (p.project === "meteora-dlmm") return null; // Meteora comes from its own API (has pool addresses)
  const base = {
    id: `llama:${p.pool}`,
    poolMeta: p.poolMeta,
    protocol: p.project,
    inputMint: h.mint,
    inputSymbol: h.symbol,
    tvlUsd: p.tvlUsd,
    apy: p.apy ?? 0,
    apyBase: p.apyBase,
    apyReward: p.apyReward,
    apyMean30d: p.apyMean30d,
    rewardTokens: p.rewardTokens ?? [],
    url: protocolUrl(p.project) ?? llamaUrl(p),
    sources: [] as Source[],
  };
  const label = `${prettyProject(p.project)}${p.poolMeta ? ` · ${p.poolMeta}` : ""}`;

  if (p.exposure === "multi") {
    const pair = under.find((m) => m !== h.mint);
    return {
      ...base,
      kind: "lp",
      name: `${label} · ${p.symbol}`,
      depositMint: h.mint,
      depositSymbol: h.symbol,
      needsSwap: false,
      pairMint: pair,
      pairSymbol: p.symbol.split("-").find((s) => s.toUpperCase() !== h.symbol.toUpperCase()) ?? undefined,
      ilRisk: true,
    };
  }

  // Single-asset: same token in (lending) vs a different token (staking token or vault share).
  const sameSymbol = p.symbol.toUpperCase() === h.symbol.toUpperCase() || (h.mint === MINTS.SOL && p.symbol.toUpperCase() === "WSOL");
  if (sameSymbol && (isLendingProject(p.project) || !isStakingProject(p.project))) {
    return { ...base, kind: isLendingProject(p.project) ? "lend" : "vault", name: `${label} · ${p.symbol}`, depositMint: h.mint, depositSymbol: h.symbol, needsSwap: false, ilRisk: false };
  }
  if (h.mint === MINTS.SOL && isStakingProject(p.project)) {
    const lst = lstForProject(p.project);
    return {
      ...base,
      kind: "stake",
      name: `${label} · ${p.symbol}`,
      depositMint: lst?.mint ?? "",
      depositSymbol: lst?.symbol ?? p.symbol,
      needsSwap: true,
      ilRisk: false,
    };
  }
  return { ...base, kind: "vault", name: `${label} · ${p.symbol}`, depositMint: "", depositSymbol: p.symbol, needsSwap: true, ilRisk: false };
}

async function meteoraFor(h: Holding): Promise<{ opps: Opportunity[]; source: Source | null }> {
  try {
    const { pools, source } = await getMeteoraPoolsForMint(h.mint, 10);
    const opps = pools
      .filter((p) => !p.isBlacklisted && p.tvlUsd >= MIN_METEORA_TVL)
      .map<Opportunity>((p) => {
        const isX = p.mintX === h.mint;
        return {
          id: `meteora:${p.address}`,
          kind: "lp",
          protocol: "meteora-dlmm",
          name: `Meteora DLMM · ${p.symbolX}-${p.symbolY} · ${p.baseFeePct}% fee · bin ${p.binStep}`,
          depositMint: h.mint,
          depositSymbol: h.symbol,
          inputMint: h.mint,
          inputSymbol: h.symbol,
          needsSwap: false,
          pairMint: isX ? p.mintY : p.mintX,
          pairSymbol: isX ? p.symbolY : p.symbolX,
          poolAddress: p.address,
          tvlUsd: p.tvlUsd,
          apy: p.feeApr + p.farmApr,
          apyBase: p.feeApr,
          apyReward: p.farmApr || null,
          apyMean30d: null,
          rewardTokens: [],
          ilRisk: true,
          url: `https://app.meteora.ag/dlmm/${p.address}`,
          sources: [source],
        };
      });
    return { opps, source };
  } catch {
    return { opps: [], source: null };
  }
}

/** Risk-adjusted score used for ranking: APY discounted by risk. */
export function rankScore(o: Opportunity): number {
  const risk = o.risk?.score ?? 50;
  // Until an LP has been analyzed for impermanent loss, count only half its headline APY.
  const effective = o.netApyEstimate ?? (o.kind === "lp" ? o.apy * 0.5 : o.apy);
  const apy = Math.min(effective, 200);
  return apy * (1 - risk / 120);
}

export interface HoldingOpportunities {
  holding: Holding;
  opportunities: Opportunity[]; // ranked, best first
  /** The two headline picks: best option without impermanent loss, and best higher-yield option. */
  picks: { safer: Opportunity | null; higherYield: Opportunity | null };
}

/** Safer = best-ranked single-asset option with low risk; higher yield = best-ranked remaining option that beats it. */
export function topPicks(ranked: Opportunity[]): HoldingOpportunities["picks"] {
  const safer =
    ranked.filter((o) => o.kind !== "lp" && (o.risk?.score ?? 100) < 30).sort((a, b) => b.apy - a.apy)[0] ??
    ranked.find((o) => o.kind !== "lp") ??
    null;
  const higherYield = ranked.find((o) => o !== safer && o.apy > (safer?.apy ?? 0)) ?? null;
  return { safer, higherYield };
}

/** All opportunities per holding, ranked. */
export async function findOpportunities(holdings: Holding[]): Promise<{ results: HoldingOpportunities[]; sources: Source[] }> {
  const [{ pools, source: llamaSource }] = await Promise.all([getSolanaYieldPools(), warmAdapters()]);
  const sources: Source[] = [llamaSource];

  const results = await Promise.all(
    holdings.map(async (h) => {
      const fromL = pools.map((p) => fromLlama(p, h)).filter((o): o is Opportunity => o !== null);
      fromL.forEach((o) => o.sources.push(llamaSource));
      const met = await meteoraFor(h);
      if (met.source) sources.push(met.source);
      // An option that pays nothing isn't an option (e.g. a lending market at 0.00%).
      const all = [...fromL, ...met.opps].filter((o) => o.apy >= 0.01);
      for (const o of all) {
        o.risk = quickAssess(o);
        o.adapterId = adapterFor(o)?.id ?? null;
      }
      all.sort((a, b) => rankScore(b) - rankScore(a));
      return { holding: h, opportunities: all, picks: topPicks(all) };
    }),
  );
  return { results, sources };
}

/** Compact form for the agent and UI. */
export function summarize(o: Opportunity) {
  return {
    id: o.id,
    name: o.name,
    kind: o.kind,
    protocol: o.protocol,
    apy: round(o.apy),
    apyBase: o.apyBase === null ? null : round(o.apyBase),
    apyReward: o.apyReward === null ? null : round(o.apyReward),
    apyMean30d: o.apyMean30d === null ? null : round(o.apyMean30d),
    netApyEstimate: o.netApyEstimate === undefined || o.netApyEstimate === null ? null : round(o.netApyEstimate),
    tvlUsd: Math.round(o.tvlUsd),
    deposit: o.needsSwap ? `swap ${o.inputSymbol} → ${o.depositSymbol || "?"}, then hold/deposit` : `deposit ${o.depositSymbol}`,
    pair: o.pairSymbol ?? null,
    risk: o.risk ? { score: o.risk.score, level: o.risk.level, reasons: o.risk.factors.map((f) => f.label) } : null,
    oneClick: o.adapterId ? `yes (${o.adapterId})` : "no — open in protocol",
    url: o.url ?? null,
  };
}

const round = (n: number) => Math.round(n * 100) / 100;
