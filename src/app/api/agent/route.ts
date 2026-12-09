import type Anthropic from "@anthropic-ai/sdk";
import { runAgent } from "@/lib/agent/run";
import { isValidAddress } from "@/lib/data/wallet";
import type { TrackedTx } from "@/lib/engine/positions";

export const runtime = "nodejs";
export const maxDuration = 120;

interface Body {
  messages: Anthropic.MessageParam[];
  wallet?: string | null;
  connected?: boolean;
  tracked?: TrackedTx[];
}

// Streams agent events as newline-delimited JSON.
export async function POST(req: Request) {
  const body = (await req.json()) as Body;
  const wallet = body.wallet && isValidAddress(body.wallet) ? body.wallet : null;
  const tracked = Array.isArray(body.tracked) ? body.tracked.slice(0, 50) : [];
  const ctx = { wallet, canSign: !!(wallet && body.connected), tracked, sources: [], prepared: [] };

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      const send = (e: unknown) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        for await (const ev of runAgent(body.messages ?? [], ctx)) send(ev);
      } catch (e) {
        send({ type: "error", message: e instanceof Error ? e.message : String(e) });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
