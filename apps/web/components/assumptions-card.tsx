import type { SimResult } from "@binwise/engine";
import { dateTime, pct, usd } from "@/lib/format";
import type { BacktestPayload } from "@/lib/types";
import { Card } from "./ui";

export function AssumptionsCard({ result, payload }: { result: SimResult; payload: BacktestPayload }) {
  const a = result.assumptions;
  const m = payload.meta;
  const cal = result.feeDays.filter((d) => d.targetRate !== null);
  const modelRate = avg(cal.map((d) => d.modelRate));
  const targetRate = avg(cal.map((d) => d.targetRate ?? 0));
  const liq =
    a.liquidity.kind === "tvl"
      ? `Pool TVL ${usd(a.liquidity.tvlUsd, { compact: true })} spread over ±${a.liquidity.spreadBins} bins ≈ ${usd(a.otherLiquidityPerBinUsd, { compact: true })} of other LPs per bin`
      : `You hold ${pct(a.liquidity.share * 100, { digits: 1 })} of the active bin at entry ≈ ${usd(a.otherLiquidityPerBinUsd, { compact: true })} of other LPs per bin`;

  const rows: [string, React.ReactNode][] = [
    ["Data window", `${dateTime(result.startTime)} → ${dateTime(result.endTime)} · ${result.candles.toLocaleString()} one-minute candles`],
    [
      "Volume",
      m.volumeSource === "meteora-scaled"
        ? `Coingecko minute volume, rescaled per day to Meteora's reported totals (median ×${m.volumeScaleMedian.toFixed(3)})`
        : "Coingecko minute volume (unscaled)",
    ],
    [
      "Fee level",
      a.feeCalibrated
        ? `Calibrated to Meteora's daily fees: ${pct(targetRate * 100, { digits: 4 })} average real rate (model alone: ${pct(modelRate * 100, { digits: 4 })})`
        : `Model only: ${pct(result.avgFeeRatePct, { digits: 4 })} average simulated rate${cal.length ? ` vs ${pct(targetRate * 100, { digits: 4 })} reported` : ""}`,
    ],
    ["Fee parameters", `${m.feeParamDefaults.join(", ")} · protocol share ${pct(m.protocolShare.used * 100, { digits: 1 })}`],
    ["Other LPs", liq],
    ["Intra-candle path", a.pathAssumption === "byDirection" ? "Up candles O→L→H→C, down candles O→H→L→C" : a.pathAssumption],
    ["Costs per rebalance", `${a.rebalanceCostBps} bps on the swapped amount + ${usd(a.txCostUsd)} fixed`],
    ["Not modelled", "Fee compounding, entry swap cost, farm rewards, MEV and slippage beyond the swap-cost assumption"],
  ];

  return (
    <Card title="Assumptions and data" subtitle="Every input that shapes these numbers. Change them on the left.">
      <dl className="divide-y divide-line text-[13px]">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[150px_1fr] gap-4 py-2">
            <dt className="text-ink-3">{k}</dt>
            <dd className="text-ink-2">{v}</dd>
          </div>
        ))}
      </dl>
      {result.warnings.length || m.warnings.length ? (
        <ul className="mt-3 space-y-1.5 rounded-sm border border-warning/25 bg-warning/[0.06] p-3 text-[12px] text-ink-2">
          {[...new Set([...result.warnings, ...m.warnings])].map((w) => (
            <li key={w} className="flex gap-2">
              <span className="text-warning" aria-hidden>
                ▲
              </span>
              <span>{w}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-[12px] text-ink-3">
        This load: {m.apiCalls.coingecko} Coingecko calls ({m.apiCalls.coingeckoCached} cached), {m.apiCalls.meteora} Meteora calls (
        {m.apiCalls.meteoraCached} cached). Simulation ran in your browser.
      </p>
    </Card>
  );
}

function avg(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}
