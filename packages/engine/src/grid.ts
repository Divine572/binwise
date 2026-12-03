import { simulate } from "./simulate.js";
import type { Shape } from "./shapes.js";
import type { Candle, PoolConfig, Rebalance, SimOptions, SimResult, Strategy } from "./types.js";

export type GridSpec = {
  shapes: Shape[];
  rangePcts: number[];
  rebalances: Rebalance[];
  rebalanceCostBps: number;
  txCostUsd: number;
  depositUsd: number;
};

export function expandGrid(g: GridSpec): Strategy[] {
  const out: Strategy[] = [];
  for (const shape of g.shapes)
    for (const rangePct of g.rangePcts)
      for (const rebalance of g.rebalances)
        out.push({ shape, rangePct, rebalance, rebalanceCostBps: g.rebalanceCostBps, txCostUsd: g.txCostUsd, depositUsd: g.depositUsd });
  return out;
}

export type GridRow = Omit<SimResult, "series" | "path" | "epochs" | "poolDaily" | "feeDays"> & { paretoOptimal: boolean };

/** Runs every strategy and ranks by net PnL. Heavy per-run arrays are dropped; re-run one strategy to chart it. */
export function runGrid(
  candles: readonly Candle[],
  pool: PoolConfig,
  strategies: readonly Strategy[],
  opts: SimOptions,
  onProgress?: (done: number, total: number) => void,
): GridRow[] {
  const rows: GridRow[] = [];
  strategies.forEach((s, i) => {
    const { series: _s, path: _p, epochs: _e, poolDaily: _d, feeDays: _f, ...rest } = simulate(candles, pool, s, { ...opts, maxSeriesPoints: 2 });
    rows.push({ ...rest, paretoOptimal: false });
    onProgress?.(i + 1, strategies.length);
  });
  // Pareto front on (net PnL up, max drawdown down).
  for (const r of rows) {
    r.paretoOptimal = !rows.some(
      (o) =>
        o !== r &&
        o.pnl.netUsd >= r.pnl.netUsd &&
        o.maxDrawdownPct <= r.maxDrawdownPct &&
        (o.pnl.netUsd > r.pnl.netUsd || o.maxDrawdownPct < r.maxDrawdownPct),
    );
  }
  return rows.sort((a, b) => b.pnl.netUsd - a.pnl.netUsd);
}

export function describeStrategy(s: Strategy): string {
  const rb =
    s.rebalance.kind === "never"
      ? "never rebalance"
      : s.rebalance.kind === "outOfRange"
        ? `rebalance ${s.rebalance.afterMinutes}m after leaving range`
        : `rebalance every ${s.rebalance.minutes}m`;
  return `${s.shape} ±${(s.rangePct * 100).toFixed(1)}%, ${rb}`;
}
