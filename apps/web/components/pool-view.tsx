"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import type { SimOptions, Strategy } from "@binwise/engine";
import { price as fmtPrice, shortAddress, usd } from "@/lib/format";
import type { BacktestPayload } from "@/lib/types";
import { useSimulation } from "@/lib/use-simulation";
import { AssumptionsCard } from "./assumptions-card";
import { BinHeatmap } from "./bin-heatmap";
import { EquityChart } from "./equity-chart";
import { KpiRow } from "./kpi-row";
import { PnlBreakdown } from "./pnl-breakdown";
import { SetupPanel } from "./setup-panel";
import { DEFAULT_CONTROLS, StrategyPanel, type Controls } from "./strategy-panel";
import { TokenPair } from "./token-pair";
import { Badge, Segmented } from "./ui";

const PERIODS = ["7", "14", "30"] as const;
const STEPS = ["Reading pool parameters from Meteora", "Fetching minute candles from Coingecko", "Matching volume to Meteora's daily totals", "Preparing the replay"];

function toStrategy(c: Controls): Strategy {
  return {
    shape: c.shape,
    rangePct: c.rangePct / 100,
    rebalance:
      c.rebalanceKind === "never"
        ? { kind: "never" }
        : c.rebalanceKind === "outOfRange"
          ? { kind: "outOfRange", afterMinutes: c.rebalanceMinutes }
          : { kind: "interval", minutes: c.rebalanceMinutes },
    rebalanceCostBps: c.rebalanceCostBps,
    txCostUsd: c.txCostUsd,
    depositUsd: c.depositUsd,
  };
}

export function PoolView({ params }: { params: Promise<{ address: string }> }) {
  const { address } = use(params);
  const [days, setDays] = useState<(typeof PERIODS)[number]>("7");
  const [payload, setPayload] = useState<BacktestPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(0);
  const [c, setC] = useState<Controls>(DEFAULT_CONTROLS);
  const set = (patch: Partial<Controls>) => setC((prev) => ({ ...prev, ...patch }));

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setLoadError(null);
    setStep(0);
    const ticker = setInterval(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), 4500);
    fetch(`/api/backtest?address=${address}&days=${days}`, { signal: ctrl.signal })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
        setPayload(j as BacktestPayload);
      })
      .catch((e) => {
        if ((e as Error).name !== "AbortError") setLoadError((e as Error).message);
      })
      .finally(() => {
        clearInterval(ticker);
        setLoading(false);
      });
    return () => {
      ctrl.abort();
      clearInterval(ticker);
    };
  }, [address, days]);

  const strategy = useMemo(() => toStrategy(c), [c]);
  const tvl = payload?.card.tvlUsd ?? 0;
  const opts = useMemo<Omit<SimOptions, "feeCalibration">>(
    () => ({
      liquidity: c.liquidityKind === "tvl" ? { kind: "tvl", tvlUsd: tvl, spreadBins: c.spreadBins } : { kind: "activeShare", share: c.activeSharePct / 100 },
      pathAssumption: c.pathAssumption,
    }),
    [c.liquidityKind, c.spreadBins, c.activeSharePct, c.pathAssumption, tvl],
  );
  const sim = useSimulation(payload, strategy, opts, c.calibrate);
  const card = payload?.card;
  const demo = payload?.mode === "demo";

  return (
    <div className="mx-auto max-w-[1440px] px-5 pb-16 pt-6">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-[13px] text-ink-3 hover:text-ink-2" aria-label="Back to pools">
            ←
          </Link>
          {card ? <TokenPair x={card.symbolX} y={card.symbolY} logoX={card.logoX} logoY={card.logoY} size="lg" /> : <div className="skeleton size-8 rounded-full" />}
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-[24px] font-semibold leading-none">{card?.name ?? "Loading pool…"}</h1>
              {card ? <Badge>Bin step {card.binStep}</Badge> : null}
              {card ? <Badge>{card.baseFeePct}% base fee</Badge> : null}
              {demo ? <Badge tone="warning">Demo data · {payload?.meta.snapshotAt?.slice(0, 10)}</Badge> : payload ? <Badge tone="accent">Live</Badge> : null}
            </div>
            <div className="mt-0.5 flex items-center gap-3 text-[12px] text-ink-3">
              <span className="num">{shortAddress(address)}</span>
              <a className="hover:text-ink-2" href={`https://www.geckoterminal.com/solana/pools/${address}`} target="_blank" rel="noreferrer">
                GeckoTerminal ↗
              </a>
              <a className="hover:text-ink-2" href={`https://solscan.io/account/${address}`} target="_blank" rel="noreferrer">
                Solscan ↗
              </a>
            </div>
          </div>
        </div>
        {card ? (
          <dl className="flex gap-6 text-[12px]">
            {[
              ["Price", `${fmtPrice(card.priceNow)} ${card.symbolY}`],
              ["TVL", usd(card.tvlUsd, { compact: true })],
              ["Volume 24h", usd(card.volume24hUsd, { compact: true })],
              ["Fees 24h", usd(card.fees24hUsd, { compact: true })],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-ink-3">{k}</dt>
                <dd className="num mt-0.5 text-[14px] font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="ml-auto flex items-center gap-3">
          {sim.running && payload ? <span className="text-[12px] text-ink-3">Simulating…</span> : sim.ms !== null ? <span className="num text-[12px] text-ink-3">Replayed in {sim.ms.toFixed(0)} ms</span> : null}
          <div className="w-[180px]" title={demo ? "Demo pools use a fixed 7-day snapshot" : undefined}>
            <Segmented
              ariaLabel="Backtest period"
              value={days}
              onChange={(v) => !demo && setDays(v)}
              options={PERIODS.map((p) => ({ value: p, label: `${p}D` }))}
            />
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[340px_1fr]">
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <StrategyPanel c={c} set={set} binStep={card?.binStep ?? 10} priceNow={card?.priceNow ?? 0} symbolY={card?.symbolY ?? ""} />
        </aside>

        <div className="min-w-0 space-y-5">
          {loadError ? (
            <div className="rounded-md border border-loss/30 bg-loss/[0.06] p-6">
              <div className="text-[14px] font-semibold">Couldn&apos;t load this pool</div>
              <p className="mt-1 text-[13px] text-ink-2">{loadError}</p>
              <Link href="/" className="mt-3 inline-block text-[13px] text-accent hover:underline">
                Back to pools
              </Link>
            </div>
          ) : loading || !payload ? (
            <LoadingState step={step} days={Number(days)} />
          ) : sim.error ? (
            <div className="rounded-md border border-loss/30 bg-loss/[0.06] p-6 text-[13px]">Simulation error: {sim.error}</div>
          ) : sim.result ? (
            <div className={`space-y-5 transition-opacity ${sim.running ? "opacity-80" : "opacity-100"}`}>
              <KpiRow result={sim.result} />
              <EquityChart result={sim.result} />
              <BinHeatmap result={sim.result} pool={payload.pool} symbolY={payload.card.symbolY} />
              <div className="grid gap-5 xl:grid-cols-2">
                <PnlBreakdown result={sim.result} />
                <SetupPanel strategy={strategy} pool={payload.pool} card={payload.card} />
              </div>
              <AssumptionsCard result={sim.result} payload={payload} />
            </div>
          ) : (
            <LoadingState step={STEPS.length - 1} days={Number(days)} />
          )}
        </div>
      </div>
    </div>
  );
}

function LoadingState({ step, days }: { step: number; days: number }) {
  return (
    <div className="space-y-5">
      <div className="rounded-md border border-line bg-surface-1 p-6">
        <div className="text-[14px] font-semibold">Building a {days}-day minute-by-minute replay</div>
        <p className="mt-1 text-[13px] text-ink-3">
          The first load of a pool&apos;s history can take up to ~30 seconds while Coingecko serves {days * 1440} minute candles. Every page is cached
          permanently, so it is instant after that.
        </p>
        <ol className="mt-4 space-y-2">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-3 text-[13px]">
              {i < step ? (
                <span className="grid size-4 place-items-center rounded-full bg-accent-strong text-[9px] text-white" aria-hidden>
                  ✓
                </span>
              ) : i === step ? (
                <span className="size-4 animate-spin rounded-full border-2 border-accent-strong border-t-transparent" aria-hidden />
              ) : (
                <span className="size-4 rounded-full border border-line-strong" aria-hidden />
              )}
              <span className={i <= step ? "text-ink" : "text-ink-3"}>{s}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="skeleton h-[92px] w-full rounded-md" />
      <div className="skeleton h-[360px] w-full rounded-md" />
    </div>
  );
}
