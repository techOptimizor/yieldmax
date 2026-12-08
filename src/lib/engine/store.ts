// In-memory cache of opportunities found per wallet, so tools and the UI can refer to them by id.
// If an id is missing (e.g. a new server instance), opportunities are recomputed for that wallet.

import { getHoldings } from "@/lib/data/wallet";
import type { Holding, Opportunity, Source } from "@/lib/types";
import { findOpportunities, type HoldingOpportunities } from "./opportunities";

interface Entry {
  at: number;
  holdings: Holding[];
  results: HoldingOpportunities[];
  sources: Source[];
}

const byWallet = new Map<string, Entry>();
const TTL = 5 * 60_000;

export async function scanWallet(owner: string, force = false): Promise<Entry> {
  const hit = byWallet.get(owner);
  if (hit && !force && Date.now() - hit.at < TTL) return hit;
  const { holdings, sources: hs } = await getHoldings(owner);
  const { results, sources: os } = await findOpportunities(holdings);
  const entry = { at: Date.now(), holdings, results, sources: [...hs, ...os] };
  byWallet.set(owner, entry);
  return entry;
}

/** Drop the cached scan so the next read sees on-chain changes (after a transaction). */
export function invalidateWallet(owner: string) {
  byWallet.delete(owner);
}

export async function getOpportunity(owner: string, id: string): Promise<{ opp: Opportunity; holding: Holding } | null> {
  for (const attempt of [false, true]) {
    const entry = await scanWallet(owner, attempt);
    for (const r of entry.results) {
      const opp = r.opportunities.find((o) => o.id === id);
      if (opp) return { opp, holding: r.holding };
    }
  }
  return null;
}
