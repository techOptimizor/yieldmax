// Adapter contract. Adding a protocol = one file implementing Adapter + one line in registry.ts.
// The agent's tools are generic and read the registry, so new adapters need no prompt or tool changes.
//
// Two phases:
// - buildDeposit(): when the agent prepares a deposit. Produces the preview the user reads (and, for simple
//   adapters, the transactions themselves).
// - buildStep(): when the user presses Sign. Builds each transaction fresh, so quotes and blockhashes are seconds
//   old, and a later step can depend on what an earlier one actually did (e.g. a swap before an LP deposit).

import type { Opportunity } from "@/lib/types";

/** Choices for LP deposits. Other adapters ignore them. */
export interface DepositOptions {
  /** "balanced" swaps about half into the pair token and deposits both around the price; "one-sided" deposits only the held token. */
  shape?: "balanced" | "one-sided";
  /** Range width; "auto" lets the backtest choose. */
  width?: "auto" | "narrow" | "default" | "wide";
  /** How long the user plans to stay in, in days. Longer favours wider ranges. */
  horizonDays?: number;
  /**
   * Filled by the adapter at preview time and replayed at sign time, so the user signs exactly the plan they read.
   * Offsets are relative to the pool's active bin at sign time.
   */
  plan?: Record<string, unknown>;
}

export interface DepositParams {
  opportunity: Opportunity;
  owner: string; // user's wallet address (signer)
  /** Amount of opportunity.inputMint to use, in UI units. */
  amount: number;
  inputDecimals: number;
  slippageBps?: number;
  options?: DepositOptions;
}

export interface TxPreview {
  summary: string; // one-line human description
  steps: string[]; // what the transaction does, in order
  sends: { symbol: string; amount: number; mint?: string }[];
  /** Mint the user ends up holding, when the result is a plain token (swaps). */
  receivesMint?: string;
  receivesEstimate: { symbol: string; amount: number | null }[];
  warnings: string[];
}

/** What the sign card sends back to /api/build to get each transaction fresh. */
export interface BuildRequest {
  opportunityId: string;
  owner: string;
  amount: number;
  options?: DepositOptions;
}

export interface BuiltTx {
  adapterId: string;
  /** base64 VersionedTransaction(s) built at preview time. The sign card rebuilds them fresh via /api/build. */
  transactions: string[];
  /** Number of transactions the user will sign, in order. */
  steps: number;
  /** Set by the tool layer; lets the sign card rebuild each step at sign time. */
  request?: BuildRequest;
  preview: TxPreview;
}

export interface Adapter {
  id: string;
  name: string;
  kind: "swap" | "lend" | "stake" | "lp";
  /** Shown to the agent automatically. Say what it can do and its limits. */
  description: string;
  /** Optional: load lookup data (e.g. market lists) before matches() runs. Failures leave the adapter unmatched. */
  warm?(): Promise<void>;
  /** Can this adapter execute the opportunity? Must be synchronous; use warm() for data. */
  matches(opp: Opportunity): boolean;
  buildDeposit(p: DepositParams): Promise<BuiltTx>;
  /** Optional: build one step at sign time. Defaults to buildDeposit(p).transactions[step]. */
  buildStep?(p: DepositParams, step: number): Promise<string>;
}
