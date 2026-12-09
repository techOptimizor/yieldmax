"use client";

import { ExternalLink, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { readTracked } from "@/lib/client/tracked";
import type { KaminoPosition } from "@/lib/data/kamino";
import type { Positions as PositionsData, TokenPosition } from "@/lib/engine/positions";
import { cn } from "@/lib/utils";
import { amount, pct, usd } from "./format";

const STEP = "odd:bg-panel even:bg-panel-alt";
// Two columns when the section is narrow (text left, numbers right); four when it has room.
const GRID = "grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 @2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1.7fr)_7rem_9rem] @2xl:items-center @2xl:gap-y-0";
const C_POS = "col-start-1 row-start-1";
const C_HOLD = "col-start-1 row-start-2 @2xl:col-start-2 @2xl:row-start-1";
const C_VALUE = "col-start-2 row-start-1 text-right @2xl:col-start-3";
const C_PNL = "col-start-2 row-start-2 text-right @2xl:col-start-4 @2xl:row-start-1";

function signedUsd(n: number | null): string {
  if (n === null) return "—";
  if (Math.abs(n) < 0.01) return n === 0 ? "$0.00" : `${n > 0 ? "+" : "−"}<$0.01`;
  return `${n > 0 ? "+" : "−"}${usd(Math.abs(n))}`;
}

function signedAmount(n: number, symbol: string): string {
  const digits = Math.abs(n) < 0.001 ? 6 : 4;
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)} ${symbol}`;
}

const tone = (n: number | null) => (n === null || Math.abs(n) < 0.005 ? "text-chalk-2" : n > 0 ? "text-gain" : "text-danger");

export function Positions({ address, refreshKey, onAsk }: { address: string; refreshKey: number | null; onAsk: (q: string) => void }) {
  const [data, setData] = useState<PositionsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/positions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address, tracked: readTracked(address) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
      setData(json);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [address]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const count = (data?.kamino.length ?? 0) + (data?.tokens.length ?? 0);

  return (
    <section aria-labelledby="positions-h" className="@container space-y-3 px-4 pb-10 md:px-8">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="positions-h" className="font-display-wide text-lg font-semibold tracking-tight">
          Positions
        </h2>
        {data && count > 0 && (
          <p className="text-sm text-chalk-2">
            <span className="font-display text-base text-chalk tabular-nums">{usd(data.totalValueUsd)}</span> in {count}{" "}
            {count === 1 ? "position" : "positions"}
            {data.totalPnlUsd !== null && (
              <>
                {" · "}
                <span className={cn("font-display text-base tabular-nums", tone(data.totalPnlUsd))}>{signedUsd(data.totalPnlUsd)}</span> PnL
              </>
            )}
          </p>
        )}
        <button onClick={load} disabled={loading} className="ml-auto inline-flex items-center gap-1 rounded px-1 text-xs text-chalk-2 hover:text-chalk disabled:opacity-50">
          <RefreshCw className={cn("size-3.5", loading && "animate-spin motion-reduce:animate-none")} aria-hidden />
          <span className="sr-only sm:not-sr-only">Refresh</span>
        </button>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-chalk-2">
          Couldn&apos;t load positions: {error}{" "}
          <button onClick={load} className="text-chalk underline underline-offset-2">
            Try again
          </button>
        </p>
      ) : !data ? (
        <div className="gloss-panel overflow-hidden rounded-lg border border-rule" aria-busy>
          {[0, 1].map((i) => (
            <div key={i} className={cn("h-16 animate-pulse motion-reduce:animate-none", STEP)} />
          ))}
        </div>
      ) : count === 0 ? (
        <p className="max-w-[60ch] text-sm text-chalk-2">
          No open positions yet. Kamino deposits appear here on their own; tokens you buy through YieldMax appear after your first one.
        </p>
      ) : (
        <div className="gloss-panel overflow-hidden rounded-lg border border-rule" role="table" aria-label="Open positions">
          <div className={cn(GRID, "!hidden border-b border-rule bg-ink/60 px-5 py-2.5 text-[11px] font-semibold tracking-[0.04em] text-chalk-2 uppercase @2xl:!grid")} role="row">
            <span className={C_POS}>Position</span>
            <span className={C_HOLD}>Holding</span>
            <span className={C_VALUE}>Value</span>
            <span className={C_PNL}>PnL</span>
          </div>
          {data.kamino.map((p) => (
            <KaminoRow key={p.obligation} p={p} onAsk={onAsk} />
          ))}
          {data.tokens.map((t) => (
            <TokenRow key={t.signature} t={t} />
          ))}
        </div>
      )}

      {data?.notes.map((n) => (
        <p key={n} className="text-xs text-chalk-3">
          {n}
        </p>
      ))}
    </section>
  );
}

function KaminoRow({ p, onAsk }: { p: KaminoPosition; onAsk: (q: string) => void }) {
  const risky = p.borrows.length > 0 && p.liquidationLtv > 0 && p.loanToValue / p.liquidationLtv > 0.85;
  return (
    <div className={cn(GRID, STEP, "px-5 py-4")} role="row">
      <div className={cn(C_POS, "min-w-0")}>
        <p className="truncate font-medium">Kamino · {p.marketName}</p>
        <p className="text-xs text-chalk-2">
          {p.kind === "Vanilla" ? "Lending" : p.kind}
          {" · "}
          <a
            href="https://app.kamino.finance/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 hover:text-chalk"
          >
            Open in Kamino <ExternalLink className="size-3" aria-hidden />
          </a>
          {" · "}
          <button onClick={() => onAsk(`How is my Kamino ${p.marketName} position doing?`)} className="hover:text-chalk">
            Ask
          </button>
        </p>
      </div>
      <div className={cn(C_HOLD, "min-w-0 space-y-0.5 text-sm")}>
        {p.deposits.map((d) => (
          <p key={d.reserve}>
            {d.symbol} <span className="text-chalk-2">{usd(d.valueUsd)}</span>
            {d.supplyApy !== null && <span className="text-gain"> earning {pct(d.supplyApy)}</span>}
          </p>
        ))}
        {p.borrows.map((b) => (
          <p key={b.reserve} className="text-chalk-2">
            Borrowed {b.symbol} {usd(b.valueUsd)}
            {b.borrowApy !== null && <> at {pct(b.borrowApy)}</>}
          </p>
        ))}
        {p.borrows.length > 0 && (
          <p className={cn("text-xs", risky ? "text-caution" : "text-chalk-3")}>
            Loan-to-value {pct(p.loanToValue * 100)}, liquidated at {pct(p.liquidationLtv * 100)}
            {risky && ": close to liquidation"}
          </p>
        )}
      </div>
      <p className={cn(C_VALUE, "font-display text-xl tabular-nums")}>{usd(p.netValueUsd)}</p>
      <div className={C_PNL}>
        {p.pnl ? (
          <>
            <p className={cn("font-display text-xl tabular-nums", tone(p.pnl.usd))}>{signedUsd(p.pnl.usd)}</p>
            <p className="text-xs text-chalk-2">
              {signedAmount(p.pnl.sol, "SOL")} · in {usd(p.pnl.investedUsd)}
              {p.pnl.partial && <span title="Kamino estimated some fees"> · est.</span>}
            </p>
          </>
        ) : (
          <p className="text-sm text-chalk-3">Not available</p>
        )}
      </div>
    </div>
  );
}

function TokenRow({ t }: { t: TokenPosition }) {
  return (
    <div className={cn(GRID, STEP, "px-5 py-4")} role="row">
      <div className={cn(C_POS, "min-w-0")}>
        <p className="truncate font-medium">{t.symbol} · bought with YieldMax</p>
        <p className="text-xs text-chalk-2">
          {t.openedAt ? new Date(t.openedAt).toLocaleDateString([], { month: "short", day: "numeric" }) : "Date unknown"}
          {" · "}
          <a href={`https://solscan.io/tx/${t.signature}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:text-chalk">
            Transaction <ExternalLink className="size-3" aria-hidden />
          </a>
        </p>
      </div>
      <div className={cn(C_HOLD, "min-w-0 space-y-0.5 text-sm")}>
        <p className="truncate">
          {amount(t.amount)} {t.symbol} <span className="text-chalk-2">for {amount(t.sent.amount)} {t.sent.symbol}</span>
        </p>
        {t.valueInSent !== null && (
          <p className="truncate text-xs text-chalk-2">
            Worth {t.valueInSent.toFixed(t.valueInSent < 1 ? 6 : 4)} {t.sent.symbol} now
          </p>
        )}
      </div>
      <p className={cn(C_VALUE, "font-display text-xl tabular-nums")}>{usd(t.valueUsd)}</p>
      <div className={C_PNL}>
        {t.pnlInSent !== null ? (
          <>
            <p className={cn("font-display text-xl tabular-nums", tone(t.pnlUsd))}>{signedUsd(t.pnlUsd)}</p>
            <p className="text-xs text-chalk-2">
              {signedAmount(t.pnlInSent, t.sent.symbol)} vs keeping {t.sent.symbol}
            </p>
          </>
        ) : (
          <p className="text-sm text-chalk-3">Partly sold</p>
        )}
      </div>
    </div>
  );
}
