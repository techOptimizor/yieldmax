// Positions and PnL.
// - Kamino Lend: found on-chain for any wallet; value and PnL from Kamino.
// - Tokens bought through YieldMax (liquid staking via Jupiter): the browser remembers the signature and what was sent;
//   the chain says what was received. PnL is measured against simply keeping what you sent, so no historical prices are guessed.

import { PublicKey } from "@solana/web3.js";
import { getTokensMulti } from "@/lib/data/coingecko";
import { getMeteoraPositions, type MeteoraPosition } from "@/lib/data/dlmm";
import { getKaminoPositions, type KaminoPosition } from "@/lib/data/kamino";
import { connection } from "@/lib/data/wallet";
import type { Source } from "@/lib/types";
import { now } from "@/lib/data/http";

/** What the browser stores for each transaction signed through YieldMax. */
export interface TrackedTx {
  signature: string;
  adapterId: string;
  sent: { mint: string; symbol: string; amount: number };
  receivedMint?: string;
  at: number;
}

export interface TokenPosition {
  signature: string;
  openedAt: string | null;
  symbol: string;
  mint: string;
  amount: number; // still held, capped at what was received
  received: number;
  valueUsd: number | null;
  sent: { symbol: string; amount: number };
  /** Value now, expressed in the token you sent. */
  valueInSent: number | null;
  /** Gain versus having kept what you sent, in that token and in USD at today's price. */
  pnlInSent: number | null;
  pnlUsd: number | null;
  networkFeeSol: number;
}

export interface Positions {
  wallet: string;
  kamino: KaminoPosition[];
  meteora: MeteoraPosition[];
  tokens: TokenPosition[];
  totalValueUsd: number;
  totalPnlUsd: number | null;
  notes: string[];
  sources: Source[];
}

const SIG = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

async function tokenPositions(owner: string, tracked: TrackedTx[]): Promise<{ tokens: TokenPosition[]; notes: string[]; sources: Source[] }> {
  const swaps = tracked.filter((t) => t.adapterId === "jupiter-swap" && SIG.test(t.signature) && t.sent?.mint && t.sent.amount > 0).slice(0, 25);
  if (!swaps.length) return { tokens: [], notes: [], sources: [] };
  const conn = connection();
  const notes: string[] = [];

  const parsed = await Promise.all(
    swaps.map(async (t) => {
      const tx = await conn.getParsedTransaction(t.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null);
      if (!tx || tx.meta?.err) return null;
      const delta = new Map<string, number>();
      for (const b of tx.meta?.preTokenBalances ?? []) if (b.owner === owner) delta.set(b.mint, (delta.get(b.mint) ?? 0) - (b.uiTokenAmount.uiAmount ?? 0));
      for (const b of tx.meta?.postTokenBalances ?? []) if (b.owner === owner) delta.set(b.mint, (delta.get(b.mint) ?? 0) + (b.uiTokenAmount.uiAmount ?? 0));
      const mint = t.receivedMint ?? [...delta].find(([, d]) => d > 0)?.[0];
      const received = mint ? delta.get(mint) ?? 0 : 0;
      if (!mint || received <= 0) return null;
      return { t, mint, received, fee: (tx.meta?.fee ?? 0) / 1e9, openedAt: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null };
    }),
  );
  const ok = parsed.filter((p): p is NonNullable<typeof p> => p !== null);
  if (ok.length < swaps.length) notes.push(`${swaps.length - ok.length} tracked transaction(s) failed or couldn't be read, so they're left out.`);
  if (!ok.length) return { tokens: [], notes, sources: [] };

  // What the wallet still holds of each received token (a position can't be bigger than that).
  const held = new Map<string, number>();
  for (const mint of new Set(ok.map((p) => p.mint))) {
    const accs = await conn.getParsedTokenAccountsByOwner(new PublicKey(owner), { mint: new PublicKey(mint) });
    held.set(mint, accs.value.reduce((s, a) => s + (a.account.data.parsed?.info?.tokenAmount?.uiAmount ?? 0), 0));
  }
  const mints = [...new Set([...ok.map((p) => p.mint), ...ok.map((p) => p.t.sent.mint)])];
  const { tokens: prices, sources } = await getTokensMulti(mints);

  const tokens = ok.map((p): TokenPosition => {
    // Oldest first gets the holdings; later buys of the same token share what's left.
    const left = held.get(p.mint) ?? 0;
    const amount = Math.min(left, p.received);
    held.set(p.mint, left - amount);
    const outPrice = prices.get(p.mint)?.priceUsd ?? null;
    const inPrice = prices.get(p.t.sent.mint)?.priceUsd ?? null;
    const valueUsd = outPrice !== null ? amount * outPrice : null;
    const valueInSent = valueUsd !== null && inPrice ? valueUsd / inPrice : null;
    // Only meaningful while the whole position is still held.
    const whole = amount >= p.received * 0.999;
    const pnlInSent = valueInSent !== null && whole ? valueInSent - p.t.sent.amount : null;
    return {
      signature: p.t.signature,
      openedAt: p.openedAt,
      symbol: prices.get(p.mint)?.symbol ?? p.mint.slice(0, 4) + "…",
      mint: p.mint,
      amount,
      received: p.received,
      valueUsd,
      sent: { symbol: p.t.sent.symbol, amount: p.t.sent.amount },
      valueInSent,
      pnlInSent,
      pnlUsd: pnlInSent !== null && inPrice ? pnlInSent * inPrice : null,
      networkFeeSol: p.fee,
    };
  });
  if (tokens.some((t) => t.amount < t.received * 0.999))
    notes.push("Some tokens bought through YieldMax were moved or sold since, so their PnL isn't shown.");
  return { tokens: tokens.sort((a, b) => (a.openedAt ?? "").localeCompare(b.openedAt ?? "")), notes, sources };
}

export async function getPositions(owner: string, tracked: TrackedTx[] = []): Promise<Positions> {
  const [k, m, t] = await Promise.all([
    getKaminoPositions(owner).catch((e: Error) => ({ positions: [] as KaminoPosition[], sources: [] as Source[], error: e.message })),
    getMeteoraPositions(owner).catch((e: Error) => ({ positions: [] as MeteoraPosition[], sources: [] as Source[], error: e.message })),
    tokenPositions(owner, tracked),
  ]);
  const notes = [...t.notes];
  if ("error" in k) notes.push(`Kamino positions couldn't be read: ${k.error}`);
  if ("error" in m) notes.push(`Meteora positions couldn't be read: ${m.error}`);
  if (m.positions.length) notes.push("Meteora PnL isn't shown: the position doesn't record what it started with. Unclaimed fees are what it has earned so far.");
  if (k.positions.some((p) => p.pnl?.partial)) notes.push("Kamino marks some PnL as partial (fees estimated).");

  const totalValueUsd =
    k.positions.reduce((s, p) => s + p.netValueUsd, 0) +
    m.positions.reduce((s, p) => s + (p.valueUsd ?? 0) + (p.feesUsd ?? 0), 0) +
    t.tokens.reduce((s, x) => s + (x.valueUsd ?? 0), 0);
  const pnls = [...k.positions.map((p) => p.pnl?.usd ?? null), ...t.tokens.map((x) => x.pnlUsd)].filter((x): x is number => x !== null);
  return {
    wallet: owner,
    kamino: k.positions,
    meteora: m.positions,
    tokens: t.tokens,
    totalValueUsd,
    totalPnlUsd: pnls.length ? pnls.reduce((a, b) => a + b, 0) : null,
    notes,
    sources: [...k.sources, ...m.sources, ...t.sources, ...(t.tokens.length ? [{ provider: "Solana RPC" as const, endpoint: "getTransaction", fetchedAt: now() }] : [])].filter(
      (s, i, a) => a.findIndex((x) => x.endpoint === s.endpoint) === i,
    ),
  };
}
