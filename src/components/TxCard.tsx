"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { type Connection, VersionedTransaction } from "@solana/web3.js";
import { ArrowUpRight, Check, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { BorderBeam } from "@/components/ui/border-beam";
import { Button } from "@/components/ui/button";
import type { BuiltTx } from "@/lib/adapters/types";

export type { BuiltTx };

type Status = { kind: "idle" } | { kind: "busy"; msg: string } | { kind: "done"; sigs: string[] } | { kind: "error"; msg: string };

function fromBase64(b64: string) {
  return VersionedTransaction.deserialize(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** True once the signature is confirmed; throws if it failed on-chain; false if not seen yet. */
async function landed(connection: Connection, sig: string): Promise<boolean> {
  const st = (await connection.getSignatureStatuses([sig], { searchTransactionHistory: true })).value[0];
  if (st?.err) throw new Error(`The transaction failed on-chain (${JSON.stringify(st.err)}). Your funds stayed in your wallet, minus the network fee.`);
  return !!st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized");
}

const EXPIRED =
  "The network didn't pick up the transaction before it expired, so nothing was sent and nothing was charged. Press the button again to retry with a fresh one.";

/**
 * Poll over HTTP (the proxied RPC has no websocket) until the transaction confirms or its blockhash expires.
 * `resend` re-broadcasts the signed bytes while waiting; public RPCs often drop a transaction on the first try.
 */
async function waitForConfirmation(connection: Connection, sig: string, lastValidBlockHeight: number, resend?: () => Promise<unknown>) {
  for (;;) {
    if (await landed(connection, sig)) return;
    if ((await connection.getBlockHeight("confirmed")) > lastValidBlockHeight) {
      // One last look: it may have landed in the final blocks.
      if (await landed(connection, sig)) return;
      throw new Error(EXPIRED);
    }
    await resend?.().catch(() => {});
    await sleep(2000);
  }
}

/** Ask the server to build step `step` fresh (new quote, new blockhash). Falls back to the preview's copy. */
async function freshStep(built: BuiltTx, step: number): Promise<VersionedTransaction> {
  if (!built.request) return fromBase64(built.transactions[step]);
  const res = await fetch("/api/build", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ request: built.request, step }),
  });
  const json = (await res.json()) as { transaction?: string; error?: string };
  if (!res.ok || !json.transaction) throw new Error(json.error ?? `Couldn't prepare the transaction (${res.status}).`);
  return fromBase64(json.transaction);
}

const fmt = (n: number | null) => (n === null ? "?" : n.toLocaleString("en-US", { maximumFractionDigits: 6 }));

export function TxCard({ built, onDone }: { built: BuiltTx; onDone?: (sigs: string[]) => void }) {
  const { connection } = useConnection();
  const { sendTransaction, signTransaction, publicKey } = useWallet();
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const p = built.preview;
  const waiting = status.kind === "idle" || status.kind === "busy";

  async function sign() {
    if (!publicKey) return setStatus({ kind: "error", msg: "Connect your wallet to sign. This one is view only." });
    const sigs: string[] = [];
    try {
      const total = built.steps ?? built.transactions.length;
      for (let i = 0; i < total; i++) {
        const of = total > 1 ? ` ${i + 1} of ${total}` : "";
        setStatus({ kind: "busy", msg: `Preparing a fresh transaction${of}…` });
        // Built now, not when the agent prepared it: a blockhash only lives ~60-90s, and a later step may depend on an earlier one.
        const tx = await freshStep(built, i);
        let lastValidBlockHeight: number;
        if (tx.message.header.numRequiredSignatures === 1) {
          // Only the user signs: safe to stamp the newest blockhash.
          const latest = await connection.getLatestBlockhash("confirmed");
          tx.message.recentBlockhash = latest.blockhash;
          lastValidBlockHeight = latest.lastValidBlockHeight;
        } else {
          // Already signed by a new position's key: the blockhash can't change. The server fetched it seconds ago.
          lastValidBlockHeight = (await connection.getBlockHeight("confirmed")) + 140;
        }
        setStatus({ kind: "busy", msg: `Simulating transaction${of}…` });
        // Simulate exactly what will be signed (no blockhash swap), so a stale or broken transaction can't pass.
        const sim = await connection.simulateTransaction(tx, { sigVerify: false });
        if (sim.value.err) throw new Error(`The simulation failed, so nothing was sent (${JSON.stringify(sim.value.err)}). Ask the agent to rebuild it.`);
        setStatus({ kind: "busy", msg: "Waiting for your signature in the wallet…" });
        let sig: string;
        let resend: (() => Promise<unknown>) | undefined;
        if (signTransaction) {
          const raw = (await signTransaction(tx)).serialize();
          sig = await connection.sendRawTransaction(raw, { maxRetries: 0 });
          resend = () => connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 });
        } else {
          // Wallets that only sign-and-send broadcast it themselves.
          sig = await sendTransaction(tx, connection, { maxRetries: 5 });
        }
        setStatus({ kind: "busy", msg: "Confirming on Solana…" });
        await waitForConfirmation(connection, sig, lastValidBlockHeight, resend);
        sigs.push(sig);
      }
      setStatus({ kind: "done", sigs });
      onDone?.(sigs);
    } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      let msg = /reject/i.test(raw) ? "You declined in the wallet, so that step wasn't sent." : raw;
      // A multi-step deposit can stop halfway; say exactly what already happened.
      if (sigs.length) {
        msg = `Step ${sigs.length} went through (${sigs[sigs.length - 1].slice(0, 8)}…), but the next step didn't: ${msg} Your tokens from the completed step are in your wallet; ask the agent to finish the deposit.`;
        onDone?.(sigs);
      } else if (/reject/i.test(raw)) msg = "You declined in the wallet. Nothing was sent.";
      setStatus({ kind: "error", msg });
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
              {r.amount === null ? r.symbol : `${fmt(r.amount)} ${r.symbol}`}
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
