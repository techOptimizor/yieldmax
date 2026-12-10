// Jupiter Swap adapter: swaps, liquid staking (SOL -> LST is a swap), and pre-deposit swaps.
// Every quote is checked against CoinGecko market prices before it is returned.

import { getTokensMulti } from "@/lib/data/coingecko";
import type { Opportunity } from "@/lib/types";
import type { Adapter, BuiltTx, DepositParams } from "./types";

const JUP = process.env.JUPITER_API_URL ?? "https://lite-api.jup.ag/swap/v1";
const MAX_DIVERGENCE_PCT = 2;

export interface SwapQuote {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  priceImpactPct: string;
  routePlan: { swapInfo: { label: string } }[];
  [k: string]: unknown;
}

export async function getQuote(inputMint: string, outputMint: string, rawAmount: bigint, slippageBps = 50): Promise<SwapQuote> {
  const url = `${JUP}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${rawAmount}&slippageBps=${slippageBps}`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Jupiter quote failed: ${res.status} ${await res.text()}`);
  return res.json();
}

export async function buildSwapTx(quote: SwapQuote, owner: string): Promise<string> {
  const res = await fetch(`${JUP}/swap`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey: owner,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: "auto",
    }),
  });
  if (!res.ok) throw new Error(`Jupiter swap build failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { swapTransaction: string };
  return json.swapTransaction;
}

/** Compare the quote's implied value with CoinGecko prices. Returns divergence % (negative = worse than market). */
export async function checkQuoteAgainstMarket(
  quote: SwapQuote,
  inDecimals: number,
): Promise<{ divergencePct: number | null; outDecimals: number | null; outSymbol: string | null }> {
  const { tokens } = await getTokensMulti([quote.inputMint, quote.outputMint]);
  const tin = tokens.get(quote.inputMint);
  const tout = tokens.get(quote.outputMint);
  if (!tin?.priceUsd || !tout?.priceUsd) return { divergencePct: null, outDecimals: tout?.decimals ?? null, outSymbol: tout?.symbol ?? null };
  const inUsd = (Number(quote.inAmount) / 10 ** inDecimals) * tin.priceUsd;
  const outUsd = (Number(quote.outAmount) / 10 ** tout.decimals) * tout.priceUsd;
  return { divergencePct: ((outUsd - inUsd) / inUsd) * 100, outDecimals: tout.decimals, outSymbol: tout.symbol };
}

export const jupiterSwap: Adapter = {
  id: "jupiter-swap",
  name: "Jupiter Swap",
  kind: "swap",
  description:
    "Swaps any token into another through Jupiter. Executes liquid staking opportunities (SOL -> JitoSOL, JupSOL, mSOL, INF, etc.) because staking is a swap into the staking token. Quotes are checked against CoinGecko prices and refused if they are more than 2% worse than market.",
  matches(opp: Opportunity) {
    return opp.kind === "stake" && opp.needsSwap && !!opp.depositMint && opp.depositMint !== opp.inputMint;
  },
  async buildDeposit(p: DepositParams): Promise<BuiltTx> {
    const { opportunity: opp, owner, amount, inputDecimals } = p;
    const raw = BigInt(Math.floor(amount * 10 ** inputDecimals));
    const quote = await getQuote(opp.inputMint, opp.depositMint, raw, p.slippageBps ?? 50);
    const check = await checkQuoteAgainstMarket(quote, inputDecimals).catch(() => ({
      divergencePct: null,
      outDecimals: null,
      outSymbol: null,
    }));
    const warnings: string[] = [];
    if (check.divergencePct !== null && check.divergencePct < -MAX_DIVERGENCE_PCT) {
      throw new Error(
        `Refused: Jupiter quote is ${Math.abs(check.divergencePct).toFixed(2)}% worse than CoinGecko market price (limit ${MAX_DIVERGENCE_PCT}%).`,
      );
    }
    if (check.divergencePct === null) warnings.push("Could not check this quote against CoinGecko prices.");
    const impact = Number(quote.priceImpactPct) * 100;
    if (impact > 1) warnings.push(`Price impact is ${impact.toFixed(2)}%.`);

    const tx = await buildSwapTx(quote, owner);
    const outAmount = check.outDecimals !== null ? Number(quote.outAmount) / 10 ** check.outDecimals : null;
    return {
      adapterId: "jupiter-swap",
      transactions: [tx],
      steps: 1,
      preview: {
        summary: `Swap ${amount} ${symbolOf(opp.inputMint, opp)} → ${opp.depositSymbol} via Jupiter`,
        steps: [
          `Route: ${quote.routePlan.map((r) => r.swapInfo.label).join(" → ")}`,
          check.divergencePct !== null
            ? `Quote vs CoinGecko market: ${check.divergencePct >= 0 ? "+" : ""}${check.divergencePct.toFixed(2)}%`
            : "Quote not checked against market",
        ],
        sends: [{ symbol: symbolOf(opp.inputMint, opp), amount, mint: opp.inputMint }],
        receivesEstimate: [{ symbol: opp.depositSymbol, amount: outAmount }],
        receivesMint: opp.depositMint,
        warnings,
      },
    };
  },
};

function symbolOf(mint: string, opp: Opportunity) {
  return mint === opp.depositMint ? opp.depositSymbol : opp.inputSymbol;
}
