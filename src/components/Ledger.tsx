"use client";

import { ChevronDown, RefreshCw } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { OptionsList } from "./OptionsList";
import { RiskMark } from "./RiskMark";
import { amount, pct, shortAddr, splitName, usd, type OppSummary, type ScanResult } from "./format";

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(m.matches);
    const on = () => setReduced(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduced;
}

const LOW = new Set(["very-low", "low"]);
const YEAR_SECONDS = 365 * 24 * 3600;

function lowRiskEarnings(data: ScanResult) {
  let earn = 0;
  let covered = 0;
  for (const r of data.results) {
    const h = data.holdings.find((x) => x.mint === r.mint);
    if (!h?.valueUsd || !r.safer || !LOW.has(r.safer.risk?.level ?? "")) continue;
    earn += (h.valueUsd * r.safer.apy) / 100;
    covered += h.valueUsd;
  }
  return { earn, covered };
}

/** Wallet value that has somewhere to earn: tokens with no yield option at all (often illiquid, oddly priced) are left out. */
function earnableTotal(data: ScanResult) {
  let total = 0;
  for (const r of data.results) {
    if (!r.safer && !r.higherYield) continue;
    total += data.holdings.find((x) => x.mint === r.mint)?.valueUsd ?? 0;
  }
  return total;
}

/** The other end of the race: each token in its highest-yield option. LP rates use the net estimate when there is one. */
function topEarnings(data: ScanResult) {
  let earn = 0;
  let headline = false;
  for (const r of data.results) {
    const h = data.holdings.find((x) => x.mint === r.mint);
    const best = [r.safer, r.higherYield]
      .filter((o): o is NonNullable<typeof o> => !!o)
      .map((o) => ({ o, rate: o.netApyEstimate ?? o.apy }))
      .sort((a, b) => b.rate - a.rate)[0];
    if (!h?.valueUsd || !best) continue;
    earn += (h.valueUsd * best.rate) / 100;
    if (best.o.kind === "lp" && best.o.netApyEstimate === null) headline = true;
  }
  return { earn, headline };
}

const money = (n: number) => usd(n, false).replace(/\.00$/, "");

/** What the yearly rate would have earned since the page opened, ticking live. */
function LiveClock({ perYear, reduced }: { perYear: number; reduced: boolean }) {
  const start = useRef(Date.now());
  const [now, setNow] = useState(start.current);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), reduced ? 1000 : 100);
    return () => window.clearInterval(id);
  }, [reduced]);
  const earned = ((now - start.current) / 1000) * (perYear / YEAR_SECONDS);
  const decimals = perYear >= 1_000_000 ? 4 : 5;
  return (
    <span className="font-display text-gain" aria-hidden>
      +${earned.toFixed(decimals)}
    </span>
  );
}

/** The idle-money sentence: what the wallet could earn a year at low risk. */
export function RaceSentence({ data, compact }: { data: ScanResult; compact?: boolean }) {
  const reduced = useReducedMotion();
  const total = earnableTotal(data);
  const { earn, covered } = lowRiskEarnings(data);
  const top = topEarnings(data);
  // Only worth a second line when chasing yield is meaningfully more than the safe line.
  const showTop = top.earn >= 0.01 && top.earn > earn * 1.2;
  const topLine = showTop ? (
    <p className={`max-w-[44ch] font-semibold text-chalk-2 ${compact ? "text-base" : "text-lg"}`}>
      Up to <span className="font-display text-[1.3em] leading-none text-caution">{money(top.earn)}{top.headline && "*"}</span> a year if
      you take the highest yields, at more risk.{compact && top.headline && " Pool fee rates, before impermanent loss."}
    </p>
  ) : null;

  if (earn < 0.01) {
    return (
      <div className="space-y-3">
        <p className="max-w-[40ch] text-[28px] leading-[1.2] font-semibold text-balance">
          We found no low-risk yield for these tokens yet. Each row below shows what the token can do.
        </p>
        {topLine}
      </div>
    );
  }
  // Small wallets earn cents; show them rather than rounding to $0.
  const places = earn < 10 ? 2 : 0;
  const earnRounded = Number(earn.toFixed(places));
  return (
    <div className="space-y-3">
      <p
        className={`max-w-[24ch] leading-[1.08] font-semibold tracking-[-0.02em] text-balance ${compact ? "text-[clamp(22px,2.4vw,30px)]" : "text-[clamp(28px,3.4vw,44px)]"}`}
      >
        {compact ? "This" : "Your"} {usd(total, false)} could be earning{" "}
        <span className="font-display text-[1.25em] leading-none whitespace-nowrap text-gain">
          $
          {reduced ? (
            earnRounded.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places })
          ) : (
            <NumberTicker value={earnRounded} decimalPlaces={places} className="tracking-normal text-gain dark:text-gain" />
          )}
        </span>{" "}
        a year at low risk.
      </p>
      {topLine}
      {!compact && (
        <p className="max-w-[68ch] text-sm text-chalk-2">
          Based on the safest option for each token{covered < total * 0.98 ? ` (covers ${usd(covered, false)} of it)` : ""}. Yields
          from DefiLlama and Meteora, prices and risk data from CoinGecko.
        </p>
      )}
    </div>
  );
}

/** Broadcast timing strip across the top of the tower: the live earnings clock. */
export function LiveStrip({ data }: { data: ScanResult }) {
  const reduced = useReducedMotion();
  const { earn } = lowRiskEarnings(data);
  if (earn < 1) return null;
  return (
    <div className="gloss-band flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-rule bg-panel-2 px-5 py-2.5 text-chalk">
      <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.06em] uppercase">
        <span className="size-2 rounded-full bg-gain" aria-hidden />
        Live
      </span>
      <span className="text-xs text-chalk-2">Earned at that rate since you opened this page</span>
      <span className="text-2xl leading-none">
        <LiveClock perYear={earn} reduced={reduced} />
      </span>
      <span className="ml-auto font-display text-sm text-chalk">
        {usd(earn / 365, false)}/day · {usd(earn / 12, false)}/month
      </span>
    </div>
  );
}

/** Log scale, so a 6% stake and a 200% LP both read on the same track. */
function barWidth(apy: number, max: number) {
  if (max <= 0) return 0;
  return Math.max(4, Math.min(100, (Math.log1p(apy) / Math.log1p(max)) * 100));
}

function OptionCell({
  o,
  label,
  max,
  best,
  gapFrom,
  i,
}: {
  o: OppSummary | null;
  label: string;
  max: number;
  best: boolean;
  gapFrom?: OppSummary | null;
  i: number;
}) {
  if (!o) return <span className="text-sm text-chalk-3">None found</span>;
  const { title, detail } = splitName(o);
  const headlineOnly = o.kind === "lp" && o.netApyEstimate === null;
  const rate = o.netApyEstimate ?? o.apy;
  const tone = best ? "text-gain" : headlineOnly ? "text-caution" : "text-gain";
  const fill = best ? "lit-bar" : headlineOnly ? "bg-caution" : "bg-gain";
  const gap = gapFrom ? rate - (gapFrom.netApyEstimate ?? gapFrom.apy) : null;
  return (
    <div className="min-w-0" aria-label={label}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className={`font-display text-[26px] leading-none ${tone}`}>
          {pct(rate)}
          {headlineOnly && <span aria-label="headline APR">*</span>}
        </span>
        {best && <span className="best-chip cut-chip bg-gain/15 px-2 py-0.5 whitespace-nowrap text-[11px] font-semibold text-gain">Best line</span>}
        {gap !== null && gap > 0 && <span className="font-display text-sm whitespace-nowrap text-chalk-2">+{gap.toFixed(gap >= 10 ? 0 : 1)} pts</span>}
      </div>
      <div className="mt-1.5 h-1 rounded-full bg-rule" aria-hidden>
        <div className={`sector-bar h-full rounded-full ${fill}`} style={{ width: `${barWidth(rate, max)}%`, ["--i" as string]: i }} />
      </div>
      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-chalk-2">
        <span className="text-chalk">{title}</span>
        <RiskMark level={o.risk?.level} />
        {detail && <span className="hidden min-w-0 truncate 2xl:inline">{detail}</span>}
      </div>
    </div>
  );
}

const GRID =
  "grid grid-cols-[1fr_auto] gap-x-6 gap-y-4 md:grid-cols-[minmax(9rem,0.9fr)_minmax(6rem,0.7fr)_minmax(0,1.6fr)_minmax(0,1.6fr)_1.25rem] md:items-center";

const GRID_COMPACT = "grid grid-cols-[1fr_auto] gap-x-5 gap-y-4 md:grid-cols-[minmax(7.5rem,0.7fr)_minmax(0,1.3fr)_minmax(0,1.3fr)] md:items-center";

function RowCells({
  data,
  r,
  i,
  max,
  bestId,
  compact,
}: {
  data: ScanResult;
  r: ScanResult["results"][number];
  i: number;
  max: number;
  bestId: string | null;
  compact?: boolean;
}) {
  const h = data.holdings.find((x) => x.mint === r.mint);
  return (
    <>
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`cut-chip font-display inline-flex h-7 w-10 shrink-0 items-center justify-center text-sm ${i === 0 && !!bestId && r.safer?.id === bestId ? "bg-gain text-ink" : "bg-best text-chalk"}`}
          aria-label={`Position ${i + 1}`}
        >
          P{i + 1}
        </span>
        <div className="min-w-0">
          <div className="font-display-wide text-lg leading-tight">{r.symbol}</div>
          <div className="truncate text-xs text-chalk-2">
            {compact ? (
              <>
                <span className="md:hidden">{h?.name}</span>
                <span className="hidden md:inline">{usd(h?.valueUsd)}</span>
              </>
            ) : (
              h?.name
            )}
          </div>
        </div>
      </div>
      <div className={compact ? "text-right md:hidden" : "text-right md:text-left"}>
        <div className="font-display text-xl leading-tight">{usd(h?.valueUsd)}</div>
        <div className="text-xs text-chalk-2 tabular-nums">{h ? amount(h.amount) : ""}</div>
      </div>
      <div className="col-span-2 md:col-span-1">
        <OptionCell o={r.safer} label="Safer option" max={max} best={!!bestId && r.safer?.id === bestId} i={i} />
      </div>
      <div className="col-span-2 md:col-span-1">
        <OptionCell o={r.higherYield} label="Higher yield option" max={max} best={false} gapFrom={r.safer} i={i} />
      </div>
    </>
  );
}

const STEP = "odd:bg-panel even:bg-panel-alt";

function towerStats(data: ScanResult) {
  const withYield = data.results.filter((r) => r.totalOptions > 0);
  const rates = withYield.flatMap((r) => [r.safer, r.higherYield]).filter(Boolean).map((o) => o!.netApyEstimate ?? o!.apy);
  const max = Math.max(0, ...rates);
  const bestSafe = withYield
    .map((r) => r.safer)
    .filter((o): o is OppSummary => !!o && LOW.has(o.risk?.level ?? ""))
    .sort((a, b) => b.apy - a.apy)[0];
  return { withYield, max, bestId: bestSafe?.id ?? null };
}

function TowerHead({ compact }: { compact?: boolean }) {
  return (
    <div
      className={`${compact ? GRID_COMPACT : GRID} hidden border-b border-rule bg-ink/60 px-5 py-2.5 text-[11px] font-semibold tracking-[0.04em] text-chalk-2 uppercase md:grid`}
      role="row"
    >
      <span className="pl-[52px]">Token</span>
      {!compact && <span>Balance</span>}
      <span>Safer option</span>
      <span>Higher yield</span>
      {!compact && <span />}
    </div>
  );
}

/** Read-only tower for the landing page: the top rows of a sample wallet. */
export function TowerPreview({ data, rows = 3, stripDesktopOnly }: { data: ScanResult; rows?: number; stripDesktopOnly?: boolean }) {
  const { withYield, max, bestId } = towerStats(data);
  return (
    <div className="gloss-panel overflow-hidden rounded-lg border border-rule">
      <div className={stripDesktopOnly ? "hidden lg:block" : undefined}>
        <LiveStrip data={data} />
      </div>
      <TowerHead compact />
      {withYield.slice(0, rows).map((r, i) => (
        <div key={r.mint} className={`tower-row ${GRID_COMPACT} border-b border-rule px-5 py-4 last:border-b-0 ${STEP}`} style={{ ["--i" as string]: i }}>
          <RowCells data={data} r={r} i={i} max={max} bestId={bestId} compact />
        </div>
      ))}
    </div>
  );
}

function Row({
  data,
  r,
  i,
  max,
  bestId,
  address,
  onAsk,
}: {
  data: ScanResult;
  r: ScanResult["results"][number];
  i: number;
  max: number;
  bestId: string | null;
  address: string;
  onAsk: (q: string) => void;
}) {
  return (
    <Collapsible className={`tower-row border-b border-rule last:border-b-0 ${STEP}`} style={{ ["--i" as string]: i }}>
      <CollapsibleTrigger
        className={`${GRID} group w-full cursor-pointer px-5 py-4 text-left transition-colors duration-200 hover:bg-panel-2 data-[panel-open]:bg-panel-2`}
      >
        <RowCells data={data} r={r} i={i} max={max} bestId={bestId} />
        <ChevronDown
          aria-hidden
          className="hidden size-4 text-chalk-2 transition-transform duration-200 group-data-[panel-open]:rotate-180 md:block"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden bg-panel-2 transition-[height] duration-200 ease-out data-[ending-style]:h-0 data-[starting-style]:h-0">
        <OptionsList address={address} mint={r.mint} symbol={r.symbol} total={r.totalOptions} onAsk={onAsk} />
      </CollapsibleContent>
    </Collapsible>
  );
}

export function Ledger({
  data,
  address,
  connected,
  sample,
  updatedAt,
  onRefresh,
  onAsk,
}: {
  data: ScanResult;
  address: string;
  connected: boolean;
  sample?: boolean;
  updatedAt: number | null;
  onRefresh: () => void;
  onAsk: (q: string) => void;
}) {
  const { withYield, max, bestId } = towerStats(data);
  const without = data.results.filter((r) => r.totalOptions === 0);
  const hasHeadline = withYield.some((r) => [r.safer, r.higherYield].some((o) => o?.kind === "lp" && o.netApyEstimate === null));

  return (
    <div className="space-y-8 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-chalk-2">
        {sample && <span className="rounded-full border border-rule bg-panel-2 px-2.5 py-0.5 font-medium text-chalk">Sample wallet</span>}
        <span className="font-mono text-chalk">{shortAddr(address)}</span>
        <span className={connected ? "text-gain" : undefined}>{connected ? "Connected, can sign" : "View only"}</span>
        {updatedAt && (
          <span>
            <span className="hidden sm:inline">Scanned </span>
            {new Date(updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
        )}
        <button onClick={onRefresh} className="inline-flex items-center gap-1 rounded px-1 text-chalk-2 hover:text-chalk">
          <RefreshCw className="size-3.5" aria-hidden /> <span className="sr-only sm:not-sr-only">Rescan</span>
        </button>
      </div>

      <HeroCarousel data={data} onAsk={onAsk} />

      <div className="gloss-panel overflow-hidden rounded-lg border border-rule">
        <LiveStrip data={data} />
        <TowerHead />
        {withYield.map((r, i) => (
          <Row key={r.mint} data={data} r={r} i={i} max={max} bestId={bestId} address={address} onAsk={onAsk} />
        ))}
        {withYield.length === 0 && <p className="px-5 py-6 text-sm text-chalk-2">None of these tokens has a yield option we can find yet.</p>}
      </div>

      {without.length > 0 && (
        <Collapsible>
          <CollapsibleTrigger className="group inline-flex items-center gap-1.5 text-sm text-chalk-2 hover:text-chalk">
            <ChevronDown className="size-4 transition-transform group-data-[panel-open]:rotate-180" aria-hidden />
            No yield found for {without.length} {without.length === 1 ? "token" : "tokens"}
          </CollapsibleTrigger>
          <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-[ending-style]:h-0 data-[starting-style]:h-0">
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-chalk-2">
              {without.map((r) => {
                const h = data.holdings.find((x) => x.mint === r.mint);
                return (
                  <li key={r.mint}>
                    {r.symbol} <span className="text-chalk-3 tabular-nums">{usd(h?.valueUsd)}</span>
                  </li>
                );
              })}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}

      <footer className="space-y-1 text-xs text-chalk-2">
        {hasHeadline && (
          <p>
            <span className="text-caution">*</span> Headline fee APR, before impermanent loss. Open the row or ask the agent for a net
            estimate.
          </p>
        )}
        <p>
          Data by{" "}
          <a className="underline hover:text-chalk" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
            CoinGecko API
          </a>
          , DefiLlama and Meteora. Not financial advice.
        </p>
      </footer>
    </div>
  );
}

export function LedgerSkeleton() {
  return (
    <div className="space-y-8 px-4 py-6 md:px-8" aria-busy="true" aria-label="Reading wallet">
      <div className="h-3 w-48 animate-pulse rounded bg-panel" />
      <div className="space-y-3">
        <div className="h-9 w-[min(36rem,90%)] animate-pulse rounded bg-panel" />
        <div className="h-9 w-[min(22rem,70%)] animate-pulse rounded bg-panel" />
      </div>
      <TowerSkeleton />
      <p className="text-sm text-chalk-2">Reading balances and scanning yields across Solana…</p>
    </div>
  );
}

export function TowerSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-lg border border-rule bg-panel" aria-busy="true">
      <div className="h-11 animate-pulse bg-panel-2" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-6 border-b border-rule px-5 py-5 last:border-b-0">
          <div className="h-6 w-10 animate-pulse rounded bg-panel-2" />
          <div className="h-5 w-20 animate-pulse rounded bg-panel-2" />
          <div className="h-5 flex-1 animate-pulse rounded bg-panel-2" />
          <div className="h-5 flex-1 animate-pulse rounded bg-panel-2" />
        </div>
      ))}
    </div>
  );
}

/* ---------- Hero: the scoreboard card that slides between what the wallet could earn ---------- */

type Frame = {
  key: string;
  tab: string;
  tone: "gain" | "caution" | "neutral";
  amount?: { value: number; places: number; prefix?: string; unit?: string; suffix?: string };
  body: React.ReactNode;
  foot?: React.ReactNode;
  action?: { label: string; ask: string };
};

const FRAME_MS = 6500;

const TONE: Record<Frame["tone"], { glow: string; ink: string; bar: string }> = {
  gain: { glow: "hero-gain", ink: "text-gain", bar: "bg-gain" },
  caution: { glow: "hero-caution", ink: "text-caution", bar: "bg-caution" },
  neutral: { glow: "hero-neutral", ink: "text-chalk", bar: "bg-chalk" },
};

function frames(data: ScanResult, compact: boolean): Frame[] {
  const total = earnableTotal(data);
  const { earn, covered } = lowRiskEarnings(data);
  const top = topEarnings(data);
  const out: Frame[] = [];
  const places = (n: number) => (n < 10 ? 2 : 0);

  if (earn >= 0.01) {
    out.push({
      key: "low",
      tab: "Low risk",
      tone: "gain",
      amount: { value: Number(earn.toFixed(places(earn))), places: places(earn), suffix: "a year" },
      body: (
        <>
          {compact ? "This" : "Your"} {usd(total, false)} could earn this at low risk, about {money(earn / 12)} a month.
        </>
      ),
      foot: `Safest option for each token${covered < total * 0.98 ? `, covering ${usd(covered, false)} of it` : ""}.${data.holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0) > total * 1.01 ? " Tokens with no yield options aren't counted." : ""} Yields from DefiLlama and Meteora, prices and risk from CoinGecko.`,
    });
  }
  if (top.earn >= 0.01 && top.earn > earn * 1.2) {
    out.push({
      key: "top",
      tab: "Highest yield",
      tone: "caution",
      amount: { value: Number(top.earn.toFixed(places(top.earn))), places: places(top.earn), suffix: top.headline ? "a year*" : "a year" },
      body: <>If every token went to its highest yield. More risk: smaller pools, price swings and impermanent loss.</>,
      foot: top.headline ? "* Some pools only show a headline fee rate, before impermanent loss." : undefined,
    });
  }

  // The single biggest move: the largest holding's safer option.
  const pick = data.results
    .map((r) => ({ r, h: data.holdings.find((x) => x.mint === r.mint) }))
    .filter((x) => x.r.safer && x.h?.valueUsd)
    .sort((a, b) => (b.h!.valueUsd ?? 0) - (a.h!.valueUsd ?? 0))[0];
  if (pick?.r.safer && pick.h) {
    const o = pick.r.safer;
    const { title } = splitName(o);
    out.push({
      key: "pick",
      tab: "Best first move",
      tone: "neutral",
      amount: { value: Number((o.netApyEstimate ?? o.apy).toFixed(2)), places: 2, prefix: "", unit: "%", suffix: "APY" },
      body: (
        <>
          Put your {amount(pick.h.amount)} {pick.h.symbol} in {title}. {o.risk ? `${o.risk.level[0].toUpperCase()}${o.risk.level.slice(1).replace("-", " ")} risk` : "Unrated risk"},{" "}
          {usd(o.tvlUsd)} deposited there{o.oneClick ? ", one click to deposit" : ""}.
        </>
      ),
      action: { label: `Ask the agent about ${title}`, ask: `Tell me about putting my ${pick.h.symbol} into ${o.name}. What are the risks?` },
    });
  }

  if (!out.length) {
    out.push({
      key: "none",
      tab: "Your wallet",
      tone: "neutral",
      body: <>We found no low-risk yield for these tokens yet. The table below shows what each token can do.</>,
    });
  }
  return out;
}

/** Short money for a spine, e.g. $6.3k. */
function spineFigure(f: Frame): string | null {
  if (!f.amount) return null;
  const v = f.amount.value;
  if (f.amount.unit === "%") return `${v.toFixed(v >= 10 ? 1 : 2)}%`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e4) return `$${Math.round(v / 1e3)}k`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}k`;
  return `$${v.toFixed(v < 10 ? 2 : 0)}`;
}

/**
 * The hero: views stand side by side like book spines on a glass shelf.
 * One is pulled open; the others stay as narrow spines with their name running up them.
 */
export function HeroCarousel({ data, compact = false, onAsk }: { data: ScanResult; compact?: boolean; onAsk?: (q: string) => void }) {
  const reduced = useReducedMotion();
  const list = frames(data, compact);
  const n = list.length;
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  const swipe = useRef<number | null>(null);
  const uid = useId();
  const at = Math.min(i, n - 1);
  const auto = n > 1 && !reduced;
  const go = (to: number) => setI(((to % n) + n) % n);
  const tone = list[at].tone;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="What this wallet could earn"
      className={cn("hero-glass hero-shelf @container relative isolate rounded-[28px] p-2", compact && "hero-shelf-compact", TONE[tone].glow)}
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHold(false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(at + 1);
        else if (e.key === "ArrowLeft") go(at - 1);
      }}
      onPointerDown={(e) => (swipe.current = e.clientX)}
      onPointerUp={(e) => {
        if (swipe.current === null) return;
        const dx = e.clientX - swipe.current;
        swipe.current = null;
        if (Math.abs(dx) > 50) go(at + (dx < 0 ? 1 : -1));
      }}
    >
      {/* Colour lives behind the glass: two soft pools in the open view's data colour. */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]" aria-hidden>
        <span className="hero-pool hero-pool-a" />
        <span className="hero-pool hero-pool-b" />
      </div>
      <div className="hero-glint pointer-events-none absolute inset-0 rounded-[inherit]" aria-hidden />

      <div className="flex gap-2" style={{ "--n": n } as React.CSSProperties}>
        {list.map((f, k) => {
          const on = k === at;
          const fig = spineFigure(f);
          return (
            <div key={f.key} className={cn("hero-leaf relative overflow-hidden rounded-[22px]", `leaf-${f.tone}`, on && "is-open")}>
              {/* The spine: shown while closed, and the button that pulls this view open. */}
              <button
                onClick={() => go(k)}
                aria-expanded={on}
                aria-controls={`${uid}-${f.key}`}
                tabIndex={on ? -1 : 0}
                aria-hidden={on}
                className="hero-spine absolute inset-0 flex flex-col items-center justify-between py-4 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-chalk"
              >
                <span className={cn("size-2 rounded-full", TONE[f.tone].bar)} aria-hidden />
                <span className="spine-text font-display-wide text-sm whitespace-nowrap text-chalk">{f.tab}</span>
                {fig ? <span className={cn("spine-text font-display text-xs", TONE[f.tone].ink)}>{fig}</span> : <span />}
              </button>

              {/* The open view. Laid out at full width even while closed, so opening never reflows it. */}
              <div id={`${uid}-${f.key}`} role="group" aria-roledescription="slide" aria-label={f.tab} aria-hidden={!on} inert={!on} className="hero-leaf-body flex h-full flex-col px-4 pt-5 pb-4 sm:px-6 sm:pt-6">
                {f.amount && (
                  <p
                    className={cn(
                      "hero-figure flex flex-wrap items-baseline gap-x-3 leading-[0.9]",
                      TONE[f.tone].ink,
                      compact ? "text-[clamp(30px,14cqw,68px)]" : "text-[clamp(32px,15cqw,104px)]",
                    )}
                  >
                    <span className="whitespace-nowrap tabular-nums">
                      {f.amount.prefix ?? "$"}
                      {on && !reduced ? (
                        <NumberTicker key={at} value={f.amount.value} decimalPlaces={f.amount.places} className="text-inherit dark:text-inherit" />
                      ) : (
                        f.amount.value.toLocaleString("en-US", { minimumFractionDigits: f.amount.places, maximumFractionDigits: f.amount.places })
                      )}
                      {f.amount.unit}
                    </span>
                    {f.amount.suffix && <span className="font-display text-[0.3em] tracking-normal text-chalk">{f.amount.suffix}</span>}
                  </p>
                )}
                <p className={cn("mt-4 max-w-[46ch] font-semibold text-balance text-chalk", f.amount ? (compact ? "text-base" : "text-lg") : "text-2xl leading-snug")}>
                  {f.body}
                </p>
                {f.action && onAsk && (
                  <button
                    onClick={() => onAsk(f.action!.ask)}
                    className="glass-button mt-5 inline-flex h-10 w-fit items-center rounded-full px-5 text-sm font-semibold text-chalk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chalk"
                  >
                    {f.action.label}
                  </button>
                )}
                {f.foot && !compact && <p className="mt-4 max-w-[70ch] text-xs text-chalk-2">{f.foot}</p>}
                {/* Time left on this view before the next one opens. */}
                <span className="mt-auto block pt-5" aria-hidden>
                <span className="relative block h-px bg-white/10">
                  {on && auto && (
                    <span
                      key={at}
                      className={cn("hero-progress absolute inset-0 origin-left", TONE[f.tone].bar)}
                      style={{ animationDuration: `${FRAME_MS}ms`, animationPlayState: hold ? "paused" : "running" }}
                      onAnimationEnd={() => go(at + 1)}
                    />
                  )}
                </span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
