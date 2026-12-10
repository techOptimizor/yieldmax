// Kamino Lend adapter: supply a token to a Kamino lending market reserve.
// Kamino's public transaction API builds the deposit; the server simulates it before the user sees it,
// so first-time account setup (rent) is shown as a real number instead of a surprise.

import { config, MINTS } from "@/lib/config";
import { getKaminoMarkets, getKaminoReserves, KAMINO_API as API, type KaminoReserve } from "@/lib/data/kamino";
import type { Opportunity } from "@/lib/types";
import type { Adapter, BuiltTx, DepositParams } from "./types";

/** Market name -> market address. Filled by warm(), read synchronously by matches(). */
let markets: Map<string, string> | null = null;

async function loadMarkets(): Promise<Map<string, string>> {
  const list = await getKaminoMarkets();
  markets = new Map(list.map((m) => [m.name.trim().toLowerCase(), m.lendingMarket]));
  return markets;
}

function marketFor(opp: Opportunity, m = markets): string | null {
  return (opp.poolMeta && m?.get(opp.poolMeta.trim().toLowerCase())) || null;
}

async function reserveFor(market: string, mint: string): Promise<KaminoReserve> {
  const reserves = await getKaminoReserves(market);
  // A market can list several reserves for one mint (old or empty ones); use the one people actually supply to.
  const r = reserves
    .filter((x) => x.liquidityTokenMint === mint)
    .sort((a, b) => Number(b.totalSupplyUsd) - Number(a.totalSupplyUsd))[0];
  if (!r) throw new Error("Kamino doesn't list a reserve for this token in that market any more.");
  return r;
}

interface SimResult {
  err: unknown;
  logs: string[] | null;
  preBalances?: number[];
  postBalances?: number[];
  fee?: number;
}

/** Simulate on the server's RPC. Raw JSON-RPC: web3.js v1 can't parse the newer balance fields. */
async function simulate(txBase64: string): Promise<SimResult> {
  const res = await fetch(config.solanaRpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "simulateTransaction",
      params: [txBase64, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" }],
    }),
  });
  const json = (await res.json()) as { result?: { value: SimResult }; error?: { message: string } };
  if (!json.result) throw new Error(`Couldn't simulate the Kamino deposit: ${json.error?.message ?? res.status}`);
  return json.result.value;
}

/** Decimal string without float noise, e.g. 1.5 with 6 decimals -> "1.5". */
function amountString(amount: number, decimals: number): string {
  return amount.toFixed(decimals).replace(/\.?0+$/, "");
}

export const kaminoLend: Adapter = {
  id: "kamino-lend",
  name: "Kamino Lend",
  kind: "lend",
  description:
    "Supplies a token to a Kamino lending market (the token is lent out and earns the supply APY; no swap, no impermanent loss). Works for Kamino Lend market reserves, not Kamino Earn vaults. The first deposit into a market also opens the user's Kamino account, which sets aside some SOL as rent; the preview shows the exact amount from a simulation.",
  async warm() {
    if (!markets) await loadMarkets();
  },
  matches(opp: Opportunity) {
    return opp.protocol === "kamino-lend" && opp.kind === "lend" && !opp.needsSwap && !!marketFor(opp);
  },
  async buildDeposit(p: DepositParams): Promise<BuiltTx> {
    const { opportunity: opp, owner, amount, inputDecimals } = p;
    const market = marketFor(opp, markets ?? (await loadMarkets()));
    if (!market) throw new Error(`${opp.poolMeta ?? "This pool"} isn't a Kamino lending market. Use the link instead: ${opp.url ?? "app.kamino.finance"}`);
    const reserve = await reserveFor(market, opp.depositMint);

    const res = await fetch(`${API}/ktx/klend/deposit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: owner, market, reserve: reserve.reserve, amount: amountString(amount, inputDecimals) }),
    });
    if (!res.ok) throw new Error(`Kamino couldn't build the deposit: ${res.status} ${(await res.text()).slice(0, 200)}`);
    const { transaction } = (await res.json()) as { transaction?: string };
    if (!transaction) throw new Error("Kamino returned no transaction.");

    const sim = await simulate(transaction);
    if (sim.err) {
      const why = (sim.logs ?? []).filter((l) => /error|failed|insufficient/i.test(l)).slice(-2).join(" ");
      throw new Error(`The Kamino deposit would fail: ${why || JSON.stringify(sim.err)}`);
    }

    const warnings: string[] = [];
    // Index 0 is the fee payer, which is the user. Whatever SOL leaves beyond the deposit and fee is account rent.
    if (sim.preBalances && sim.postBalances) {
      const spentSol = (sim.preBalances[0] - sim.postBalances[0]) / 1e9;
      const rentSol = spentSol - (opp.depositMint === MINTS.SOL ? amount : 0) - (sim.fee ?? 5000) / 1e9;
      if (rentSol > 0.001) {
        warnings.push(
          `First deposit in this market: about ${rentSol.toFixed(4)} SOL goes to account rent. The position account's share (about 0.0176 SOL) comes back automatically when you withdraw everything. The rest pays for your Kamino profile (once per wallet) and rewards account, and Kamino has no way to close those.`,
        );
      }
    }
    const apy = Number(reserve.supplyApy) * 100;

    return {
      adapterId: "kamino-lend",
      transactions: [transaction],
      steps: 1,
      preview: {
        summary: `Supply ${amount} ${opp.depositSymbol} to Kamino ${opp.poolMeta}`,
        steps: [
          `Reserve ${reserve.reserve.slice(0, 4)}…${reserve.reserve.slice(-4)} · interest now ${apy.toFixed(2)}% APY (Kamino)`,
          ...(opp.apyReward
            ? [`Plus about ${opp.apyReward.toFixed(2)}% in rewards (DefiLlama). This deposit enrolls you; claim them in the Kamino app.`]
            : []),
          "Your tokens are lent out; you can withdraw them plus interest while the reserve has free liquidity.",
        ],
        sends: [{ symbol: opp.depositSymbol, amount, mint: opp.depositMint }],
        receivesEstimate: [{ symbol: `${opp.depositSymbol} supplied on Kamino`, amount }],
        warnings,
      },
    };
  },
};
