import type { SimResult } from "@binwise/engine";
import { duration, pct, usd } from "@/lib/format";
import { StatTile } from "./ui";

export function KpiRow({ result }: { result: SimResult }) {
  const p = result.pnl;
  const days = Math.max(1 / 24, (result.endTime - result.startTime) / 86400);
  const feeApr = (p.feesUsd / result.depositUsd) * (365 / days) * 100;
  const vsHodl = result.finalValueUsd - result.hodlValueUsd;
  const tone = (v: number): "gain" | "loss" | "neutral" => (v > 0 ? "gain" : v < 0 ? "loss" : "neutral");
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line md:grid-cols-3 xl:grid-cols-6">
      <StatTile hero label="Net PnL" value={usd(p.netUsd, { sign: true })} tone={tone(p.netUsd)} sub={pct((p.netUsd / result.depositUsd) * 100, { sign: true })} />
      <StatTile label="Fees earned" value={usd(p.feesUsd)} sub={`${pct(feeApr, { digits: 1 })} APR`} help="Annualised from this window; not a forecast" />
      <StatTile label="vs HODL" value={usd(vsHodl, { sign: true })} tone={tone(vsHodl)} sub={pct((vsHodl / result.hodlValueUsd) * 100, { sign: true })} />
      <StatTile label="Time in range" value={pct(result.timeInRangePct, { digits: 1 })} sub={`longest out ${duration(result.longestOutOfRangeSec)}`} />
      <StatTile label="Max drawdown" value={pct(result.maxDrawdownPct)} sub={usd(-result.maxDrawdownUsd)} />
      <StatTile label="Rebalances" value={String(result.rebalances)} sub={`${usd(result.pnl.rebalanceCostUsd)} in costs`} />
    </div>
  );
}
