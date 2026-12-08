"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { type Connection, VersionedTransaction } from "@solana/web3.js";
import { ArrowUpRight, Check, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { BorderBeam } from "@/components/ui/border-beam";
import { Button } from "@/components/ui/button";

export interface BuiltTx {
  adapterId: string;
  transactions: string[];
  preview: {
    summary: string;
    steps: string[];
    sends: { symbol: string; amount: number }[];
    receivesEstimate: { symbol: string; amount: number | null }[];
    warnings: string[];
  };
}

type Status = { kind: "idle" } | { kind: "busy"; msg: string } | { kind: "done"; sigs: string[] } | { kind: "error"; msg: string };

function fromBase64(b64: string) {
  return VersionedTransaction.deserialize(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
}

/** Poll signature status over HTTP; the proxied RPC endpoint has no websocket for subscriptions. */
async function waitForConfirmation(connection: Connection, sig: string, timeoutMs = 90_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { value } = await connection.getSignatureStatuses([sig]);
    const st = value[0];
    if (st?.err) throw new Error(`The transaction failed on-chain (${JSON.stringify(st.err)}). Your funds stayed in your wallet, minus the network fee.`);
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Still waiting for confirmation after ${timeoutMs / 1000}s. Check it on Solscan: ${sig}`);
}

const fmt = (n: number | null) => (n === null ? "?" : n.toLocaleString("en-US", { maximumFractionDigits: 6 }));

export function TxCard({ built, onDone }: { built: BuiltTx; onDone?: (sigs: string[]) => void }) {
  const { connection } = useConnection();
  const { sendTransaction, publicKey } = useWallet();
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const p = built.preview;
  const waiting = status.kind === "idle" || status.kind === "busy";

  async function sign() {
    if (!publicKey) return setStatus({ kind: "error", msg: "Connect your wallet to sign. This one is view only." });
    try {
      const sigs: string[] = [];
      for (const [i, b64] of built.transactions.entries()) {
        const tx = fromBase64(b64);
        setStatus({ kind: "busy", msg: `Simulating transaction ${i + 1} of ${built.transactions.length}…` });
        const sim = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
        if (sim.value.err) throw new Error(`The simulation failed, so nothing was sent (${JSON.stringify(sim.value.err)}). Ask the agent to rebuild it.`);
        setStatus({ kind: "busy", msg: "Waiting for your signature in the wallet…" });
        const sig = await sendTransaction(tx, connection);
        setStatus({ kind: "busy", msg: "Confirming on Solana…" });
        await waitForConfirmation(connection, sig);
        sigs.push(sig);
      }
      setStatus({ kind: "done", sigs });
      onDone?.(sigs);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStatus({ kind: "error", msg: /reject/i.test(msg) ? "You declined in the wallet. Nothing was sent." : msg });
    }
  }

  return (
    <div className="relative overflow-hidden rounded-lg border border-rule bg-panel p-4 text-sm">
      {waiting && <BorderBeam size={70} duration={7} colorFrom="#2be37a" colorTo="#f5f5f6" borderWidth={1.5} />}
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{status.kind === "done" ? "Done" : "Ready for your signature"}</h3>
        <span className="text-xs text-chalk-2">via {built.adapterId.replace("-", " ")}</span>
      </div>
      <p className="mt-1 text-chalk-2">{p.summary}</p>

      <dl className="mt-3 grid grid-cols-2 gap-3 rounded-md bg-ink/50 p-3">
        <div>
          <dt className="text-xs text-chalk-2">You send</dt>
          {p.sends.map((s) => (
            <dd key={s.symbol} className="font-medium tabular-nums">
              {fmt(s.amount)} {s.symbol}
            </dd>
          ))}
        </div>
        <div>
          <dt className="text-xs text-chalk-2">You get, estimated</dt>
          {p.receivesEstimate.map((r) => (
            <dd key={r.symbol} className="font-medium tabular-nums">
              {fmt(r.amount)} {r.symbol}
            </dd>
          ))}
        </div>
      </dl>

      <ul className="mt-3 space-y-1 text-xs text-chalk-2">
        {p.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
      {p.warnings.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-caution">
          {p.warnings.map((w) => (
            <li key={w} className="flex gap-1.5">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {w}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {status.kind !== "done" && (
          <Button onClick={sign} disabled={status.kind === "busy"} size="lg" className="px-4">
            Simulate and sign
          </Button>
        )}
        {status.kind === "busy" && <span className="text-xs text-chalk-2" aria-live="polite">{status.msg}</span>}
        {status.kind === "error" && <span className="text-xs text-danger" role="alert">{status.msg}</span>}
        {status.kind === "done" &&
          status.sigs.map((s) => (
            <a key={s} href={`https://solscan.io/tx/${s}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-gain underline">
              <Check className="size-4" aria-hidden /> Confirmed. View on Solscan <ArrowUpRight className="size-3.5" aria-hidden />
            </a>
          ))}
      </div>
      <p className="mt-3 text-[11px] text-chalk-3">The transaction is simulated first. Your wallet asks before anything is sent.</p>
    </div>
  );
}
