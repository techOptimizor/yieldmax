// Kamino Lend data: markets, reserves, a wallet's positions (obligations) and their PnL.

import { config } from "@/lib/config";
import type { Source } from "@/lib/types";
import { PublicKey } from "@solana/web3.js";
import { getJson, now } from "./http";

export const KAMINO_API = process.env.KAMINO_API_URL ?? "https://api.kamino.finance";
export const KLEND_PROGRAM = "KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD";
const OBLIGATION_SIZE = 3344; // bytes; market pubkey at offset 32, owner at 64
const SF = 2 ** 60; // Kamino stores USD values as fixed-point "scaled fractions"

export interface KaminoMarket {
  name: string;
  lendingMarket: string;
}

export interface KaminoReserve {
  reserve: string;
  liquidityToken: string;
  liquidityTokenMint: string;
  supplyApy: string;
  borrowApy: string;
  totalSupplyUsd: string;
}

export async function getKaminoMarkets(): Promise<KaminoMarket[]> {
  return getJson<KaminoMarket[]>(`${KAMINO_API}/v2/kamino-market`, { ttlMs: 60 * 60_000 });
}

export async function getKaminoReserves(market: string): Promise<KaminoReserve[]> {
  return getJson<KaminoReserve[]>(`${KAMINO_API}/kamino-market/${market}/reserves/metrics`, { ttlMs: 5 * 60_000 });
}

interface ApiObligation {
  obligationAddress: string;
  humanTag: string; // "Vanilla", "Multiply", "Leverage", ...
  state: {
    deposits: { depositReserve: string; depositedAmount: string; marketValueSf: string }[];
    borrows: { borrowReserve: string; borrowedAmountSf: string; marketValueSf: string }[];
  };
  refreshedStats: { userTotalDeposit: string; userTotalBorrow: string; netAccountValue: string; loanToValue: string; liquidationLtv: string };
}

interface ApiPnl {
  usd: string;
  sol: string;
  invested: { usd: string; sol: string };
  status: string; // "complete" | "partial"
  reasons?: string[];
}

export interface KaminoPosition {
  obligation: string;
  market: string;
  marketName: string;
  kind: string;
  deposits: { symbol: string; mint: string; reserve: string; valueUsd: number; supplyApy: number | null }[];
  borrows: { symbol: string; mint: string; reserve: string; valueUsd: number; borrowApy: number | null }[];
  netValueUsd: number;
  loanToValue: number;
  liquidationLtv: number;
  pnl: { usd: number; sol: number; investedUsd: number; investedSol: number; partial: boolean } | null;
}

const EMPTY = "11111111111111111111111111111111";

/** Find every Kamino Lend position a wallet owns, in one RPC call, then price them with Kamino's API. */
export async function getKaminoPositions(owner: string): Promise<{ positions: KaminoPosition[]; sources: Source[] }> {
  const res = await fetch(config.solanaRpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getProgramAccounts",
      params: [
        KLEND_PROGRAM,
        { encoding: "base64", dataSlice: { offset: 32, length: 32 }, filters: [{ dataSize: OBLIGATION_SIZE }, { memcmp: { offset: 64, bytes: owner } }] },
      ],
    }),
  });
  const json = (await res.json()) as { result?: { pubkey: string; account: { data: [string, string] } }[]; error?: { message: string } };
  if (!json.result) throw new Error(`Couldn't read Kamino positions: ${json.error?.message ?? res.status}`);
  const sources: Source[] = [{ provider: "Solana RPC", endpoint: "getProgramAccounts (Kamino obligations)", fetchedAt: now() }];
  if (json.result.length === 0) return { positions: [], sources };

  const byMarket = new Map<string, string[]>();
  for (const a of json.result) {
    const market = new PublicKey(Buffer.from(a.account.data[0], "base64")).toBase58();
    byMarket.set(market, [...(byMarket.get(market) ?? []), a.pubkey]);
  }
  const markets = new Map((await getKaminoMarkets()).map((m) => [m.lendingMarket, m.name]));
  sources.push({ provider: "Kamino", endpoint: "/kamino-market/{market}/users/{wallet}/obligations", fetchedAt: now() });

  const positions = (
    await Promise.all(
      [...byMarket.keys()].map(async (market) => {
        const [obligations, reserves] = await Promise.all([
          getJson<ApiObligation[]>(`${KAMINO_API}/kamino-market/${market}/users/${owner}/obligations`, { ttlMs: 30_000 }),
          getKaminoReserves(market),
        ]);
        const r = new Map(reserves.map((x) => [x.reserve, x]));
        return Promise.all(
          obligations.map(async (o): Promise<KaminoPosition> => {
            const pnl = await getJson<ApiPnl>(`${KAMINO_API}/v2/kamino-market/${market}/obligations/${o.obligationAddress}/pnl`, { ttlMs: 60_000 }).catch(
              () => null,
            );
            // Per-line values on chain go stale until the obligation is refreshed; Kamino's totals are fresh.
            // Keep the stale lines' proportions and scale them to the fresh total (even split if all are zero).
            const scale = <T extends { valueUsd: number }>(lines: T[], total: number): T[] => {
              const sum = lines.reduce((a, l) => a + l.valueUsd, 0);
              return lines.map((l) => ({ ...l, valueUsd: sum > 0 ? (l.valueUsd / sum) * total : total / lines.length }));
            };
            const position = {
              obligation: o.obligationAddress,
              market,
              marketName: markets.get(market) ?? "Kamino market",
              kind: o.humanTag,
              deposits: o.state.deposits
                .filter((d) => d.depositReserve !== EMPTY && d.depositedAmount !== "0")
                .map((d) => ({
                  symbol: r.get(d.depositReserve)?.liquidityToken ?? "?",
                  mint: r.get(d.depositReserve)?.liquidityTokenMint ?? "",
                  reserve: d.depositReserve,
                  valueUsd: Number(d.marketValueSf) / SF,
                  supplyApy: r.get(d.depositReserve) ? Number(r.get(d.depositReserve)!.supplyApy) * 100 : null,
                })),
              borrows: o.state.borrows
                .filter((b) => b.borrowReserve !== EMPTY && b.borrowedAmountSf !== "0")
                .map((b) => ({
                  symbol: r.get(b.borrowReserve)?.liquidityToken ?? "?",
                  mint: r.get(b.borrowReserve)?.liquidityTokenMint ?? "",
                  reserve: b.borrowReserve,
                  valueUsd: Number(b.marketValueSf) / SF,
                  borrowApy: r.get(b.borrowReserve) ? Number(r.get(b.borrowReserve)!.borrowApy) * 100 : null,
                })),
              netValueUsd: Number(o.refreshedStats.netAccountValue),
              loanToValue: Number(o.refreshedStats.loanToValue),
              liquidationLtv: Number(o.refreshedStats.liquidationLtv),
              pnl: pnl
                ? {
                    usd: Number(pnl.usd),
                    sol: Number(pnl.sol),
                    investedUsd: Number(pnl.invested.usd),
                    investedSol: Number(pnl.invested.sol),
                    partial: pnl.status !== "complete",
                  }
                : null,
            };
            return {
              ...position,
              deposits: scale(position.deposits, Number(o.refreshedStats.userTotalDeposit)),
              borrows: scale(position.borrows, Number(o.refreshedStats.userTotalBorrow)),
            };
          }),
        );
      }),
    )
  ).flat();
  if (positions.some((p) => p.pnl)) sources.push({ provider: "Kamino", endpoint: "/v2/kamino-market/{market}/obligations/{obligation}/pnl", fetchedAt: now() });
  // Empty obligations (fully withdrawn but not closed) are noise.
  return { positions: positions.filter((p) => p.deposits.length || p.borrows.length), sources };
}
