import { summarize } from "@/lib/engine/opportunities";
import { scanWallet } from "@/lib/engine/store";
import { isValidAddress } from "@/lib/data/wallet";

export const runtime = "nodejs";
export const maxDuration = 60;

// Holdings + top picks for a wallet (used by the dashboard panels).
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const address = params.get("address") ?? "";
  if (!isValidAddress(address)) return Response.json({ error: "That isn't a valid Solana address." }, { status: 400 });
  try {
    const entry = await scanWallet(address, params.get("force") === "1");
    return Response.json({
      holdings: entry.holdings,
      results: entry.results.map((r) => ({
        mint: r.holding.mint,
        symbol: r.holding.symbol,
        totalOptions: r.opportunities.length,
        safer: r.picks.safer ? summarize(r.picks.safer) : null,
        higherYield: r.picks.higherYield ? summarize(r.picks.higherYield) : null,
      })),
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
