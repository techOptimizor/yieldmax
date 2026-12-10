// Meteora DLMM adapter: opens a new liquidity position with a backtested range.
//
// Preview (agent): compares every Meteora pool of the same pair, backtests widths and shapes on each pool's own
// CoinGecko candles, applies the news guardrail, and fixes a plan (pool, side, bin offsets, shape).
// Sign time (sign card): builds each step fresh. Balanced = 2 transactions (Jupiter swap of half, then the position);
// one-sided = 1 transaction. The position account is a new keypair: the server signs for it, then the user's wallet
// signs as fee payer and owner. Withdrawing and claiming fees happen on Meteora (we link out).

import { ComputeBudgetProgram, Keypair, LAMPORTS_PER_SOL, PublicKey, VersionedTransaction } from "@solana/web3.js";
import BN from "bn.js";
import { MINTS } from "@/lib/config";
import { liquidityProfile, pairCandles, poolState, StrategyType, type PoolState } from "@/lib/data/dlmm";
import { getMeteoraPoolsForMint, type MeteoraPool } from "@/lib/data/meteora";
import { connection } from "@/lib/data/wallet";
import { chooseRange, priceAtOffset, type RangeChoice, type RangeMode, type Shape } from "@/lib/engine/dlmm-range";
import { getPoolFlow } from "@/lib/data/coingecko";
import { describeFlow, getTokenContext } from "@/lib/engine/token-context";
import type { Opportunity } from "@/lib/types";
import { buildSwapTx, checkQuoteAgainstMarket, getQuote } from "./jupiter-swap";
import type { Adapter, BuiltTx, DepositParams } from "./types";

const POSITION_RENT_SOL = 0.05740608; // refunded when the position is closed
const BIN_ARRAY_RENT_SOL = 0.07143744; // per new bin array; becomes part of the pool, not refunded
const FEE_BUFFER_SOL = 0.01;
const MIN_POOL_TVL = 20_000;
const MAX_POOLS_COMPARED = 4;
/** A pool we'd switch to must trade most hours and pay real fees; otherwise its backtest rests on a few trades. */
const MIN_ACTIVE_HOURS_PCT = 70;
const MIN_FEES_24H_USD = 25;
const PRIORITY_MICROLAMPORTS = 100_000;
const SLIPPAGE_PCT = 1;

interface Plan {
  pool: string;
  mode: RangeMode;
  shape: Shape;
  minOffset: number;
  maxOffset: number;
  /** Fraction of the held amount swapped into the pair token first (balanced only). */
  swapFraction: number;
}

const STRATEGY: Record<Shape, (typeof StrategyType)[keyof typeof StrategyType]> = { spot: StrategyType.Spot, curve: StrategyType.Curve, bidask: StrategyType.BidAsk };

const poolLabel = (m: MeteoraPool) => `${m.name} (bin ${m.binStep}, ${m.baseFeePct}% fee)`;
const fmt = (n: number, d = 4) => n.toLocaleString("en-US", { maximumFractionDigits: d });
const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(0)}%`;

function samePair(p: MeteoraPool, a: string, b: string) {
  return (p.mintX === a && p.mintY === b) || (p.mintX === b && p.mintY === a);
}

function modeFor(shape: "balanced" | "one-sided" | undefined, heldIsX: boolean): RangeMode {
  if (shape !== "one-sided") return "balanced";
  return heldIsX ? "x-only" : "y-only";
}

interface Evaluated {
  meta: MeteoraPool;
  state: PoolState;
  choice: RangeChoice;
  activeHoursPct: number;
  xUsd: number;
  yUsd: number;
}

async function evaluate(meta: MeteoraPool, heldMint: string, p: DepositParams, widen: boolean): Promise<Evaluated> {
  const state = await poolState(meta.address);
  const pc = await pairCandles(meta.address, state.mintX);
  const profile = await liquidityProfile(state, pc.yUsd);
  const heldIsX = state.mintX === heldMint;
  const heldUsd = heldIsX ? pc.xUsd : pc.yUsd;
  const choice = chooseRange({
    candles: pc.candles,
    binStep: state.binStep,
    feeRate: meta.baseFeePct / 100,
    profile,
    depositUsd: Math.max(1, p.amount * heldUsd),
    horizonHours: (p.options?.horizonDays ?? 7) * 24,
    mode: modeFor(p.options?.shape, heldIsX),
    width: p.options?.width ?? "auto",
    widen,
  });
  return { meta, state, choice, activeHoursPct: pc.activeHoursPct, xUsd: pc.xUsd, yUsd: pc.yUsd };
}

/** Raw balance of a token in the wallet (lamports for SOL). */
async function rawBalance(owner: string, mint: string): Promise<bigint> {
  const conn = connection();
  const pk = new PublicKey(owner);
  if (mint === MINTS.SOL) return BigInt(await conn.getBalance(pk, "confirmed"));
  const res = await conn.getParsedTokenAccountsByOwner(pk, { mint: new PublicKey(mint) }, "confirmed");
  return res.value.reduce((s, a) => s + BigInt(a.account.data.parsed.info.tokenAmount.amount as string), BigInt(0));
}

function readPlan(raw: unknown): Plan {
  const p = raw as Partial<Plan> | undefined;
  if (!p || typeof p.pool !== "string") throw new Error("This deposit has no range plan. Ask the agent to prepare it again.");
  const okShape = p.shape === "spot" || p.shape === "curve" || p.shape === "bidask";
  const okMode = p.mode === "balanced" || p.mode === "x-only" || p.mode === "y-only";
  const minO = Number(p.minOffset), maxO = Number(p.maxOffset);
  if (!okShape || !okMode || !Number.isInteger(minO) || !Number.isInteger(maxO) || maxO < minO || maxO - minO + 1 > 69 || Math.abs(minO) > 69 || Math.abs(maxO) > 69)
    throw new Error("The range plan is invalid. Ask the agent to prepare the deposit again.");
  const swapFraction = p.mode === "balanced" ? 0.5 : 0;
  return { pool: p.pool, mode: p.mode!, shape: p.shape!, minOffset: minO, maxOffset: maxO, swapFraction };
}

/** Build the position transaction, signed by its new keypair; the user's wallet adds the fee payer signature. */
async function positionTx(state: PoolState, plan: Plan, owner: string, xRaw: bigint, yRaw: bigint): Promise<string> {
  const user = new PublicKey(owner);
  const kp = Keypair.generate();
  const tx = await state.pool.initializePositionAndAddLiquidityByStrategy({
    positionPubKey: kp.publicKey,
    user,
    totalXAmount: new BN(xRaw.toString()),
    totalYAmount: new BN(yRaw.toString()),
    strategy: {
      minBinId: state.activeBin + plan.minOffset,
      maxBinId: state.activeBin + plan.maxOffset,
      strategyType: STRATEGY[plan.shape],
      ...(plan.mode === "x-only" ? { singleSidedX: true } : {}),
    },
    slippage: SLIPPAGE_PCT,
  });
  const hasPrice = tx.instructions.some(
    (ix) => ix.programId.equals(ComputeBudgetProgram.programId) && ix.data[0] === 3, // SetComputeUnitPrice
  );
  if (!hasPrice) tx.instructions.unshift(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY_MICROLAMPORTS }));
  tx.feePayer = user;
  const v = new VersionedTransaction(tx.compileMessage());
  v.sign([kp]);
  return Buffer.from(v.serialize()).toString("base64");
}

export const meteoraDlmm: Adapter = {
  id: "meteora-dlmm",
  name: "Meteora DLMM",
  kind: "lp",
  description:
    "Opens a Meteora DLMM liquidity position with a range chosen by backtest: it replays each pool of the pair against 3 weeks of its own CoinGecko hourly candles and the real per-bin liquidity of other LPs, and picks the pool, width and shape with the best fees minus loss versus holding (guardrails: time in range, worst week). Fresh CoinGecko news widens the range for scheduled high-impact events and refuses on exploits, depegs or delistings. Balanced = swap half via Jupiter, then deposit both (2 signatures); one-sided = deposit only the held token beside the price (1 signature). Costs ~0.057 SOL refundable position rent, plus ~0.071 SOL per new bin array if the range reaches unused price levels (not refundable). Closing and claiming fees happen on Meteora's site.",
  matches(opp: Opportunity) {
    return opp.protocol === "meteora-dlmm" && opp.kind === "lp" && !!opp.poolAddress && !!opp.pairMint && !opp.needsSwap;
  },

  async buildDeposit(p: DepositParams): Promise<BuiltTx> {
    const opp = p.opportunity;
    const held = opp.inputMint;
    const pair = opp.pairMint!;

    // 1. News guardrail first: no point backtesting a pool we'd refuse.
    const ctx = await getTokenContext(
      [
        { mint: held, symbol: opp.inputSymbol },
        { mint: pair, symbol: opp.pairSymbol ?? "pair token" },
      ],
      opp.poolAddress,
    );
    if (ctx.verdict === "block")
      throw new Error(`Refused for now: ${ctx.notes.find((n) => !n.startsWith("No ")) ?? "a recent exploit, depeg or delisting headline"}. Liquidity next to that risk can lose much more than fees earn. Ask again once it's resolved.`);

    // 2. Every sizeable pool of the same pair is a candidate; the requested one always is.
    const { pools } = await getMeteoraPoolsForMint(held, 20);
    const siblings = pools
      .filter((x) => samePair(x, held, pair) && !x.isBlacklisted && x.tvlUsd >= MIN_POOL_TVL)
      .sort((a, b) => b.tvlUsd - a.tvlUsd);
    const requested = siblings.find((x) => x.address === opp.poolAddress) ?? pools.find((x) => x.address === opp.poolAddress);
    if (!requested) throw new Error("Couldn't load this pool from Meteora. Try again in a minute.");
    const candidates = [requested, ...siblings.filter((x) => x.address !== requested.address)].slice(0, MAX_POOLS_COMPARED);
    const settled = await Promise.allSettled(candidates.map((m) => evaluate(m, held, p, ctx.verdict === "widen")));
    const evaluated = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const mine = evaluated.find((e) => e.meta.address === requested.address);
    if (!evaluated.length) {
      const why = settled.find((r): r is PromiseRejectedResult => r.status === "rejected")?.reason;
      throw new Error(`Couldn't backtest this pool: ${why instanceof Error ? why.message : "price history unavailable"}.`);
    }
    const liquid = (e: Evaluated) => e.activeHoursPct >= MIN_ACTIVE_HOURS_PCT && e.meta.fees24hUsd >= MIN_FEES_24H_USD;
    const ranked = evaluated
      .filter((e) => e === mine || liquid(e))
      .sort(
      (a, b) => Number(b.choice.best.passes) - Number(a.choice.best.passes) || b.choice.best.stats.netApr - a.choice.best.stats.netApr,
    );
    const chosen = ranked[0] ?? evaluated[0];
    const { state, choice, meta } = chosen;
    const best = choice.best;
    const heldIsX = state.mintX === held;
    const symX = heldIsX ? opp.inputSymbol : (opp.pairSymbol ?? "X");
    const symY = heldIsX ? (opp.pairSymbol ?? "Y") : opp.inputSymbol;
    const plan: Plan = {
      pool: meta.address,
      mode: modeFor(p.options?.shape, heldIsX),
      shape: best.shape,
      minOffset: best.minOffset,
      maxOffset: best.maxOffset,
      swapFraction: p.options?.shape === "one-sided" ? 0 : 0.5,
    };

    // 3. Rent and SOL check.
    const quote = await state.pool.quoteCreatePosition({
      strategy: {
        minBinId: state.activeBin + plan.minOffset,
        maxBinId: state.activeBin + plan.maxOffset,
        strategyType: STRATEGY[plan.shape],
      },
    });
    const binArrayRent = quote.binArrayCost + quote.bitmapExtensionCost;
    const rent = POSITION_RENT_SOL + binArrayRent;
    const solLamports = await connection().getBalance(new PublicKey(p.owner), "confirmed");
    const solUsedByDeposit = held === MINTS.SOL ? p.amount : 0;
    const solLeft = solLamports / LAMPORTS_PER_SOL - solUsedByDeposit;
    if (solLeft < rent + FEE_BUFFER_SOL)
      throw new Error(
        `Not enough SOL for this position: it needs about ${fmt(rent + FEE_BUFFER_SOL, 3)} SOL for rent and fees${solUsedByDeposit ? ` on top of the ${fmt(solUsedByDeposit)} SOL deposited` : ""}, and the wallet would have ${fmt(Math.max(0, solLeft), 4)} SOL. ${held === MINTS.SOL ? "Deposit less SOL or add SOL." : "Add SOL to the wallet."}`,
      );

    // 4. Preview.
    const lo = priceAtOffset(state.price, state.binStep, best.minOffset);
    const hi = priceAtOffset(state.price, state.binStep, best.maxOffset);
    const priceTxt = (x: number) => `${fmt(x, x < 1 ? 6 : 2)} ${symY}`;
    const st = best.stats;
    const days = Math.round(choice.horizonHours / 24);
    const shapeName = { spot: "even (Spot)", curve: "concentrated near the price (Curve)", bidask: "weighted to the edges (Bid-Ask)" }[best.shape];
    const sideTxt =
      plan.mode === "balanced"
        ? `around the current price`
        : plan.mode === "x-only"
          ? `above the current price: your ${symX} sells gradually if the price rises`
          : `below the current price: your ${symY} buys ${symX} gradually if the price falls`;
    const half = p.amount * plan.swapFraction;
    const steps: string[] = [];
    if (plan.swapFraction > 0) steps.push(`Swap ${fmt(half)} ${opp.inputSymbol} to ${opp.pairSymbol} on Jupiter (signature 1 of 2).`);
    steps.push(
      `Open a Meteora position in ${poolLabel(meta)}: ${best.bins} bins from ${priceTxt(lo)} to ${priceTxt(hi)} per ${symX}, ${sideTxt}. Liquidity is spread ${shapeName}.${plan.swapFraction > 0 ? " (signature 2 of 2)" : ""}`,
    );
    steps.push(`Why this range: over the last ${Math.round(choice.historyHours / 24)} days, ${choice.windows} replayed ${days}-day holds averaged ${pct(st.feeApr)} a year in fees and ${pct(st.vsHoldApr)} versus just holding, net ${pct(st.netApr)}. The price was in range ${st.inRangePct.toFixed(0)}% of the time; ${st.worstWeekPct >= 0 ? `even the worst 10% of ${days}-day periods came out ahead` : st.worstWeekPct > -0.05 ? `the worst 10% of ${days}-day periods about broke even` : `the worst 10% of ${days}-day periods lost ${Math.abs(st.worstWeekPct).toFixed(1)}% or more`}.`);
    if (chosen !== mine && mine)
      steps.push(
        `Chose this pool over the one you picked (${poolLabel(mine.meta)}): the same backtest gives that pool ${pct(mine.choice.best.stats.netApr)} net${mine.choice.best.passes ? "" : " and it fails the guardrails"}.`,
      );

    const warnings: string[] = [];
    if (!liquid(chosen))
      warnings.push(
        `Thin trading: this pool traded in only ${chosen.activeHoursPct.toFixed(0)}% of hours (${fmt(meta.fees24hUsd, 0)} USD of fees in the last day), so the backtest rests on few trades.`,
      );
    warnings.push(
      `Rent: about ${fmt(POSITION_RENT_SOL, 4)} SOL for the position account, returned when you close it on Meteora.${binArrayRent > 0 ? ` Plus ${fmt(binArrayRent, 4)} SOL to create price-bin storage this range needs; that becomes part of the pool and isn't returned.` : ""}`,
    );
    if (st.netApr < 0) warnings.push(`The backtest lost money on net (${pct(st.netApr)} a year): fees didn't cover the loss versus holding in this market.`);
    if (!best.passes) warnings.push(...choice.notes.filter((n) => n.startsWith("No range")));
    warnings.push(...choice.notes.filter((n) => !n.startsWith("No range")));
    for (const n of ctx.notes) if (ctx.verdict === "widen" || !n.startsWith("No ")) warnings.push(`News: ${n}`);
    const flow = describeFlow(meta.address === opp.poolAddress ? ctx.flow : ((await getPoolFlow(meta.address).catch(() => null))?.flow ?? null), symX);
    if (flow) warnings.push(flow);
    warnings.push(
      `Backtests describe the last ${Math.round(choice.historyHours / 24)} days, not the future. If the price leaves the range you stop earning fees and hold only one token. Close or move the position on Meteora: app.meteora.ag/dlmm/${meta.address}`,
    );

    return {
      adapterId: "meteora-dlmm",
      transactions: [],
      steps: plan.swapFraction > 0 ? 2 : 1,
      request: { opportunityId: opp.id, owner: p.owner, amount: p.amount, options: { ...p.options, plan: { ...plan } } },
      preview: {
        summary: `Provide ${fmt(p.amount)} ${opp.inputSymbol} as liquidity in Meteora ${poolLabel(meta)}, ${best.bins} bins ${priceTxt(lo)}–${priceTxt(hi)}`,
        steps,
        sends: [{ symbol: opp.inputSymbol, amount: p.amount, mint: held }],
        receivesEstimate: [{ symbol: `${symX}-${symY} position on Meteora, ${best.bins} price bins`, amount: 1 }],
        warnings,
      },
    };
  },

  async buildStep(p: DepositParams, step: number): Promise<string> {
    const plan = readPlan(p.options?.plan);
    const opp = p.opportunity;
    const held = opp.inputMint;
    const pair = opp.pairMint!;
    const state = await poolState(plan.pool);
    // The plan comes back from the browser: it may only point at a pool of the same pair.
    if (!((state.mintX === held && state.mintY === pair) || (state.mintX === pair && state.mintY === held)))
      throw new Error("The range plan points at a different pair. Ask the agent to prepare the deposit again.");
    const heldIsX = state.mintX === held;
    const total = BigInt(Math.floor(p.amount * 10 ** p.inputDecimals));
    const swapRaw = (total * BigInt(Math.round(plan.swapFraction * 1000))) / BigInt(1000);
    const keepRaw = total - swapRaw;

    if (plan.swapFraction > 0 && step === 0) {
      const quote = await getQuote(held, pair, swapRaw, 50);
      const check = await checkQuoteAgainstMarket(quote, p.inputDecimals).catch(() => ({ divergencePct: null }));
      if (check.divergencePct !== null && check.divergencePct < -2)
        throw new Error(`Refused: the swap quote is ${Math.abs(check.divergencePct).toFixed(2)}% worse than CoinGecko's market price.`);
      return buildSwapTx(quote, p.owner);
    }
    const positionStep = plan.swapFraction > 0 ? 1 : 0;
    if (step !== positionStep) throw new Error(`This deposit has no step ${step + 1}.`);

    let otherRaw = BigInt(0);
    if (plan.swapFraction > 0) {
      // Use what the swap delivered, but never more than half's worth: tokens the user already held stay untouched.
      const [quote, bal] = await Promise.all([getQuote(held, pair, swapRaw, 50), rawBalance(p.owner, pair)]);
      const reserve = pair === MINTS.SOL ? BigInt(Math.ceil((POSITION_RENT_SOL + 2 * BIN_ARRAY_RENT_SOL + FEE_BUFFER_SOL) * LAMPORTS_PER_SOL)) : BigInt(0);
      const usable = bal > reserve ? bal - reserve : BigInt(0);
      const expected = BigInt(quote.outAmount);
      otherRaw = usable < expected ? usable : expected;
      if (otherRaw < expected / BigInt(2))
        throw new Error(`The swap's ${opp.pairSymbol} hasn't arrived in the wallet yet. Wait a few seconds and press the button again.`);
    }
    const xRaw = heldIsX ? keepRaw : otherRaw;
    const yRaw = heldIsX ? otherRaw : keepRaw;
    return positionTx(state, plan, p.owner, xRaw, yRaw);
  },
};
