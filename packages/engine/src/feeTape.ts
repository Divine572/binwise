/**
 * The fee tape: for every candle, the bins the price is assumed to have visited and the fee rate charged at
 * each visit. It depends only on the candles and the pool, not on the LP position, so it is computed once
 * and shared by every strategy run on the same data (the grid runs many strategies over one tape).
 *
 * Fee calibration: Meteora reports each pool's real fees per UTC day. When `calibration` is given, the
 * mechanistic per-visit rates of each day are scaled so the day's simulated pool-wide fees equal the reported
 * total. The intra-day pattern (higher fees in volatile moments) comes from the model; the level comes
 * from the data. Days without a target keep their mechanistic rates.
 */
import { binIdFromPrice } from "./dlmm.js";
import { FEE_PRECISION, newVolatilityState, totalFeeRate, updateReferences, updateVolatilityAccumulator } from "./fees.js";
import { binPath, waypointOrder, type PathAssumption } from "./path.js";
import type { Candle, PoolConfig } from "./types.js";

/** Reported real fee rate for one UTC day: (LP fees + protocol fees) / volume. */
export type DailyFeeTarget = { day: number; totalFeeRate: number };

export type FeeTape = {
  /** visits of candle i are indices [start[i], start[i+1]). */
  start: Uint32Array;
  binIds: Int32Array;
  dirs: Int8Array;
  /** Total fee rate (fraction, e.g. 0.0004) at each visit, after calibration. */
  rates: Float64Array;
  /** Mechanistic rate before calibration, for diagnostics. */
  modelRates: Float64Array;
  lowBin: Int32Array;
  highBin: Int32Array;
  closeBin: Int32Array;
  /** Candle volume in token Y split evenly over its visits. */
  volPerVisitY: Float64Array;
  valid: Uint8Array;
  days: { day: number; modelRate: number; targetRate: number | null; scale: number }[];
};

const cache = new WeakMap<readonly Candle[], Map<string, FeeTape>>();

export function buildFeeTape(
  candles: readonly Candle[],
  pool: PoolConfig,
  pathAssumption: PathAssumption,
  candleSec: number,
  calibration?: readonly DailyFeeTarget[],
): FeeTape {
  const key = JSON.stringify([pool, pathAssumption, candleSec, calibration ?? null]);
  let byKey = cache.get(candles);
  const hit = byKey?.get(key);
  if (hit) return hit;

  const fee = pool.fee;
  const toBin = (p: number) => binIdFromPrice(p, fee.binStep, pool.decimalsX, pool.decimalsY, "floor");
  const n = candles.length;
  const start = new Uint32Array(n + 1);
  const lowBin = new Int32Array(n);
  const highBin = new Int32Array(n);
  const closeBin = new Int32Array(n);
  const volPerVisitY = new Float64Array(n);
  const valid = new Uint8Array(n);
  const bins: number[] = [];
  const dirs: number[] = [];
  const rates: number[] = [];

  const first = candles.find((c) => c.o > 0);
  const vol = newVolatilityState(first ? toBin(first.o) : 0, (first?.t ?? 0) - fee.decayPeriod);
  const dayModel = new Map<number, { vol: number; fee: number }>();

  for (let i = 0; i < n; i++) {
    start[i] = bins.length;
    const k = candles[i]!;
    if (!(k.o > 0 && k.h > 0 && k.l > 0 && k.c > 0)) continue;
    valid[i] = 1;
    const q = k.quoteUsd ?? 1;
    const wps = waypointOrder(k.o, k.h, k.l, k.c, pathAssumption).map(toBin);
    lowBin[i] = Math.min(...wps);
    highBin[i] = Math.max(...wps);
    closeBin[i] = wps[3]!;
    const visits = binPath(wps);
    const m = visits.length;
    volPerVisitY[i] = Math.max(0, k.volumeUsd) / q / m;
    const day = Math.floor(k.t / 86400) * 86400;
    let d = dayModel.get(day);
    if (!d) dayModel.set(day, (d = { vol: 0, fee: 0 }));
    for (let j = 0; j < m; j++) {
      const v = visits[j]!;
      const ts = k.t + (candleSec * j) / m;
      updateReferences(vol, fee, v.binId, ts);
      updateVolatilityAccumulator(vol, fee, v.binId);
      // Observed on mainnet LbPair accounts: last_update_timestamp moved when a swap changed the active bin and
      // stayed put across swaps inside one bin. This is the least certain part of the model; see methodology.
      if (v.dir !== 0) vol.lastUpdateTimestamp = ts;
      const r = totalFeeRate(fee, vol.volatilityAccumulator) / FEE_PRECISION;
      bins.push(v.binId);
      dirs.push(v.dir);
      rates.push(r);
      d.vol += volPerVisitY[i]! * q;
      d.fee += volPerVisitY[i]! * q * r;
    }
  }
  start[n] = bins.length;

  const targets = new Map((calibration ?? []).map((c) => [c.day, c.totalFeeRate]));
  const days = [...dayModel.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, d]) => {
      const modelRate = d.vol > 0 ? d.fee / d.vol : 0;
      const target = targets.get(day);
      const scale = target !== undefined && modelRate > 0 ? target / modelRate : 1;
      return { day, modelRate, targetRate: target ?? null, scale };
    });
  const scaleByDay = new Map(days.map((d) => [d.day, d.scale]));

  const modelRates = Float64Array.from(rates);
  const out = Float64Array.from(rates);
  for (let i = 0; i < n; i++) {
    const s = scaleByDay.get(Math.floor(candles[i]!.t / 86400) * 86400) ?? 1;
    if (s !== 1) for (let j = start[i]!; j < start[i + 1]!; j++) out[j] = out[j]! * s;
  }

  const tape: FeeTape = {
    start,
    binIds: Int32Array.from(bins),
    dirs: Int8Array.from(dirs),
    rates: out,
    modelRates,
    lowBin,
    highBin,
    closeBin,
    volPerVisitY,
    valid,
    days,
  };
  if (!byKey) cache.set(candles, (byKey = new Map()));
  byKey.set(key, tape);
  return tape;
}
