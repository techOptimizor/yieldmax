import { config } from "@/lib/config";

export const runtime = "nodejs";

// The browser's wallet connection goes through here, so the RPC key stays on the server
// and public endpoints that refuse browser requests (403) are never hit from the page.
// Only the methods the sign flow and wallet adapter need are forwarded.
const ALLOWED = new Set([
  "getLatestBlockhash",
  "isBlockhashValid",
  "simulateTransaction",
  "sendTransaction",
  "getSignatureStatuses",
  "getBlockHeight",
  "getSlot",
  "getEpochInfo",
  "getBalance",
  "getAccountInfo",
  "getMultipleAccounts",
  "getTokenAccountsByOwner",
  "getFeeForMessage",
  "getMinimumBalanceForRentExemption",
  "getRecentPrioritizationFees",
  "getGenesisHash",
  "getVersion",
]);

type RpcCall = { jsonrpc?: string; id?: unknown; method?: string };

function rejected(call: RpcCall) {
  return { jsonrpc: "2.0", id: call.id ?? null, error: { code: -32601, message: `Method not allowed: ${call.method ?? "?"}` } };
}

export async function POST(req: Request) {
  let body: RpcCall | RpcCall[];
  try {
    body = await req.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const calls = Array.isArray(body) ? body : [body];
  if (calls.length === 0 || calls.length > 20) {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } }, { status: 400 });
  }
  const bad = calls.filter((c) => !c.method || !ALLOWED.has(c.method));
  if (bad.length) {
    const out = calls.map((c) => (ALLOWED.has(c.method ?? "") ? { jsonrpc: "2.0", id: c.id ?? null, error: { code: -32601, message: "Batch rejected" } } : rejected(c)));
    return Response.json(Array.isArray(body) ? out : out[0], { status: 403 });
  }

  const upstream = await fetch(config.solanaRpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await upstream.text();
  return new Response(text, { status: upstream.status, headers: { "content-type": "application/json" } });
}
