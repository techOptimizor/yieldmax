"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { AgentPanel } from "@/components/AgentPanel";
import { HeroCarousel, Ledger, LedgerSkeleton, TowerPreview, TowerSkeleton } from "@/components/Ledger";
import { PositionsButton, usePositions } from "@/components/Positions";
import { Button } from "@/components/ui/button";
import type { ScanResult } from "@/components/format";
import { cn } from "@/lib/utils";

// The wallet button reads the installed wallet in the browser, so the server can't render it to match.
const WalletMultiButtonBase = dynamic(() => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton), {
  ssr: false,
  loading: () => <span className="inline-block h-9 w-36 rounded-md bg-panel" aria-hidden />,
});

const SAMPLE_WALLET = process.env.NEXT_PUBLIC_SAMPLE_WALLET ?? "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY";
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** "Connect wallet" before connecting; the wallet's own address menu after. */
function WalletButton() {
  const { publicKey } = useWallet();
  return <WalletMultiButtonBase>{publicKey ? undefined : "Connect wallet"}</WalletMultiButtonBase>;
}

function AddressForm({ onView, large, onBand }: { onView: (addr: string) => void; large?: boolean; onBand?: boolean }) {
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      className="flex min-w-0 flex-1 flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        const v = value.trim();
        if (!BASE58.test(v)) return setInvalid(true);
        setInvalid(false);
        onView(v);
      }}
    >
      <div className="flex min-w-0 gap-2">
        <label htmlFor={large ? "addr-large" : "addr"} className="sr-only">
          Solana wallet address
        </label>
        <input
          id={large ? "addr-large" : "addr"}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setInvalid(false);
          }}
          aria-invalid={invalid}
          aria-describedby={invalid ? "addr-error" : undefined}
          placeholder="Paste any Solana wallet address"
          spellCheck={false}
          autoComplete="off"
          className={cn(
            "min-w-0 flex-1 rounded-md border px-3 font-mono text-sm placeholder:font-sans focus:outline-none aria-invalid:border-danger",
            onBand
              ? "rounded-full border-rule bg-panel px-4 placeholder:text-chalk-3 focus:border-chalk-3"
              : "border-rule bg-panel placeholder:text-chalk-3 focus:border-best-ink",
            large ? "h-11" : "h-9",
          )}
        />
        <Button
          type="submit"
          variant="outline"
          size={large ? "lg" : "default"}
          className={cn(large ? "h-11 px-4" : "h-9", onBand && "rounded-full border-rule bg-panel text-chalk hover:bg-panel-2")}
        >
          View
        </Button>
      </div>
      {invalid && (
        <p id="addr-error" className="text-xs text-danger">
          That doesn&apos;t look like a Solana address. It should be 32 to 44 letters and numbers.
        </p>
      )}
    </form>
  );
}

function useSampleScan() {
  const [data, setData] = useState<ScanResult | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/scan?address=${SAMPLE_WALLET}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => live && setData(j))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);
  return { data, failed };
}

function SampleChip() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-chalk-2">
      <span className="rounded-full border border-rule bg-panel-2 px-2.5 py-0.5 font-medium text-chalk">Sample wallet</span>
      <span className="font-mono text-chalk">
        {SAMPLE_WALLET.slice(0, 4)}…{SAMPLE_WALLET.slice(-4)}
      </span>
      <span>Live data, read only</span>
    </div>
  );
}

function Landing({ onView }: { onView: (addr: string) => void }) {
  const { data, failed } = useSampleScan();
  return (
    <div className="mx-auto grid max-w-7xl gap-12 px-6 py-10 sm:py-16 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start lg:gap-14">
      <div className="flex flex-col gap-6">
        <h1 className="hero-figure text-[clamp(38px,5vw,68px)] leading-[0.98] text-balance">
          Find where every token in your wallet can <span className="text-gain">earn</span>, and what it costs you in{" "}
          <span className="text-caution">risk</span>.
        </h1>
        {!failed && (
          <div className="space-y-2 lg:hidden">
            <SampleChip />
            {data ? (
              <HeroCarousel data={data} compact />
            ) : (
              <div className="h-56 animate-pulse rounded-2xl bg-panel-2" aria-busy="true" />
            )}
          </div>
        )}
        <p className="max-w-[52ch] text-chalk-2">
          YieldMax reads your balances, compares lending, staking, vaults and liquidity pools using CoinGecko and DefiLlama data,
          and prepares the deposit for you to sign.
        </p>
        <AddressForm onView={onView} large />
        <div className="flex flex-wrap items-center gap-3">
          <WalletButton />
          <Button size="lg" onClick={() => onView(SAMPLE_WALLET)} className="h-9 bg-panel-2 px-4 text-chalk hover:bg-best">
            Try a sample wallet
          </Button>
        </div>
        <p className="text-xs text-chalk-3">Viewing a pasted address is read only. Nothing moves without your signature.</p>
      </div>
      {!failed && (
        <section aria-label="Sample wallet, live" className="space-y-4">
          <div className="hidden lg:block">
            <SampleChip />
          </div>
          {data ? (
            <>
              <HeroCarousel data={data} compact />
              <TowerPreview data={data} rows={3} />
            </>
          ) : (
            <>
              <div className="h-60 animate-pulse rounded-2xl bg-panel-2" aria-busy="true" />
              <TowerSkeleton rows={3} />
            </>
          )}
          <button onClick={() => onView(SAMPLE_WALLET)} className="text-sm text-chalk-2 underline underline-offset-4 hover:text-chalk">
            Open the full sample wallet
          </button>
        </section>
      )}
    </div>
  );
}

export default function Home() {
  const { publicKey } = useWallet();
  const connectedAddr = publicKey?.toBase58() ?? null;
  const [viewAddr, setViewAddr] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [tab, setTab] = useState<"wallet" | "agent">("wallet");

  // The viewed address lives in the URL so a view can be shared or reloaded.
  useEffect(() => {
    const a = new URLSearchParams(window.location.search).get("address");
    if (a && BASE58.test(a)) setViewAddr(a);
  }, []);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (viewAddr) url.searchParams.set("address", viewAddr);
    else url.searchParams.delete("address");
    window.history.replaceState(null, "", url);
  }, [viewAddr]);

  // A connected wallet takes over from a pasted one.
  useEffect(() => {
    if (connectedAddr) setViewAddr(connectedAddr);
  }, [connectedAddr]);

  // Only the latest scan may land: when the view switches wallets mid-scan (say, a wallet auto-connects
  // while a pasted address is loading), the older result must not show under the new wallet.
  const latest = useRef(0);
  const load = useCallback(async (addr: string, force = false) => {
    const id = ++latest.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/scan?address=${addr}${force ? "&force=1" : ""}`);
      const json = await res.json();
      if (id !== latest.current) return;
      if (!res.ok) throw new Error(json.error ?? "The scan failed.");
      setScan(json);
      setUpdatedAt(Date.now());
    } catch (e) {
      if (id !== latest.current) return;
      setScan(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Clear the old wallet's numbers so they never sit under the new wallet's name while it loads.
    setScan(null);
    if (viewAddr) void load(viewAddr);
  }, [viewAddr, load]);

  const isConnected = !!connectedAddr && viewAddr === connectedAddr;
  const positions = usePositions(viewAddr ?? "", updatedAt);
  const ask = (q: string) => {
    setPending(q);
    setTab("agent");
  };

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 text-chalk sm:px-6">
        <button
          onClick={() => {
            setViewAddr(null);
            setScan(null);
            setError(null);
          }}
          className="font-display-wide inline-flex items-center gap-2 text-lg leading-none"
        >
          <span className="size-2 rounded-full bg-gain shadow-[0_0_0_3px_rgba(43,227,122,0.25)]" aria-hidden />
          YieldMax
        </button>
        <div className="order-last flex w-full items-start gap-2 sm:order-none sm:w-auto sm:max-w-xl sm:flex-1">
          {viewAddr && <AddressForm onView={setViewAddr} onBand />}
          {viewAddr && <PositionsButton state={positions} onAsk={ask} />}
        </div>
        {viewAddr && (
          <div className="ml-auto">
            <WalletButton />
          </div>
        )}
      </header>

      {viewAddr && (
        <div role="tablist" aria-label="View" className="grid grid-cols-2 border-b border-rule lg:hidden">
          {(["wallet", "agent"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className="h-11 text-sm text-chalk-2 capitalize aria-selected:text-chalk aria-selected:shadow-[inset_0_-2px_0_var(--color-chalk)]"
            >
              {t}
            </button>
          ))}
        </div>
      )}

      <div className={cn("grid min-h-0 flex-1 grid-cols-1", viewAddr && "lg:grid-cols-[minmax(0,1fr)_420px]")}>
        <main className={cn("min-h-0 overflow-y-auto", viewAddr && tab !== "wallet" && "hidden lg:block")}>
          {!viewAddr ? (
            <Landing onView={setViewAddr} />
          ) : error ? (
            <div role="alert" className="mx-auto max-w-xl space-y-3 px-6 py-16">
              <h2 className="font-semibold">Couldn&apos;t read this wallet</h2>
              <p className="text-sm text-chalk-2">{error}</p>
              <p className="text-sm text-chalk-2">Check the address, or try again in a moment if a data provider is busy.</p>
              <Button variant="outline" onClick={() => load(viewAddr, true)}>
                Retry
              </Button>
            </div>
          ) : loading || !scan ? (
            <LedgerSkeleton />
          ) : (
            <>
              <Ledger data={scan} address={viewAddr} connected={isConnected} sample={viewAddr === SAMPLE_WALLET} updatedAt={updatedAt} onRefresh={() => load(viewAddr, true)} onAsk={ask} />
            </>
          )}
        </main>
        {viewAddr && (
          <aside className={cn("min-h-0 border-rule lg:border-l", tab !== "agent" && "hidden lg:block")}>
            <AgentPanel
              wallet={viewAddr}
              connected={isConnected}
              pending={pending}
              onPendingUsed={() => setPending(null)}
              onTxReady={() => setTab("agent")}
              onTxSent={() => load(viewAddr, true)}
              onTrySample={() => setViewAddr(SAMPLE_WALLET)}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
