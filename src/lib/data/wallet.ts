// Wallet holdings from Solana RPC, priced with CoinGecko.

import { Connection, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { config, MINTS } from "@/lib/config";
import type { Holding, Source } from "@/lib/types";
import { getPriceChanges, getTokensMulti } from "./coingecko";
import { now } from "./http";

export function connection() {
  return new Connection(config.solanaRpcUrl, "confirmed");
}

export function isValidAddress(addr: string): boolean {
  try {
    new PublicKey(addr);
    return true;
  } catch {
    return false;
  }
}

/** Raw balances by mint (native SOL folded into the wrapped-SOL mint). */
async function getRawBalances(owner: string): Promise<Map<string, { amount: number; decimals: number }>> {
  const conn = connection();
  const pk = new PublicKey(owner);
  const out = new Map<string, { amount: number; decimals: number }>();

  const [lamports, legacy, t22] = await Promise.all([
    conn.getBalance(pk),
    conn.getParsedTokenAccountsByOwner(pk, { programId: TOKEN_PROGRAM_ID }),
    conn.getParsedTokenAccountsByOwner(pk, { programId: TOKEN_2022_PROGRAM_ID }),
  ]);

  const add = (mint: string, amount: number, decimals: number) => {
    const prev = out.get(mint);
    out.set(mint, { amount: (prev?.amount ?? 0) + amount, decimals });
  };

  add(MINTS.SOL, lamports / LAMPORTS_PER_SOL, 9);
  for (const acc of [...legacy.value, ...t22.value]) {
    const info = acc.account.data.parsed?.info;
    const ta = info?.tokenAmount;
    if (!ta || !ta.uiAmount) continue;
    if (ta.decimals === 0) continue; // NFTs and receipts, not fungible tokens
    add(info.mint, ta.uiAmount, ta.decimals);
  }
  return out;
}

/** Priced holdings, largest first. Tokens CoinGecko can't price are kept with null value. */
export async function getHoldings(owner: string, minValueUsd = 1): Promise<{ holdings: Holding[]; sources: Source[] }> {
  const raw = await getRawBalances(owner);
  // Wallets can hold hundreds of spam tokens. Price at most MAX_MINTS, SOL first.
  const MAX_MINTS = 120;
  const mints = [...raw.keys()].sort((a, b) => (a === MINTS.SOL ? -1 : b === MINTS.SOL ? 1 : 0)).slice(0, MAX_MINTS);
  const sources: Source[] = [{ provider: "Solana RPC", endpoint: "getParsedTokenAccountsByOwner", fetchedAt: now() }];

  const [{ tokens, sources: s1 }, changes] = await Promise.all([
    getTokensMulti(mints),
    getPriceChanges(mints).catch(() => ({ changes: new Map<string, number>(), sources: [] as Source[] })),
  ]);
  sources.push(...s1, ...changes.sources);

  const holdings: Holding[] = mints.map((mint) => {
    const r = raw.get(mint)!;
    const t = tokens.get(mint);
    const priceUsd = t?.priceUsd ?? null;
    return {
      mint,
      symbol: mint === MINTS.SOL ? "SOL" : t?.symbol ?? mint.slice(0, 4) + "…",
      name: mint === MINTS.SOL ? "Solana" : t?.name ?? "Unknown token",
      decimals: r.decimals,
      amount: r.amount,
      priceUsd,
      valueUsd: priceUsd !== null ? priceUsd * r.amount : null,
      priceChange24h: changes.changes.get(mint) ?? null,
    };
  });

  return {
    holdings: holdings
      .filter((h) => h.valueUsd === null || h.valueUsd >= minValueUsd)
      .filter((h) => h.valueUsd !== null) // unpriced tokens are usually spam; drop them
      .sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0)),
    sources,
  };
}
