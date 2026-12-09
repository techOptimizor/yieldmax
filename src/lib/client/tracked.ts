// Browser-side record of transactions signed through YieldMax, per wallet.
// Only what's needed to measure PnL later: the signature, what was sent, and what was bought.

import type { BuiltTx } from "@/lib/adapters/types";
import type { TrackedTx } from "@/lib/engine/positions";

const key = (wallet: string) => `yieldmax:tracked:${wallet}`;

export function readTracked(wallet: string | null): TrackedTx[] {
  if (!wallet || typeof window === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(key(wallet)) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function recordTracked(wallet: string, signature: string, built: BuiltTx) {
  const sent = built.preview.sends[0];
  if (!sent?.mint) return;
  const list = readTracked(wallet).filter((t) => t.signature !== signature);
  list.push({
    signature,
    adapterId: built.adapterId,
    sent: { mint: sent.mint, symbol: sent.symbol, amount: sent.amount },
    receivedMint: built.preview.receivesMint,
    at: Date.now(),
  });
  localStorage.setItem(key(wallet), JSON.stringify(list.slice(-50)));
}
