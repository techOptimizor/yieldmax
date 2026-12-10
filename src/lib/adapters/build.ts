// One path for every deposit: validate it, then build the preview (agent) or a fresh step (sign card).

import { config, MINTS } from "@/lib/config";
import { isValidAddress } from "@/lib/data/wallet";
import { getOpportunity } from "@/lib/engine/store";
import { adapterFor } from "./registry";
import type { Adapter, BuildRequest, BuiltTx, DepositOptions, DepositParams } from "./types";

const round = (n: number) => Math.round(n * 100) / 100;

async function resolve(req: BuildRequest): Promise<{ adapter: Adapter; params: DepositParams }> {
  if (!isValidAddress(req.owner)) throw new Error("Not a valid wallet address.");
  const found = await getOpportunity(req.owner, req.opportunityId);
  if (!found) throw new Error("Unknown opportunity id. Call find_opportunities first.");
  const { opp, holding } = found;
  const adapter = adapterFor(opp);
  if (!adapter) throw new Error(`No one-click adapter for ${opp.protocol}. Give the user the link instead: ${opp.url ?? "n/a"}`);
  const amount = Number(req.amount);
  if (!(amount > 0)) throw new Error("Amount must be positive.");
  if (amount > holding.amount) throw new Error(`Wallet only holds ${holding.amount} ${holding.symbol}.`);
  const usd = (holding.priceUsd ?? 0) * amount;
  if (usd > config.maxDepositUsd) throw new Error(`Amount is $${round(usd)}, above the $${config.maxDepositUsd} safety limit.`);
  if (holding.mint === MINTS.SOL && holding.amount - amount < 0.01) throw new Error("Leave at least 0.01 SOL for transaction fees.");
  return {
    adapter,
    params: { opportunity: opp, owner: req.owner, amount, inputDecimals: holding.decimals, options: sanitize(req.options) },
  };
}

function sanitize(o: DepositOptions | undefined): DepositOptions {
  if (!o) return {};
  return {
    shape: o.shape === "one-sided" || o.shape === "balanced" ? o.shape : undefined,
    width: ["auto", "narrow", "default", "wide"].includes(o.width ?? "") ? o.width : undefined,
    horizonDays: typeof o.horizonDays === "number" && o.horizonDays > 0 ? Math.min(o.horizonDays, 90) : undefined,
    plan: o.plan && typeof o.plan === "object" ? o.plan : undefined,
  };
}

/** Agent: build the preview. The returned request carries any plan the adapter fixed, for sign time. */
export async function prepareDeposit(req: BuildRequest): Promise<BuiltTx> {
  const { adapter, params } = await resolve(req);
  const built = await adapter.buildDeposit(params);
  return { ...built, request: { ...req, options: { ...params.options, ...built.request?.options } } };
}

/** Sign card: build one step fresh, right before the wallet signs it. */
export async function buildStep(req: BuildRequest, step: number): Promise<string> {
  const { adapter, params } = await resolve(req);
  if (adapter.buildStep) return adapter.buildStep(params, step);
  const built = await adapter.buildDeposit(params);
  const tx = built.transactions[step];
  if (!tx) throw new Error(`This deposit has no step ${step + 1}.`);
  return tx;
}
