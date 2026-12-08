// Shared client-side types and formatters.

export type RiskLevel = "very-low" | "low" | "medium" | "high" | "very-high";

export interface OppSummary {
  id: string;
  name: string;
  kind: "lend" | "stake" | "lp" | "vault";
  protocol: string;
  apy: number;
  apyBase: number | null;
  apyReward: number | null;
  apyMean30d: number | null;
  netApyEstimate: number | null;
  tvlUsd: number;
  deposit: string;
  pair: string | null;
  risk: { score: number; level: RiskLevel; reasons: string[] } | null;
  oneClick: string;
  url: string | null;
}

export interface Holding {
  mint: string;
  symbol: string;
  name: string;
  amount: number;
  priceUsd: number | null;
  valueUsd: number | null;
  priceChange24h: number | null;
}

export interface ScanResult {
  holdings: Holding[];
  results: { mint: string; symbol: string; totalOptions: number; safer: OppSummary | null; higherYield: OppSummary | null }[];
}

export function usd(n: number | null | undefined, compact = true): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  if (compact && Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (compact && Math.abs(n) >= 1e4) return `$${(n / 1e3).toFixed(1)}k`;
  return `$${n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 2 : 0, minimumFractionDigits: n < 10 ? 2 : 0 })}`;
}

export function pct(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 100) return `${Math.round(n)}%`;
  return `${n.toFixed(n >= 10 ? 1 : 2)}%`;
}

export function amount(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  return n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 2 : 4 });
}

export function shortAddr(a: string) {
  return `${a.slice(0, 4)}…${a.slice(-4)}`;
}

/** Plain protocol name from a slug, e.g. "kamino-lend" -> "Kamino Lend". */
export function protocolName(slug: string) {
  const special: Record<string, string> = { "meteora-dlmm": "Meteora DLMM", "orca-dex": "Orca", "raydium-amm": "Raydium" };
  return special[slug] ?? slug.split("-").map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ");
}

/** Split an opportunity name into a short title and a detail line. */
export function splitName(o: OppSummary): { title: string; detail: string } {
  const parts = o.name.split(" · ");
  const title = parts[0] ?? o.name;
  const rest = parts.slice(1);
  return { title, detail: rest.join(" · ") };
}

export const KIND_LABEL: Record<OppSummary["kind"], string> = {
  lend: "Lending",
  stake: "Liquid staking",
  lp: "Liquidity pool",
  vault: "Strategy vault",
};

export const RISK_LABEL: Record<RiskLevel, string> = {
  "very-low": "Very low risk",
  low: "Low risk",
  medium: "Medium risk",
  high: "High risk",
  "very-high": "Very high risk",
};
