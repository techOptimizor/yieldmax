// Shared domain types for YieldMax.

/** Where a number came from, so the agent and UI can cite it. */
export interface Source {
  provider: "CoinGecko" | "DefiLlama" | "Meteora" | "Jupiter" | "Kamino" | "Solana RPC";
  endpoint: string; // path only, never includes keys
  fetchedAt: string; // ISO time
}

export interface Holding {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  amount: number; // UI units
  priceUsd: number | null;
  valueUsd: number | null;
  priceChange24h: number | null;
}

export type OpportunityKind = "lend" | "stake" | "lp" | "vault";

export interface Opportunity {
  id: string; // stable id, e.g. "llama:<uuid>" or "meteora:<pool address>"
  kind: OpportunityKind;
  protocol: string; // e.g. "kamino-lend", "meteora-dlmm", "jupiter-staked-sol"
  name: string; // human label, e.g. "Kamino Institutional USDC"
  /** Mint the user deposits (after any swap). */
  depositMint: string;
  depositSymbol: string;
  /** Mint the user currently holds that this opportunity was matched from. */
  inputMint: string;
  inputSymbol: string;
  /** True when the user must swap inputMint -> depositMint first. */
  needsSwap: boolean;
  /** For LP: the other token in the pair. */
  pairMint?: string;
  pairSymbol?: string;
  poolAddress?: string;
  /** DefiLlama pool label, e.g. the Kamino market name ("SOL/BTC Market") or vault name. */
  poolMeta?: string | null;
  tvlUsd: number;
  apy: number; // headline APY %
  apyBase: number | null;
  apyReward: number | null;
  apyMean30d: number | null;
  rewardTokens: string[];
  ilRisk: boolean;
  url?: string;
  sources: Source[];
  /** Filled by the risk engine. */
  risk?: RiskAssessment;
  /** Filled by the engine for LPs: fee APR minus estimated impermanent loss. */
  netApyEstimate?: number | null;
  /** Adapter id that can execute this, if any. */
  adapterId?: string | null;
}

export type RiskLevel = "very-low" | "low" | "medium" | "high" | "very-high";

export interface RiskFactor {
  label: string;
  impact: number; // points added to risk (0..100 total scale)
  detail: string;
}

export interface RiskAssessment {
  score: number; // 0 (safe) .. 100 (very risky)
  level: RiskLevel;
  factors: RiskFactor[];
}

export interface TokenSecurity {
  mint: string;
  gtScore: number | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  isHoneypot: boolean | "unknown" | null;
  holdersCount: number | null;
  top10Pct: number | null;
  source: Source;
}
