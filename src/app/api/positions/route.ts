import { NextResponse } from "next/server";
import { isValidAddress } from "@/lib/data/wallet";
import { getPositions, type TrackedTx } from "@/lib/engine/positions";

export const dynamic = "force-dynamic";

/** POST { address, tracked }: positions for a wallet. `tracked` is the browser's list of transactions signed through YieldMax. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { address?: string; tracked?: TrackedTx[] };
  if (!body.address || !isValidAddress(body.address)) return NextResponse.json({ error: "That isn't a valid Solana address." }, { status: 400 });
  try {
    const tracked = Array.isArray(body.tracked) ? body.tracked.slice(0, 50) : [];
    return NextResponse.json(await getPositions(body.address, tracked));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
