"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { use, useEffect, useMemo, useState } from "react";
import type { SimOptions } from "@binwise/engine";
import { controlsFromQuery, controlsToQuery, LOAD_STEPS, periodFromQuery, toLiquidity, toStrategy, usePoolPayload, type Period } from "@/lib/pool-data";
import { useSimulation } from "@/lib/use-simulation";
import { AssumptionsCard } from "./assumptions-card";
import { BinHeatmap } from "./bin-heatmap";
import { EquityChart } from "./equity-chart";
import { KpiRow } from "./kpi-row";
import { PnlBreakdown } from "./pnl-breakdown";
import { LoadingState, PoolHeader } from "./pool-header";
import { SetupPanel } from "./setup-panel";
import { StrategyPanel, type Controls } from "./strategy-panel";

export function PoolView({ params }: { params: Promise<{ address: string }> }) {
  const { address } = use(params);
  const sp = useSearchParams();
  const [days, setDays] = useState<Period>(() => periodFromQuery(new URLSearchParams(sp.toString())));
  const [c, setC] = useState<Controls>(() => controlsFromQuery(new URLSearchParams(sp.toString())));
  const set = (patch: Partial<Controls>) => setC((prev) => ({ ...prev, ...patch }));
  // Next keeps a visited page's state when you navigate back to it, so the initialisers above don't run
  // again. When the address changes to settings this page didn't write itself (a grid row's "Open", a
  // shared link), apply them. Our own writes (below) are remembered so they never bounce back.
  const qs = sp.toString();
  const [seenQs, setSeenQs] = useState(qs);
  const [writtenQs, setWrittenQs] = useState<string | null>(null);
  if (qs !== seenQs) {
    setSeenQs(qs);
    if (qs && qs !== writtenQs) {
      const q = new URLSearchParams(qs);
      setC(controlsFromQuery(q));
      setDays(periodFromQuery(q));
    }
  }
  // Keep the address in step with the controls, so a copied link reproduces this exact backtest and a
  // later "Open" of the same grid row is seen as a change.
  useEffect(() => {
    const next = `days=${days}&${controlsToQuery(c)}`;
    if (next === window.location.search.slice(1)) return;
    setWrittenQs(next);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?${next}`);
  }, [c, days]);
  const { payload, error: loadError, loading, step } = usePoolPayload(address, days);

  const strategy = useMemo(() => toStrategy(c), [c]);
  const tvl = payload?.card.tvlUsd ?? 0;
  const opts = useMemo<Omit<SimOptions, "feeCalibration">>(
    () => ({ liquidity: toLiquidity(c, tvl), pathAssumption: c.pathAssumption }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [c.liquidityKind, c.spreadBins, c.activeSharePct, c.pathAssumption, tvl],
  );
  const sim = useSimulation(payload, strategy, opts, c.calibrate);
  const card = payload?.card;

  return (
    <div className="mx-auto max-w-[1440px] px-4 pt-6 sm:px-5">
      <PoolHeader
        address={address}
        payload={payload}
        failed={Boolean(loadError)}
        days={days}
        setDays={setDays}
        tab="backtest"
        query={controlsToQuery(c)}
        status={sim.running && payload ? "Simulating…" : sim.ms !== null ? `Replayed in ${sim.ms.toFixed(0)} ms` : null}
      />

      <div className="mt-5 grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <StrategyPanel c={c} set={set} binStep={card?.binStep ?? 10} priceNow={card?.priceNow ?? 0} symbolY={card?.symbolY ?? ""} />
        </aside>

        <div className="min-w-0 space-y-5">
          {loadError ? (
            <div className="rounded-md border border-loss/40 bg-loss/[0.06] p-5">
              <div className="text-[15px] font-semibold">Couldn&apos;t load this pool</div>
              <p className="mt-1 text-[13px] text-ink-2">{loadError}</p>
              <Link href="/" className="mt-3 inline-block text-[13px] text-accent hover:underline">
                Back to pools
              </Link>
            </div>
          ) : loading || !payload ? (
            <LoadingState step={step} days={Number(days)} steps={LOAD_STEPS} />
          ) : sim.error ? (
            <div className="rounded-md border border-loss/40 bg-loss/[0.06] p-5 text-[13px]">Simulation error: {sim.error}</div>
          ) : sim.result ? (
            <div className={`space-y-5 transition-opacity ${sim.running ? "opacity-80" : "opacity-100"}`}>
              <KpiRow result={sim.result} />
              <EquityChart result={sim.result} />
              <BinHeatmap result={sim.result} pool={payload.pool} symbolY={payload.card.symbolY} />
              <div className="grid gap-5 xl:grid-cols-2">
                <PnlBreakdown result={sim.result} />
                <SetupPanel strategy={strategy} pool={payload.pool} card={payload.card} result={sim.result} quoteUsd={payload.candles[payload.candles.length - 1]?.[6] ?? 1} />
              </div>
              <AssumptionsCard result={sim.result} payload={payload} />
            </div>
          ) : (
            <LoadingState step={LOAD_STEPS.length - 1} days={Number(days)} steps={LOAD_STEPS} />
          )}
        </div>
      </div>
    </div>
  );
}
