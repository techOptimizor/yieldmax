// Adapter registry. To add a protocol: implement Adapter in its own file and add it here.
// Order matters: the first adapter that matches an opportunity executes it.

import type { Opportunity } from "@/lib/types";
import { jupiterSwap } from "./jupiter-swap";
import { kaminoLend } from "./kamino-lend";
import { meteoraDlmm } from "./meteora-dlmm";
import type { Adapter } from "./types";

export const ADAPTERS: Adapter[] = [
  jupiterSwap,
  kaminoLend,
  meteoraDlmm,
];

export function adapterFor(opp: Opportunity): Adapter | null {
  return ADAPTERS.find((a) => a.matches(opp)) ?? null;
}

export function getAdapter(id: string): Adapter | null {
  return ADAPTERS.find((a) => a.id === id) ?? null;
}

/** Let adapters load what matches() needs. Never throws: an adapter that fails to warm just matches nothing. */
export async function warmAdapters(): Promise<void> {
  await Promise.allSettled(ADAPTERS.map((a) => a.warm?.()));
}

/** Text block describing every installed adapter, injected into the agent's system prompt. */
export function describeAdapters(): string {
  return ADAPTERS.map((a) => `- ${a.id} (${a.kind}): ${a.description}`).join("\n");
}
