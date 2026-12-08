import { summarize } from "@/lib/engine/opportunities";
import { scanWallet } from "@/lib/engine/store";
import { isValidAddress } from "@/lib/data/wallet";

export const runtime = "nodejs";
export const maxDuration = 60;

// All ranked options for one holding of a wallet (used when a ledger row is expanded).
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const address = params.get("address") ?? "";
  const mint = params.get("mint") ?? "";
  if (!isValidAddress(address)) return Response.json({ error: "That isn't a valid Solana address." }, { status: 400 });
  try {
    const entry = await scanWallet(address);
    const row = entry.results.find((r) => r.holding.mint === mint);
    if (!row) return Response.json({ error: "This token isn't in the wallet anymore. Refresh to rescan." }, { status: 404 });
    return Response.json({ options: row.opportunities.slice(0, 12).map(summarize), total: row.opportunities.length });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
