"use client";

import { Check, CircleDashed, SendHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { TxCard, type BuiltTx } from "./TxCard";
import { readTracked, recordTracked } from "@/lib/client/tracked";

type Step = {
  id: string;
  name: string;
  /** Undefined while the model is still writing the call's arguments. */
  input?: Record<string, unknown>;
  startedAt: number;
  ok?: boolean;
  preview?: string;
  summary?: string;
  ms?: number;
};
type Item =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string; streaming: boolean }
  | { kind: "steps"; steps: Step[] }
  | { kind: "tx"; built: BuiltTx }
  | { kind: "sources"; sources: { provider: string; endpoint: string }[] }
  | { kind: "error"; text: string };

// What each tool does, while running and once done, and where its data comes from.
const TOOL_INFO: Record<string, { running: (i: Record<string, unknown>) => string; done: (i: Record<string, unknown>) => string; from: string | ((s: Step) => string) }> = {
  get_holdings: { running: () => "Reading wallet balances", done: () => "Read wallet balances", from: "Solana RPC · CoinGecko" },
  find_opportunities: {
    running: (i) => (i.search ? `Searching for “${String(i.search)}”` : i.token ? `Scanning yield options for ${String(i.token)}` : "Scanning yield options for every token"),
    done: (i) => (i.search ? `Searched for “${String(i.search)}”` : i.token ? `Scanned yield options for ${String(i.token)}` : "Scanned yield options for every token"),
    from: "DefiLlama · Meteora · CoinGecko",
  },
  explain_opportunity: { running: () => "Analyzing yield, risk and impermanent loss", done: () => "Analyzed yield, risk and impermanent loss", from: "CoinGecko · Meteora" },
  assess_token_risk: { running: () => "Checking token security", done: () => "Checked token security", from: "CoinGecko" },
  list_adapters: { running: () => "Listing one-click protocols", done: () => "Listed one-click protocols", from: "YieldMax" },
  prepare_deposit: {
    running: (i) => `Building the deposit${i.amount ? ` for ${String(i.amount)}` : ""}`,
    done: (i) => `Built the deposit${i.amount ? ` for ${String(i.amount)}` : ""}`,
    // Name only the protocols this deposit actually uses, read from the tool result.
    from: (s) => {
      const adapter = /"adapter":"([a-z-]+)"/.exec(s.preview ?? "")?.[1];
      if (!adapter) return "Jupiter · Kamino · Meteora";
      if (adapter.startsWith("meteora")) return /"transactionsToSign":2/.test(s.preview ?? "") ? "Jupiter · Meteora" : "Meteora";
      if (adapter.startsWith("kamino")) return "Kamino";
      return "Jupiter";
    },
  },
  get_positions: { running: () => "Reading your positions", done: () => "Read your positions", from: "Kamino · Meteora · Solana RPC" },
  get_token_context: { running: () => "Reading news and order flow", done: () => "Read news and order flow", from: "CoinGecko news · GeckoTerminal" },
  check_transaction: { running: () => "Looking up the transaction", done: () => "Looked up the transaction", from: "Solana RPC" },
};

function stepFrom(s: Step): string | undefined {
  const f = TOOL_INFO[s.name]?.from;
  return typeof f === "function" ? f(s) : f;
}

function stepLabel(s: Step): string {
  const info = TOOL_INFO[s.name];
  if (!info) return s.name.replaceAll("_", " ");
  return s.ok === undefined ? info.running(s.input ?? {}) : info.done(s.input ?? {});
}

function seconds(ms: number): string {
  return ms < 1000 ? "<1s" : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)}s`;
}

/** Re-renders every 100ms while `on`, so running steps show a live timer. */
function useTick(on: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set((n) => n + 1), 100);
    return () => clearInterval(t);
  }, [on]);
}

function Steps({ steps }: { steps: Step[] }) {
  const running = steps.some((s) => s.ok === undefined);
  useTick(running);
  return (
    <ol className="space-y-2 border-l border-rule pl-3">
      {steps.map((s) => (
        <li key={s.id} className="animate-in fade-in slide-in-from-left-1 text-xs duration-300">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-start gap-2 text-chalk-2 hover:text-chalk">
              {s.ok === undefined ? (
                <CircleDashed className="mt-px size-3.5 shrink-0 animate-spin text-gain [animation-duration:1.6s]" aria-label="Running" />
              ) : s.ok ? (
                <Check className="mt-px size-3.5 shrink-0 text-gain" aria-label="Done" />
              ) : (
                <X className="mt-px size-3.5 shrink-0 text-danger" aria-label="Failed" />
              )}
              <span className="min-w-0 flex-1">
                <span className={s.ok === undefined ? "text-chalk" : undefined}>
                  {stepLabel(s)}
                  {s.ok === undefined && "…"}
                </span>
                <span className="ml-2 font-mono text-[11px] text-chalk-3 tabular-nums">
                  {seconds(s.ms ?? Date.now() - s.startedAt)}
                </span>
                <span className="block text-[11px] text-chalk-3">
                  {s.summary ? (
                    <span className={s.ok === false ? "text-danger" : "text-chalk-2"}>{s.summary}</span>
                  ) : (
                    stepFrom(s)
                  )}
                  {s.summary && TOOL_INFO[s.name] && <span> · {stepFrom(s)}</span>}
                </span>
              </span>
            </summary>
            <div className="mt-1 ml-5.5 space-y-1 font-mono text-[11px] break-all text-chalk-3">
              <div>
                {s.name}({s.input ? JSON.stringify(s.input) : "…"})
              </div>
              {s.preview && <div>{s.preview.length >= 400 ? `${s.preview}…` : s.preview}</div>}
            </div>
          </details>
        </li>
      ))}
    </ol>
  );
}

function Thinking({ label }: { label: string }) {
  return (
    <div className="animate-in fade-in flex items-center gap-2 text-xs text-chalk-2 duration-300" role="status">
      <span className="dot-wave inline-flex gap-1" aria-hidden>
        <span className="size-1.5 rounded-full bg-gain" />
        <span className="size-1.5 rounded-full bg-gain" />
        <span className="size-1.5 rounded-full bg-gain" />
      </span>
      {label}
    </div>
  );
}

/**
 * Reveals streamed text at a steady pace, so replies read as typed rather than landing in bursts.
 * Speeds up when it falls behind, and shows everything at once for reduced motion.
 */
function useTyped(text: string, active: boolean): string {
  const [shown, setShown] = useState(active ? 0 : text.length);
  const target = useRef(text.length);
  target.current = text.length;
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(Number.MAX_SAFE_INTEGER);
      return;
    }
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      setShown((n) => {
        const backlog = target.current - n;
        if (backlog <= 0) return n;
        // The model sends text in bursts; spread each burst over about a second and a half.
        // 50 chars/s at rest, faster with a backlog so it never lags far behind.
        const rate = 0.05 + backlog / 1500;
        return Math.min(target.current, n + Math.max(1, Math.round(rate * dt)));
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);
  return text.slice(0, shown);
}

function AssistantText({ text, streaming, className }: { text: string; streaming: boolean; className: string }) {
  const typed = useTyped(text, streaming);
  const typing = streaming || typed.length < text.length;
  return (
    <div className={`${className} ${typing ? "typing" : ""}`} aria-busy={typing}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{typed || " "}</ReactMarkdown>
    </div>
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
  /** What the agent is doing between visible output: null once it is writing or a step is showing. */
  const [phase, setPhase] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  /** True while the user is at the bottom: new output then keeps the view pinned there. */
  const pinned = useRef(true);

  useEffect(() => {
    const box = scrollRef.current;
    const content = contentRef.current;
    if (!box || !content) return;
    const ro = new ResizeObserver(() => {
      if (pinned.current) box.scrollTop = box.scrollHeight;
    });
    ro.observe(content);
    return () => ro.disconnect();
  }, []);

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

  function patchStep(id: string, patch: Partial<Step>) {
    setItems((x) => x.map((it) => (it.kind === "steps" ? { ...it, steps: it.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) } : it)));
  }

  /** Ends the reply being written, so the caret stops. */
  function closeText(x: Item[]): Item[] {
    return x.map((it) => (it.kind === "assistant" && it.streaming ? { ...it, streaming: false } : it));
  }

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setPhase("Thinking");
    pinned.current = true;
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
          if (ev.type === "thinking") {
            setItems(closeText);
            setPhase((p) => p ?? "Thinking");
          } else if (ev.type === "text_start") {
            setPhase(null);
            setItems((x) => [...closeText(x), { kind: "assistant", text: "", streaming: true }]);
          } else if (ev.type === "delta") {
            setItems((x) => {
              const i = x.findLastIndex((it) => it.kind === "assistant" && it.streaming);
              if (i < 0) return [...x, { kind: "assistant", text: ev.text, streaming: true }];
              const it = x[i] as Extract<Item, { kind: "assistant" }>;
              return [...x.slice(0, i), { ...it, text: it.text + ev.text }, ...x.slice(i + 1)];
            });
          } else if (ev.type === "tool_start") {
            setPhase(null);
            setItems(closeText);
            addStep({ id: ev.id, name: ev.name, startedAt: Date.now() });
          } else if (ev.type === "tool_call") patchStep(ev.id, { input: ev.input ?? {}, startedAt: Date.now() });
          else if (ev.type === "tool_result") {
            patchStep(ev.id, { ok: ev.ok, preview: ev.preview, summary: ev.summary, ms: ev.ms });
            setPhase("Reading the results");
          } else if (ev.type === "tx") {
            setItems((x) => [...x, { kind: "tx", built: ev.built }]);
            onTxReady();
          } else if (ev.type === "sources" && ev.sources.length) setItems((x) => [...x, { kind: "sources", sources: ev.sources }]);
          else if (ev.type === "error") setItems((x) => [...closeText(x), { kind: "error", text: ev.message }]);
          else if (ev.type === "done") setHistory(ev.messages);
        }
      }
    } catch (e) {
      setItems((x) => [...x, { kind: "error", text: e instanceof Error ? e.message : String(e) }]);
    } finally {
      setItems(closeText);
      setPhase(null);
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
          {busy ? (phase ?? "Working") + "…" : wallet ? (connected ? "Can prepare deposits" : "View only") : "No wallet yet"}
        </span>
      </div>

      <div
        ref={scrollRef}
        onScroll={(e) => {
          const b = e.currentTarget;
          pinned.current = b.scrollHeight - b.scrollTop - b.clientHeight < 48;
        }}
        className="min-h-0 flex-1 overflow-y-auto px-5 py-5"
      >
        <div ref={contentRef} className="space-y-5">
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
          if (it.kind === "assistant" && !it.text.trim() && !it.streaming) return null;
          switch (it.kind) {
            case "user":
              return (
                <p key={i} className="ml-auto w-fit max-w-[85%] rounded-lg bg-panel px-3 py-2 text-sm wrap-anywhere">
                  {it.text}
                </p>
              );
            case "assistant":
              return (
                <AssistantText key={i} text={it.text} streaming={it.streaming} className={MARKDOWN} />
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
        {busy && phase && <Thinking label={phase} />}
        </div>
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
