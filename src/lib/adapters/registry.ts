// Adapter registry. To add a protocol: implement Adapter in its own file and add it here.
// Order matters: the first adapter that matches an opportunity executes it.

import type { Opportunity } from "@/lib/types";
import { jupiterSwap } from "./jupiter-swap";
import type { Adapter } from "./types";

export const ADAPTERS: Adapter[] = [
  jupiterSwap,
  // kaminoLend,   // next
  // meteoraDlmm,  // next
];

export function adapterFor(opp: Opportunity): Adapter | null {
  return ADAPTERS.find((a) => a.matches(opp)) ?? null;
}

export function getAdapter(id: string): Adapter | null {
  return ADAPTERS.find((a) => a.id === id) ?? null;
}

/** Text block describing every installed adapter, injected into the agent's system prompt. */
export function describeAdapters(): string {
  return ADAPTERS.map((a) => `- ${a.id} (${a.kind}): ${a.description}`).join("\n");
}
