/// <reference lib="webworker" />
import { runGrid, simulate, type Candle, type DailyFeeTarget, type PoolConfig, type SimOptions, type Strategy } from "@binwise/engine";
import type { CandleRow } from "./types";

type InitMsg = { type: "init"; id: number; candles: CandleRow[]; pool: PoolConfig; feeTargets: DailyFeeTarget[] };
type RunMsg = { type: "run"; id: number; strategy: Strategy; opts: Omit<SimOptions, "feeCalibration">; calibrate: boolean };
type GridMsg = { type: "grid"; id: number; strategies: Strategy[]; opts: Omit<SimOptions, "feeCalibration">; calibrate: boolean };

let candles: Candle[] = [];
let pool: PoolConfig | null = null;
let feeTargets: DailyFeeTarget[] = [];

self.onmessage = (e: MessageEvent<InitMsg | RunMsg | GridMsg>) => {
  const m = e.data;
  try {
    if (m.type === "init") {
      // Keep one array identity so the engine's fee tape cache is reused across runs.
      candles = m.candles.map(([t, o, h, l, c, v, q]) => ({ t, o, h, l, c, volumeUsd: v, quoteUsd: q }));
      pool = m.pool;
      feeTargets = m.feeTargets;
      self.postMessage({ type: "ready", id: m.id });
      return;
    }
    if (!pool) throw new Error("worker not initialised");
    const t0 = performance.now();
    if (m.type === "grid") {
      const opts = { ...m.opts, ...(m.calibrate && feeTargets.length ? { feeCalibration: feeTargets } : {}) };
      const rows = runGrid(candles, pool, m.strategies, opts, (done, total) => {
        if (done % 4 === 0 || done === total) self.postMessage({ type: "progress", id: m.id, done, total });
      });
      self.postMessage({ type: "grid", id: m.id, rows, ms: performance.now() - t0 });
      return;
    }
    const result = simulate(candles, pool, m.strategy, {
      ...m.opts,
      ...(m.calibrate && feeTargets.length ? { feeCalibration: feeTargets } : {}),
    });
    self.postMessage({ type: "result", id: m.id, result, ms: performance.now() - t0 });
  } catch (err) {
    self.postMessage({ type: "error", id: m.id, error: err instanceof Error ? err.message : String(err) });
  }
};
