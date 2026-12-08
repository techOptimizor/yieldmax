// Agent tools. They are generic: adapters are discovered from the registry at runtime.

import type Anthropic from "@anthropic-ai/sdk";
import { ADAPTERS, adapterFor } from "@/lib/adapters/registry";
import type { BuiltTx } from "@/lib/adapters/types";
import { config } from "@/lib/config";
import { getLiquidityEvents, getPoolsMulti, getTokenSecurity } from "@/lib/data/coingecko";
import { connection, isValidAddress } from "@/lib/data/wallet";
import { getTokensMulti } from "@/lib/data/coingecko";
import { analyzeLp } from "@/lib/engine/lp";
import { summarize } from "@/lib/engine/opportunities";
import { assessOpportunity, tokenFactors } from "@/lib/engine/risk";
import { getOpportunity, invalidateWallet, scanWallet } from "@/lib/engine/store";
import type { Source } from "@/lib/types";

export interface ToolContext {
  /** Wallet being analyzed (connected or pasted). */
  wallet: string | null;
  /** True only when `wallet` is connected and can sign. */
  canSign: boolean;
  /** Collected citations for this turn. */
  sources: Source[];
  /** Transactions prepared this turn, sent to the UI for signing. */
  prepared: { opportunityId: string; built: BuiltTx }[];
}

const obj = (properties: Record<string, unknown>, required: string[]) => ({
  type: "object" as const,
  properties,
  required,
  additionalProperties: false,
});

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "get_holdings",
    description:
      "Read the wallet's token holdings with USD values (Solana RPC balances priced by CoinGecko). Use the wallet in context unless the user gives another address.",
    input_schema: obj({ address: { type: "string", description: "Solana wallet address. Omit to use the current wallet." } }, []),
  },
  {
    name: "find_opportunities",
    description:
      "Find where each holding can earn yield: lending, liquid staking, vaults and LP pools. Returns per holding a 'safer' pick (no impermanent loss) and a 'higherYield' pick, plus the next best options. Optionally filter to one token symbol or mint.",
    input_schema: obj(
      {
        address: { type: "string", description: "Wallet address. Omit to use the current wallet." },
        token: { type: "string", description: "Only this token (symbol like USDC or a mint address)." },
        limit: { type: "integer", description: "How many extra options per holding (default 3, max 10)." },
      },
      [],
    ),
  },
  {
    name: "explain_opportunity",
    description:
      "Deep dive into one opportunity by id: yield breakdown, full risk assessment from CoinGecko token security data, and for LP pools CoinGecko pool market data, liquidity add/remove flows, and an impermanent-loss estimate with net APR.",
    input_schema: obj({ opportunity_id: { type: "string" } }, ["opportunity_id"]),
    strict: true,
  },
  {
    name: "assess_token_risk",
    description: "CoinGecko security and holder data for any Solana token mint: GT score, mint/freeze authority, honeypot flag, holder concentration.",
    input_schema: obj({ mint: { type: "string" } }, ["mint"]),
    strict: true,
  },
  {
    name: "list_adapters",
    description: "List the protocols YieldMax can execute one-click transactions for, and what each can do.",
    input_schema: obj({}, []),
    strict: true,
  },
  {
    name: "prepare_deposit",
    description:
      "Build an unsigned transaction for an opportunity, using the matching adapter. The user reviews and signs it in their wallet; you never sign. Only works when the wallet is connected and the opportunity has a one-click adapter. Amount is in units of the token the user holds (inputSymbol).",
    input_schema: obj(
      {
        opportunity_id: { type: "string" },
        amount: { type: "number", description: "Amount of the held token to use, in token units (not USD)." },
      },
      ["opportunity_id", "amount"],
    ),
    strict: true,
  },
  {
    name: "check_transaction",
    description:
      "Look up a transaction signature on Solana: whether it succeeded or failed, the network fee, and how the current wallet's SOL and token balances changed. Also clears the cached holdings so the next get_holdings is fresh.",
    input_schema: obj({ signature: { type: "string" } }, ["signature"]),
    strict: true,
  },
];

type Input = Record<string, unknown>;

function needWallet(ctx: ToolContext, addr?: unknown): string {
  const w = (typeof addr === "string" && addr) || ctx.wallet;
  if (!w) throw new Error("No wallet. Ask the user to connect a wallet or paste an address.");
  if (!isValidAddress(w)) throw new Error(`Not a valid Solana address: ${w}`);
  return w;
}

export async function runTool(name: string, input: Input, ctx: ToolContext): Promise<unknown> {
  switch (name) {
    case "get_holdings": {
      const w = needWallet(ctx, input.address);
      const entry = await scanWallet(w);
      ctx.sources.push(...entry.sources.filter((s) => s.provider !== "DefiLlama" && s.provider !== "Meteora"));
      const total = entry.holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0);
      return {
        wallet: w,
        totalUsd: round(total),
        holdings: entry.holdings.map((h) => ({
          symbol: h.symbol,
          mint: h.mint,
          amount: h.amount,
          priceUsd: h.priceUsd,
          valueUsd: h.valueUsd === null ? null : round(h.valueUsd),
          change24hPct: h.priceChange24h === null ? null : round(h.priceChange24h),
        })),
      };
    }

    case "find_opportunities": {
      const w = needWallet(ctx, input.address);
      const entry = await scanWallet(w);
      ctx.sources.push(...entry.sources);
      const limit = Math.min(10, Math.max(0, Number(input.limit ?? 3)));
      const tok = typeof input.token === "string" ? input.token.toLowerCase() : null;
      const rows = entry.results.filter((r) => !tok || r.holding.symbol.toLowerCase() === tok || r.holding.mint.toLowerCase() === tok);
      return rows.map((r) => {
        const picked = new Set([r.picks.safer?.id, r.picks.higherYield?.id]);
        return {
          holding: `${r.holding.amount} ${r.holding.symbol} ($${round(r.holding.valueUsd ?? 0)})`,
          mint: r.holding.mint,
          totalOptions: r.opportunities.length,
          safer: r.picks.safer ? summarize(r.picks.safer) : null,
          higherYield: r.picks.higherYield ? summarize(r.picks.higherYield) : null,
          more: r.opportunities.filter((o) => !picked.has(o.id)).slice(0, limit).map(summarize),
        };
      });
    }

    case "explain_opportunity": {
      const w = needWallet(ctx);
      const found = await getOpportunity(w, String(input.opportunity_id));
      if (!found) throw new Error("Unknown opportunity id. Call find_opportunities first.");
      const { opp } = found;
      ctx.sources.push(...opp.sources);
      const { risk, sources } = await assessOpportunity(opp);
      opp.risk = risk;
      ctx.sources.push(...sources);

      let pool: unknown = null;
      let lp: unknown = null;
      let liquidity: unknown = null;
      if (opp.kind === "lp" && opp.poolAddress) {
        const [pm, la, le] = await Promise.all([
          getPoolsMulti([opp.poolAddress]).catch(() => null),
          analyzeLp(opp.poolAddress, opp.apyBase ?? opp.apy, { concentrated: opp.protocol === "meteora-dlmm" }).catch((e) => ({ error: String(e.message ?? e) })),
          getLiquidityEvents(opp.poolAddress),
        ]);
        if (pm) {
          ctx.sources.push(...pm.sources);
          pool = pm.pools.get(opp.poolAddress) ?? null;
        }
        if (la && !("error" in la)) {
          ctx.sources.push(la.source);
          opp.netApyEstimate = la.netAprEstimatePct;
          lp = { ...la, source: undefined };
        } else lp = la;
        if (le) {
          ctx.sources.push(le.source);
          liquidity = { addedUsd: round(le.addedUsd), removedUsd: round(le.removedUsd), events: le.events };
        } else liquidity = "Liquidity events not available on this API plan.";
      }
      return {
        ...summarize(opp),
        risk: { score: risk.score, level: risk.level, factors: risk.factors },
        rewardTokens: opp.rewardTokens,
        poolAddress: opp.poolAddress ?? null,
        poolMarket: pool,
        liquidityFlows: liquidity,
        impermanentLoss: lp,
        sources: opp.sources.map((s) => `${s.provider} ${s.endpoint}`),
      };
    }

    case "assess_token_risk": {
      const sec = await getTokenSecurity(String(input.mint));
      ctx.sources.push(sec.source);
      return { ...sec, source: undefined, flags: tokenFactors(sec, "token") };
    }

    case "list_adapters":
      return ADAPTERS.map((a) => ({ id: a.id, kind: a.kind, description: a.description }));

    case "prepare_deposit": {
      const w = needWallet(ctx);
      if (!ctx.canSign) throw new Error("This wallet is view-only (pasted address). Ask the user to connect it to deposit.");
      const found = await getOpportunity(w, String(input.opportunity_id));
      if (!found) throw new Error("Unknown opportunity id. Call find_opportunities first.");
      const { opp, holding } = found;
      const adapter = adapterFor(opp);
      if (!adapter) throw new Error(`No one-click adapter for ${opp.protocol}. Give the user the link instead: ${opp.url ?? "n/a"}`);
      const amount = Number(input.amount);
      if (!(amount > 0)) throw new Error("Amount must be positive.");
      if (amount > holding.amount) throw new Error(`Wallet only holds ${holding.amount} ${holding.symbol}.`);
      const usd = (holding.priceUsd ?? 0) * amount;
      if (usd > config.maxDepositUsd) throw new Error(`Amount is $${round(usd)}, above the $${config.maxDepositUsd} safety limit.`);
      if (holding.symbol === "SOL" && holding.amount - amount < 0.01)
        throw new Error("Leave at least 0.01 SOL for transaction fees.");
      const built = await adapter.buildDeposit({ opportunity: opp, owner: w, amount, inputDecimals: holding.decimals });
      ctx.prepared.push({ opportunityId: opp.id, built });
      return { status: "prepared — waiting for the user to sign in their wallet", adapter: adapter.id, preview: built.preview };
    }
    case "check_transaction": {
      const sig = String(input.signature).trim();
      if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) throw new Error("That doesn't look like a Solana transaction signature.");
      const tx = await connection().getParsedTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
      ctx.sources.push({ provider: "Solana RPC", endpoint: "getTransaction", fetchedAt: new Date().toISOString() });
      if (!tx) return { signature: sig, status: "not found yet — it may still be confirming, or it was never sent", solscan: `https://solscan.io/tx/${sig}` };
      const meta = tx.meta;
      const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58());
      const owner = ctx.wallet && keys.includes(ctx.wallet) ? ctx.wallet : keys[0];
      const oi = keys.indexOf(owner);
      const solChange = meta ? (meta.postBalances[oi] - meta.preBalances[oi]) / 1e9 : null;
      const deltas = new Map<string, number>();
      for (const b of meta?.preTokenBalances ?? []) if (b.owner === owner) deltas.set(b.mint, (deltas.get(b.mint) ?? 0) - (b.uiTokenAmount.uiAmount ?? 0));
      for (const b of meta?.postTokenBalances ?? []) if (b.owner === owner) deltas.set(b.mint, (deltas.get(b.mint) ?? 0) + (b.uiTokenAmount.uiAmount ?? 0));
      const mints = [...deltas.keys()];
      const names = mints.length ? (await getTokensMulti(mints).catch(() => null))?.tokens : null;
      invalidateWallet(owner);
      return {
        signature: sig,
        status: meta?.err ? "failed" : "success",
        error: meta?.err ?? null,
        wallet: owner,
        networkFeeSol: meta ? meta.fee / 1e9 : null,
        solChange,
        tokenChanges: mints
          .map((m) => ({ mint: m, symbol: names?.get(m)?.symbol ?? null, change: deltas.get(m)! }))
          .filter((t) => Math.abs(t.change) > 0),
        blockTime: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null,
        solscan: `https://solscan.io/tx/${sig}`,
      };
    }
  }
  throw new Error(`Unknown tool ${name}`);
}

const round = (n: number) => Math.round(n * 100) / 100;
