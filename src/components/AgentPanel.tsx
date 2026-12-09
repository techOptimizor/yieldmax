"use client";

import { Check, CircleDashed, SendHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { TxCard, type BuiltTx } from "./TxCard";
import { readTracked, recordTracked } from "@/lib/client/tracked";

type Step = { id: string; name: string; input: Record<string, unknown>; ok?: boolean; preview?: string };
type Item =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string }
  | { kind: "steps"; steps: Step[] }
  | { kind: "tx"; built: BuiltTx }
  | { kind: "sources"; sources: { provider: string; endpoint: string }[] }
  | { kind: "error"; text: string };

function stepLabel(s: Step): string {
  const i = s.input ?? {};
  switch (s.name) {
    case "get_holdings":
      return "Read wallet balances and priced them with CoinGecko";
    case "find_opportunities":
      return i.token ? `Scanned yield options for ${String(i.token)}` : "Scanned yield options for every token";
    case "explain_opportunity":
      return "Analyzed yield, risk and impermanent loss for one option";
    case "assess_token_risk":
      return "Checked token security on CoinGecko";
    case "list_adapters":
      return "Listed protocols that support one-click deposits";
    case "prepare_deposit":
      return `Built a transaction for ${String(i.amount ?? "")}`.trim();
    default:
      return s.name.replaceAll("_", " ");
  }
}

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="space-y-1.5 border-l border-rule pl-3">
      {steps.map((s) => (
        <li key={s.id} className="text-xs">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-start gap-2 text-chalk-2 hover:text-chalk">
              {s.ok === undefined ? (
                <CircleDashed className="mt-px size-3.5 shrink-0 animate-spin text-chalk-2 [animation-duration:2.4s]" aria-label="Running" />
              ) : s.ok ? (
                <Check className="mt-px size-3.5 shrink-0 text-gain" aria-label="Done" />
              ) : (
                <X className="mt-px size-3.5 shrink-0 text-danger" aria-label="Failed" />
              )}
              <span>{stepLabel(s)}</span>
            </summary>
            <div className="mt-1 ml-5.5 space-y-1 font-mono text-[11px] break-all text-chalk-3">
              <div>
                {s.name}({JSON.stringify(s.input)})
              </div>
              {s.preview && <div>{s.preview.length >= 400 ? `${s.preview}…` : s.preview}</div>}
            </div>
          </details>
        </li>
      ))}
    </ol>
  );
}

function Sources({ sources }: { sources: { provider: string; endpoint: string }[] }) {
  const byProvider = new Map<string, string[]>();
  for (const s of sources) byProvider.set(s.provider, [...(byProvider.get(s.provider) ?? []), s.endpoint]);
  return (
    <details className="text-xs text-chalk-2">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-1.5">
        <span>Sources</span>
        {[...byProvider.entries()].map(([p, eps]) => (
          <span key={p} className="rounded border border-rule px-1.5 py-0.5">
            {p} · {eps.length}
          </span>
        ))}
      </summary>
      <ul className="mt-1.5 space-y-0.5 font-mono text-[11px] text-chalk-3">
        {sources.map((s) => (
          <li key={s.provider + s.endpoint} className="break-all">
            {s.provider} {s.endpoint}
          </li>
        ))}
      </ul>
    </details>
  );
}

const MARKDOWN =
  "max-w-none text-sm leading-relaxed wrap-anywhere [&_a]:text-gain [&_a]:underline [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_strong]:font-semibold [&_table]:my-3 [&_table]:w-full [&_table]:text-xs [&_td]:border-b [&_td]:border-rule [&_td]:py-1.5 [&_td]:pr-2 [&_th]:border-b [&_th]:border-rule [&_th]:py-1.5 [&_th]:pr-2 [&_th]:text-left [&_th]:font-medium [&_th]:text-chalk-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_h3]:mt-3 [&_h3]:font-semibold";

export function AgentPanel({
  wallet,
  connected,
  pending,
  onPendingUsed,
  onTxReady,
  onTxSent,
  onTrySample,
}: {
  wallet: string | null;
  connected: boolean;
  pending: string | null;
  onPendingUsed: () => void;
  onTxReady: () => void;
  /** Called once the wallet's transaction is confirmed, so the page can rescan balances. */
  onTxSent?: () => void;
  onTrySample: () => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [history, setHistory] = useState<unknown[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [items, busy]);

  useEffect(() => {
    if (pending && !busy) {
      void send(pending);
      onPendingUsed();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  function addStep(step: Step) {
    setItems((x) => {
      const last = x[x.length - 1];
      if (last?.kind === "steps") return [...x.slice(0, -1), { kind: "steps", steps: [...last.steps, step] }];
      return [...x, { kind: "steps", steps: [step] }];
    });
  }

  function finishStep(id: string, ok: boolean, preview: string) {
    setItems((x) => x.map((it) => (it.kind === "steps" ? { ...it, steps: it.steps.map((s) => (s.id === id ? { ...s, ok, preview } : s)) } : it)));
  }

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setInput("");
    setItems((x) => [...x, { kind: "user", text }]);
    const messages = [...history, { role: "user", content: text }];
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages, wallet, connected, tracked: readTracked(wallet) }),
      });
      if (!res.body) throw new Error("The agent didn't respond. Try again in a moment.");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "text") setItems((x) => [...x, { kind: "assistant", text: ev.text }]);
          else if (ev.type === "tool_call") addStep({ id: ev.id, name: ev.name, input: ev.input ?? {} });
          else if (ev.type === "tool_result") finishStep(ev.id, ev.ok, ev.preview);
          else if (ev.type === "tx") {
            setItems((x) => [...x, { kind: "tx", built: ev.built }]);
            onTxReady();
          } else if (ev.type === "sources" && ev.sources.length) setItems((x) => [...x, { kind: "sources", sources: ev.sources }]);
          else if (ev.type === "error") setItems((x) => [...x, { kind: "error", text: ev.message }]);
          else if (ev.type === "done") setHistory(ev.messages);
        }
      }
    } catch (e) {
      setItems((x) => [...x, { kind: "error", text: e instanceof Error ? e.message : String(e) }]);
    } finally {
      setBusy(false);
    }
  }

  const suggestions = wallet
    ? ["Where can my tokens earn right now?", "What's the safest yield for my biggest holding?", "Is the top LP pool worth it after impermanent loss?"]
    : [];

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel/40">
      <div className="flex items-baseline justify-between border-b border-rule px-5 py-3">
        <h2 className="font-display-wide inline-flex items-center gap-2 text-base">
          <span className={`size-2 rounded-full ${busy ? "bg-gain" : "bg-chalk-3"}`} aria-hidden />
          Agent
        </h2>
        <span className="text-xs text-chalk-2" aria-live="polite">
          {busy ? "Working…" : wallet ? (connected ? "Can prepare deposits" : "View only") : "No wallet yet"}
        </span>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {items.length === 0 && (
          <div className="space-y-4">
            <p className="max-w-[40ch] text-sm text-chalk-2">
              Ask about any token in the wallet. The agent checks live data, shows each step it takes, and cites where every number
              came from. It prepares deposits; you sign them.
            </p>
            {suggestions.length > 0 ? (
              <div className="flex flex-col items-start gap-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="rounded-md border border-rule px-3 py-2 text-left text-sm hover:border-chalk-3 hover:bg-panel"
                  >
                    {s}
                  </button>
                ))}
              </div>
            ) : (
              <Button variant="outline" onClick={onTrySample}>
                Try a sample wallet
              </Button>
            )}
          </div>
        )}

        {items.map((it, i) => {
          switch (it.kind) {
            case "user":
              return (
                <p key={i} className="ml-auto w-fit max-w-[85%] rounded-lg bg-panel px-3 py-2 text-sm wrap-anywhere">
                  {it.text}
                </p>
              );
            case "assistant":
              return (
                <div key={i} className={MARKDOWN}>
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{it.text}</ReactMarkdown>
                </div>
              );
            case "steps":
              return <Steps key={i} steps={it.steps} />;
            case "tx":
              return <TxCard key={i} built={it.built} onDone={(sigs) => {
                    if (wallet) recordTracked(wallet, sigs[sigs.length - 1], it.built);
                    onTxSent?.();
                    send(`I signed it. Signature: ${sigs.join(", ")}`);
                  }} />;
            case "sources":
              return <Sources key={i} sources={it.sources} />;
            case "error":
              return (
                <p key={i} role="alert" className="text-sm text-danger">
                  {it.text}
                </p>
              );
          }
        })}
        <div ref={endRef} />
      </div>

      <form
        className="flex items-center gap-2 border-t border-rule p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <label htmlFor="agent-input" className="sr-only">
          Message the agent
        </label>
        <input
          id="agent-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={wallet ? "Ask about your yields" : "Add a wallet to get started"}
          className="h-10 min-w-0 flex-1 rounded-md border border-rule bg-ink px-3 text-sm placeholder:text-chalk-3 focus:border-best-ink focus:outline-none"
        />
        <Button type="submit" size="icon-lg" disabled={busy || !input.trim()} aria-label="Send">
          <SendHorizontal />
        </Button>
      </form>
    </div>
  );
}
