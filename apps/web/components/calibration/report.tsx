"use client";

import type { CalibrationRow } from "@binwise/data";
import { errorStats, type ErrorStats } from "@binwise/engine";
import { useMemo, useState } from "react";
import { dateTime, duration, pct, shortAddress, usd } from "@/lib/format";
import { Segmented } from "../ui";
import { ErrorHistogram, FeeScatter } from "./charts";

export type ReportRow = CalibrationRow & { wallet?: string };

const SKIP_LABEL: Record<string, string> = {
  "too-short": "held under 10 minutes",
  "too-old": "closed before the window",
  "partial-withdrawal": "partly withdrawn mid-way",
  "top-up": "topped up mid-way",
  "still-open": "still open",
  "no-deposit": "no recorded deposit",
  "over-cap": "over the per-wallet cap",
};

const err = (sim: number, actual: number) => ((sim - actual) / actual) * 100;

export function describeFinding(s: ErrorStats, mode: "cal" | "model"): string {
  if (s.n === 0) return "No episode earned enough fees to compare.";
  const dir = s.biasPct < 0 ? "below" : "above";
  return `Across ${s.n} closed ${s.n === 1 ? "episode" : "episodes"}, ${mode === "cal" ? "calibrated" : "model-only"} fees came in a median ${pct(Math.abs(s.biasPct), {
    digits: 0,
  })} ${dir} what was actually claimed.`;
}

/** Stats, charts and the episode table for a set of replayed episodes (one wallet or several). */
export function CalibrationReportView({
  rows,
  skipped,
  spreadBins,
  impliedSpreadBins,
  showWallet = false,
}: {
  rows: ReportRow[];
  skipped?: Record<string, number>;
  spreadBins: number;
  impliedSpreadBins: number | null;
  showWallet?: boolean;
}) {
  const [mode, setMode] = useState<"cal" | "model">("cal");
  const [all, setAll] = useState(false);
  const simOf = (r: ReportRow) => (mode === "cal" ? r.simFeesUsd : r.simFeesModelUsd);
  const stats = useMemo(() => errorStats(rows.map((r) => ({ simUsd: simOf(r), actualUsd: r.feesUsd }))), [rows, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // A replay that failed is saved with no simulated fees (NaN becomes null in JSON); leave it out of the comparison.
  const compared = rows.filter((r) => r.feesUsd > 0.01 && Number.isFinite(simOf(r)));
  const points = compared.map((r) => ({
    id: `${r.position}-${r.start}`,
    label: `${r.name} · ${duration(r.end - r.start)}`,
    actual: r.feesUsd,
    sim: simOf(r),
  }));
  // Episodes with fees to compare come first, newest first within each group.
  const sorted = [...rows].sort((a, b) => Number(b.feesUsd > 0.01) - Number(a.feesUsd > 0.01) || b.end - a.end);
  const shown = all ? sorted : sorted.slice(0, 20);
  const skippedTotal = Object.values(skipped ?? {}).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-5">
      <div className="rounded-md border border-line bg-surface-1 p-5">
        <div className="flex flex-wrap items-start gap-4">
          <h2 className="min-w-0 flex-1 font-display text-[22px] font-semibold leading-tight text-ink">{describeFinding(stats, mode)}</h2>
          <div className="w-[230px]">
            <Segmented
              ariaLabel="Which simulated fees to compare"
              value={mode}
              onChange={setMode}
              options={[
                { value: "cal", label: "Calibrated", title: "Fee rate scaled to Meteora's daily pool fees" },
                { value: "model", label: "Model only" },
              ]}
            />
          </div>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 text-[13px] sm:grid-cols-3 xl:grid-cols-6">
          {[
            ["Episodes compared", String(stats.n), `${rows.length - stats.n} earned under 1¢`],
            ["Median |error|", pct(stats.medianAbsPctErr, { digits: 0 }), "the headline accuracy"],
            ["Bias (median)", pct(stats.biasPct, { sign: true, digits: 0 }), stats.biasPct < 0 ? "model understates" : "model overstates"],
            ["Within ±25%", Number.isFinite(stats.within25) ? pct(stats.within25 * 100, { digits: 0 }) : "–", `±50%: ${Number.isFinite(stats.within50) ? pct(stats.within50 * 100, { digits: 0 }) : "–"}`],
            ["Total, simulated", usd(stats.totalSimUsd), `actual ${usd(stats.totalActualUsd)}`],
            [
              "Implied liquidity spread",
              impliedSpreadBins ? `±${impliedSpreadBins} bins` : "–",
              `assumed ±${spreadBins}`,
            ],
          ].map(([k, v, sub]) => (
            <div key={k}>
              <dt className="text-ink-3">{k}</dt>
              <dd className="num font-display mt-1 text-[21px] font-semibold leading-none text-ink">{v}</dd>
              <dd className="mt-1 text-[12px] text-ink-3">{sub}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="rounded-md border border-line bg-surface-1">
          <header className="border-b border-line px-4 py-3">
            <h3 className="text-[14px] font-semibold">Simulated against actual fees</h3>
            <p className="mt-0.5 text-[13px] text-ink-3">One dot per episode. On the line the model is exact; the band is within ±50%.</p>
          </header>
          <div className="p-2">{points.length ? <FeeScatter points={points} /> : <p className="p-6 text-[13px] text-ink-3">Nothing to plot yet.</p>}</div>
        </section>
        <section className="rounded-md border border-line bg-surface-1">
          <header className="border-b border-line px-4 py-3">
            <h3 className="text-[14px] font-semibold">Error distribution</h3>
            <p className="mt-0.5 text-[13px] text-ink-3">How far off each episode was.</p>
          </header>
          <div className="p-4">
            <ErrorHistogram errors={compared.map((r) => err(simOf(r), r.feesUsd))} />
            {impliedSpreadBins ? (
              <p className="mt-4 border-t border-line pt-3 text-[13px] leading-relaxed text-ink-2">
                Fees scale with your share of each bin. With the pool&apos;s TVL spread over ±{spreadBins} bins the median miss is{" "}
                {pct(stats.biasPct, { sign: true, digits: 0 })}; spreading it over about ±{impliedSpreadBins} bins would remove that bias. Set this on the backtest&apos;s
                &ldquo;Other LPs&apos; liquidity&rdquo; control for this kind of pool.
              </p>
            ) : null}
          </div>
        </section>
      </div>

      <section className="rounded-md border border-line bg-surface-1">
        <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <h3 className="text-[14px] font-semibold">Every replayed episode</h3>
          <span className="text-[13px] text-ink-3">One deposit through the withdrawal that emptied it. Compared episodes first, newest first.</span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-ink-3">
                {showWallet ? <th className="py-2.5 pl-4 pr-3 font-medium">Wallet</th> : null}
                <th className={`py-2.5 pr-3 font-medium ${showWallet ? "" : "pl-4"}`}>Pool</th>
                <th className="px-3 py-2.5 font-medium">Opened</th>
                <th className="px-3 py-2.5 text-right font-medium">Held</th>
                <th className="px-3 py-2.5 text-right font-medium">Bins</th>
                <th className="px-3 py-2.5 text-right font-medium">Deposit</th>
                <th className="px-3 py-2.5 text-right font-medium">In range</th>
                <th className="px-3 py-2.5 text-right font-medium">Actual fees</th>
                <th className="px-3 py-2.5 text-right font-medium">Simulated</th>
                <th className="py-2.5 pl-3 pr-4 text-right font-medium">Error</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const sim = simOf(r);
                const e = r.feesUsd > 0.01 && Number.isFinite(sim) ? err(sim, r.feesUsd) : null;
                return (
                  <tr key={`${r.position}-${r.start}`} className="border-b border-line last:border-0 hover:bg-surface-2">
                    {showWallet ? <td className="num py-2 pl-4 pr-3 text-ink-3">{r.wallet ? shortAddress(r.wallet) : ""}</td> : null}
                    <td className={`whitespace-nowrap py-2 pr-3 ${showWallet ? "" : "pl-4"}`}>
                      <a href={`https://solscan.io/account/${r.position}`} target="_blank" rel="noreferrer" className="text-ink hover:text-accent">
                        {r.name}
                      </a>{" "}
                      <span className="text-ink-3">bin {r.binStep}</span>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2 text-ink-2">{dateTime(r.start)}</td>
                    <td className="num whitespace-nowrap px-3 py-2 text-right text-ink-2">{duration(r.end - r.start)}</td>
                    <td className="num px-3 py-2 text-right text-ink-2">{r.upperBinId - r.lowerBinId + 1}</td>
                    <td className="num whitespace-nowrap px-3 py-2 text-right text-ink-2">{usd(r.depositUsd)}</td>
                    <td className="num px-3 py-2 text-right text-ink-2">{pct(r.timeInRangePct, { digits: 0 })}</td>
                    <td className="num whitespace-nowrap px-3 py-2 text-right text-ink">{usd(r.feesUsd, { digits: r.feesUsd < 1 ? 3 : 2 })}</td>
                    <td className="num whitespace-nowrap px-3 py-2 text-right text-ink">{Number.isFinite(sim) ? usd(sim, { digits: sim < 1 ? 3 : 2 }) : "replay failed"}</td>
                    <td className={`num whitespace-nowrap py-2 pl-3 pr-4 text-right ${e === null ? "text-ink-3" : Math.abs(e) <= 25 ? "text-ink" : "text-ink-2"}`}>
                      {e === null ? "not compared" : pct(e, { sign: true, digits: 0 })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {sorted.length > 20 || skippedTotal ? (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line px-4 py-2.5 text-[13px]">
            {sorted.length > 20 ? (
              <button type="button" onClick={() => setAll(!all)} className="text-accent hover:underline">
                {all ? "Show the newest 20" : `Show all ${sorted.length}`}
              </button>
            ) : null}
            {skippedTotal ? (
              <span className="text-ink-3">
                Not replayed:{" "}
                {Object.entries(skipped ?? {})
                  .filter(([, n]) => n > 0)
                  .map(([k, n]) => `${n.toLocaleString()} ${SKIP_LABEL[k] ?? k}`)
                  .join(", ")}
                .
              </span>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
