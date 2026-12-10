// Agent tools. They are generic: adapters are discovered from the registry at runtime.

import type Anthropic from "@anthropic-ai/sdk";
import { ADAPTERS } from "@/lib/adapters/registry";
import { prepareDeposit } from "@/lib/adapters/build";
import type { BuiltTx, DepositOptions } from "@/lib/adapters/types";
import { getLiquidityEvents, getPoolsMulti, getTokenSecurity } from "@/lib/data/coingecko";
import { connection, isValidAddress } from "@/lib/data/wallet";
import { getTokensMulti } from "@/lib/data/coingecko";
import { analyzeLp } from "@/lib/engine/lp";
import { summarize } from "@/lib/engine/opportunities";
import { assessOpportunity, tokenFactors } from "@/lib/engine/risk";
import { getOpportunity, invalidateWallet, scanWallet } from "@/lib/engine/store";
import { getTokenContext } from "@/lib/engine/token-context";
import { getPositions, type TrackedTx } from "@/lib/engine/positions";
import type { Source } from "@/lib/types";

export interface ToolContext {
  /** Wallet being analyzed (connected or pasted). */
  wallet: string | null;
  /** True only when `wallet` is connected and can sign. */
  canSign: boolean;
  /** Collected citations for this turn. */
  sources: Source[];
  /** Transactions this browser signed through YieldMax (for PnL of tokens bought via swaps). */
  tracked: TrackedTx[];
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
      "Find where each holding can earn yield: lending, liquid staking, vaults and LP pools. Returns per holding a 'safer' pick (no impermanent loss) and a 'higherYield' pick, plus the next best options by rank. Each holding has many options (often 50-100); only the top few are returned unless you use 'search'. To check a specific option the user names (a protocol, pool or staking token such as INF, JitoSOL, Kamino, Meteora), pass 'search': it looks through all of that holding's options, not just the top ones.",
    input_schema: obj(
      {
        address: { type: "string", description: "Wallet address. Omit to use the current wallet." },
        token: { type: "string", description: "Only this holding: a token the wallet holds (symbol like USDC, or a mint). Not for searching options." },
        search: {
          type: "string",
          description: "Search all options by name, protocol or the token you'd end up holding, e.g. 'INF', 'jito', 'kamino'. Returns every match with its rank.",
        },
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
      "Build an unsigned transaction for an opportunity, using the matching adapter. The user reviews and signs it in their wallet; you never sign. Only works when the wallet is connected and the opportunity has a one-click adapter. Amount is in units of the token the user holds (inputSymbol). For Meteora DLMM pools, `shape`, `width` and `horizon_days` shape the position; the adapter backtests ranges and may pick a better pool of the same pair, and the preview says why.",
    input_schema: obj(
      {
        opportunity_id: { type: "string" },
        amount: { type: "number", description: "Amount of the held token to use, in token units (not USD)." },
        shape: {
          type: "string",
          enum: ["balanced", "one-sided"],
          description: "LP only. balanced (default): swap about half into the pair token and earn fees around the current price. one-sided: deposit only the held token beside the price, for users who want to sell into a rise or buy dips.",
        },
        width: { type: "string", enum: ["auto", "narrow", "default", "wide"], description: "LP only. auto (default) lets the backtest choose." },
        horizon_days: { type: "number", description: "LP only. How long the user plans to stay in, in days (default 7)." },
      },
      ["opportunity_id", "amount"],
    ),
  },
  {
    name: "get_positions",
    description:
      "The wallet's open yield positions and their PnL: every Kamino Lend position (found on-chain, with Kamino's own PnL, invested amount, borrows and loan-to-value), every Meteora DLMM position (value, unclaimed fees, range and whether it is in range) and tokens bought through YieldMax swaps such as liquid staking (value now versus simply keeping what was sent). Use for 'how are my positions doing', 'what have I earned', or after a deposit.",
    input_schema: obj({ address: { type: "string", description: "Wallet address. Omit to use the current wallet." } }, []),
  },
  {
    name: "get_token_context",
    description:
      "Fresh CoinGecko news for a token (or both tokens of an LP opportunity), each headline tagged as a scheduled high-impact event, exploit/depeg, delisting, listing or routine, plus the LP pool's on-chain buys/sells over 1h/6h/24h. Use when the user asks about news, sentiment or whether now is a good time, and to explain a news-based range adjustment. This is context, not a forecast: never predict price direction from it.",
    input_schema: obj(
      {
        opportunity_id: { type: "string", description: "An LP opportunity id: covers both tokens and the pool's order flow." },
        mint: { type: "string", description: "Or a single token mint." },
      },
      [],
    ),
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
      const q = typeof input.search === "string" ? input.search.trim().toLowerCase() : "";
      if (q) {
        return rows.map((r) => {
          const hits = r.opportunities
            .map((o, i) => ({ o, rank: i + 1 }))
            // Match at the start of a word, so "inf" finds "Sanctum Infinity · INF" but not "Marginfi".
            .filter(({ o }) => [o.name, o.protocol, o.depositSymbol, o.pairSymbol ?? ""].some((f) => wordStart(f, q)));
          return {
            holding: `${r.holding.amount} ${r.holding.symbol} ($${round(r.holding.valueUsd ?? 0)})`,
            search: q,
            totalOptions: r.opportunities.length,
            matches: hits.slice(0, Math.max(limit, 5)).map(({ o, rank }) => ({ rank, ...summarize(o) })),
            note: hits.length ? undefined : `No option for ${r.holding.symbol} matches "${q}" in DefiLlama or Meteora data.`,
          };
        });
      }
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
      const opportunityId = String(input.opportunity_id);
      const built = await prepareDeposit({
        opportunityId,
        owner: w,
        amount: Number(input.amount),
        options: {
          shape: input.shape as DepositOptions["shape"],
          width: input.width as DepositOptions["width"],
          horizonDays: typeof input.horizon_days === "number" ? input.horizon_days : undefined,
        },
      });
      ctx.prepared.push({ opportunityId, built });
      return {
        status: "prepared — waiting for the user to sign in their wallet",
        adapter: built.adapterId,
        transactionsToSign: built.steps,
        preview: built.preview,
      };
    }
    case "get_positions": {
      const w = needWallet(ctx, input.address);
      const p = await getPositions(w, w === ctx.wallet ? ctx.tracked : []);
      ctx.sources.push(...p.sources);
      return {
        wallet: w,
        totalValueUsd: round(p.totalValueUsd),
        totalPnlUsd: p.totalPnlUsd === null ? null : round(p.totalPnlUsd),
        kamino: p.kamino.map((k) => ({
          market: k.marketName,
          type: k.kind,
          deposits: k.deposits.map((d) => `${d.symbol} $${round(d.valueUsd)} earning ${d.supplyApy === null ? "?" : round(d.supplyApy)}%`),
          borrows: k.borrows.map((b) => `${b.symbol} $${round(b.valueUsd)} at ${b.borrowApy === null ? "?" : round(b.borrowApy)}%`),
          netValueUsd: round(k.netValueUsd),
          loanToValue: k.borrows.length ? `${round(k.loanToValue * 100)}% (liquidation at ${round(k.liquidationLtv * 100)}%)` : null,
          pnl: k.pnl
            ? { usd: round(k.pnl.usd), sol: k.pnl.sol, investedUsd: round(k.pnl.investedUsd), partial: k.pnl.partial }
            : "not available",
        })),
        meteora: p.meteora.map((m) => ({
          pair: `${m.x.symbol}-${m.y.symbol}`,
          holding: `${m.x.amount} ${m.x.symbol} + ${m.y.amount} ${m.y.symbol}`,
          valueUsd: m.valueUsd === null ? null : round(m.valueUsd),
          unclaimedFeesUsd: m.feesUsd === null ? null : round(m.feesUsd),
          range: `${m.lowerPrice} to ${m.upperPrice} ${m.y.symbol} per ${m.x.symbol} (${m.bins} bins)`,
          currentPrice: m.price,
          inRange: m.inRange ? "yes, earning fees" : "no: not earning fees until the price returns, or the user moves it on Meteora",
          manage: `https://app.meteora.ag/dlmm/${m.pool}`,
        })),
        boughtThroughYieldMax: p.tokens.map((t) => ({
          token: t.symbol,
          amount: t.amount,
          valueUsd: t.valueUsd === null ? null : round(t.valueUsd),
          sent: `${t.sent.amount} ${t.sent.symbol}`,
          worthNowIn: t.valueInSent === null ? null : `${t.valueInSent} ${t.sent.symbol}`,
          pnlVsKeeping: t.pnlInSent === null ? null : `${t.pnlInSent} ${t.sent.symbol} ($${round(t.pnlUsd ?? 0)})`,
          openedAt: t.openedAt,
        })),
        notes: p.notes,
      };
    }

    case "get_token_context": {
      let tokens: { mint: string; symbol: string }[];
      let pool: string | undefined;
      if (input.opportunity_id) {
        const w = needWallet(ctx);
        const found = await getOpportunity(w, String(input.opportunity_id));
        if (!found) throw new Error("Unknown opportunity id. Call find_opportunities first.");
        const o = found.opp;
        tokens = [{ mint: o.depositMint || o.inputMint, symbol: o.depositSymbol || o.inputSymbol }];
        if (o.pairMint) tokens.push({ mint: o.pairMint, symbol: o.pairSymbol ?? "pair token" });
        pool = o.poolAddress;
      } else if (typeof input.mint === "string" && isValidAddress(input.mint)) {
        const { tokens: t } = await getTokensMulti([input.mint]);
        tokens = [{ mint: input.mint, symbol: t.get(input.mint)?.symbol ?? input.mint.slice(0, 4) }];
      } else throw new Error("Give an opportunity_id or a token mint.");
      const c = await getTokenContext(tokens, pool);
      ctx.sources.push(...c.sources);
      return {
        verdict: c.verdict,
        meaning: { block: "a fresh exploit, depeg or delisting: YieldMax refuses LP deposits", widen: "a scheduled high-impact event: LP ranges are widened one step", none: "no news-based adjustment" }[c.verdict],
        notes: c.notes,
        headlines: c.tokens.flatMap((t) => t.headlines.map((h) => ({ token: t.symbol, title: h.title, source: h.source, hoursAgo: h.hoursAgo, type: h.type, aboutToken: h.aboutToken, why: h.why }))),
        flow: c.flow,
      };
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

function wordStart(field: string, q: string): boolean {
  const f = field.toLowerCase();
  let i = f.indexOf(q);
  while (i !== -1) {
    if (i === 0 || !/[a-z0-9]/.test(f[i - 1])) return true;
    i = f.indexOf(q, i + 1);
  }
  return false;
}
