"use client";

import { ArrowUpRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { RiskMark } from "./RiskMark";
import { KIND_LABEL, pct, protocolName, splitName, usd, type OppSummary } from "./format";

type State = { kind: "loading" } | { kind: "error"; msg: string } | { kind: "ready"; options: OppSummary[]; total: number };

function Apy({ o }: { o: OppSummary }) {
  if (o.kind === "lp") {
    return (
      <div className="tabular-nums">
        {o.netApyEstimate !== null ? (
          <>
            <span className="font-display text-lg text-gain">{pct(o.netApyEstimate)}</span>
            <span className="text-xs text-chalk-2"> est. net</span>
            <div className="text-xs text-caution">{pct(o.apy)} headline</div>
          </>
        ) : (
          <>
            <span className="font-display text-lg text-caution">{pct(o.apy)}*</span>
            <div className="text-xs text-chalk-2">headline fee APR</div>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="tabular-nums">
      <span className="font-display text-lg text-gain">{pct(o.apy)}</span>
      {o.apyReward ? <div className="text-xs text-chalk-2">{pct(o.apyReward)} from rewards</div> : null}
      {!o.apyReward && o.apyMean30d !== null && <div className="text-xs text-chalk-2">30-day avg {pct(o.apyMean30d)}</div>}
    </div>
  );
}

export function OptionsList({
  address,
  mint,
  symbol,
  total,
  onAsk,
}: {
  address: string;
  mint: string;
  symbol: string;
  total: number;
  onAsk: (q: string) => void;
}) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let live = true;
    fetch(`/api/options?address=${address}&mint=${mint}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? "Couldn't load options.");
        if (live) setState({ kind: "ready", options: j.options, total: j.total });
      })
      .catch((e) => live && setState({ kind: "error", msg: e.message }));
    return () => {
      live = false;
    };
  }, [address, mint]);

  if (state.kind === "loading")
    return (
      <div className="space-y-2 px-4 py-4" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-10 animate-pulse rounded bg-panel" />
        ))}
      </div>
    );
  if (state.kind === "error") return <p className="px-4 py-4 text-sm text-danger">{state.msg}</p>;

  return (
    <div className="@container px-4 pt-1 pb-4">
      <p className="mb-2 text-xs text-chalk-2">
        {state.total > state.options.length
          ? `Best ${state.options.length} of ${state.total} options for ${symbol}, ranked by yield after risk.`
          : `${state.total} ${state.total === 1 ? "option" : "options"} for ${symbol}, ranked by yield after risk.`}
      </p>
      <ul className="divide-y divide-rule/70 @3xl:grid @3xl:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] @3xl:gap-x-8">
        {state.options.map((o, i) => {
          const { title, detail } = splitName(o);
          const rate = o.netApyEstimate ?? o.apy;
          const lead = state.options[0];
          const gap = i === 0 || !lead ? null : rate - (lead.netApyEstimate ?? lead.apy);
          const oneClick = o.oneClick.startsWith("yes");
          return (
            <li key={o.id} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 py-3 @3xl:col-span-5 @3xl:grid-cols-subgrid @3xl:gap-x-8 @3xl:items-center">
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className={`cut-chip font-display mt-0.5 inline-flex h-6 w-9 shrink-0 items-center justify-center text-xs ${i === 0 ? "bg-gain text-ink" : "bg-best text-chalk"}`}
                >
                  P{i + 1}
                </span>
                <div className="min-w-0">
                <div className="truncate text-sm font-medium">{title}</div>
                <div className="truncate text-xs text-chalk-2">
                  {KIND_LABEL[o.kind]}
                  {detail ? ` · ${detail}` : ""}
                  {o.kind !== "lp" && o.deposit.startsWith("swap") ? ` · swaps to ${o.deposit.split("→ ")[1]?.split(",")[0] ?? "another token"}` : ""}
                </div>
                </div>
              </div>
              <div>
                <Apy o={o} />
                {gap !== null && <div className="text-[11px] text-chalk-3 tabular-nums">{gap >= 0 ? "+" : "−"}{Math.abs(gap).toFixed(1)} pts vs P1</div>}
              </div>
              <div className="hidden text-sm text-chalk-2 tabular-nums @3xl:block">{usd(o.tvlUsd)} TVL</div>
              <div className="hidden text-xs text-chalk-2 @3xl:block">
                <RiskMark level={o.risk?.level} />
              </div>
              <div className="col-span-2 flex items-center gap-1.5 @3xl:col-span-1 @3xl:justify-end">
                <Button size="sm" variant="ghost" onClick={() => onAsk(`Explain ${title} (${detail}) for my ${symbol}: real yield and risk. Opportunity id: ${o.id}`)}>
                  Explain
                </Button>
                {/* A fixed-width slot, so "Explain" lines up whether the row has Deposit or an Open link. */}
                <span className="inline-flex justify-end @3xl:min-w-[10rem]">
                {oneClick ? (
                  <Button size="sm" onClick={() => onAsk(`I want to deposit my ${symbol} into ${title}. Opportunity id: ${o.id}. Ask me how much if I haven't said.`)}>
                    Deposit
                  </Button>
                ) : (
                  o.url && (
                    <a
                      href={o.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[0.8rem] font-medium text-chalk-2 hover:bg-panel-2 hover:text-chalk"
                    >
                      Open in {protocolName(o.protocol)} <ArrowUpRight className="size-3.5" aria-hidden />
                    </a>
                  )
                )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
