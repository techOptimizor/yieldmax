// Adapter contract. Adding a protocol = one file implementing Adapter + one line in registry.ts.
// The agent's tools are generic and read the registry, so new adapters need no prompt or tool changes.

import type { Opportunity } from "@/lib/types";

export interface DepositParams {
  opportunity: Opportunity;
  owner: string; // user's wallet address (signer)
  /** Amount of opportunity.inputMint to use, in UI units. */
  amount: number;
  inputDecimals: number;
  slippageBps?: number;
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

export interface BuiltTx {
  adapterId: string;
  /** base64-encoded unsigned VersionedTransaction(s), signed in order by the user's wallet. */
  transactions: string[];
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
}
