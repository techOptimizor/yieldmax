import { NextResponse } from "next/server";
import { buildStep } from "@/lib/adapters/build";
import type { BuildRequest } from "@/lib/adapters/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST { request, step }: build one transaction of a prepared deposit, fresh, right before the wallet signs it.
 * Returns an unsigned (or, for new LP positions, position-key-signed) transaction; only the user's wallet can complete it.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { request?: BuildRequest; step?: number };
  const step = Number(body.step ?? 0);
  if (!body.request || !Number.isInteger(step) || step < 0 || step > 4) return NextResponse.json({ error: "Bad build request." }, { status: 400 });
  try {
    return NextResponse.json({ transaction: await buildStep(body.request, step) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
