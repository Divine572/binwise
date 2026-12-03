import { describe, expect, it } from "vitest";
import { binPrice, errorStats, quantile, simulate, type Candle, type PoolConfig } from "../src/index";

const pool: PoolConfig = {
  fee: {
    binStep: 10,
    baseFactor: 10000,
    baseFeePowerFactor: 0,
    variableFeeControl: 40000,
    filterPeriod: 30,
    decayPeriod: 600,
    reductionFactor: 5000,
    maxVolatilityAccumulator: 350000,
    protocolShareBps: 500,
  },
  decimalsX: 6,
  decimalsY: 6,
};
const mid0 = Math.sqrt(binPrice(0, 10, 6, 6) * binPrice(1, 10, 6, 6));
const flat = (n: number, price: number, v: number): Candle[] =>
  Array.from({ length: n }, (_, i) => ({ t: 1_700_000_000 + i * 60, o: price, h: price, l: price, c: price, volumeUsd: v }));

describe("error stats", () => {
  it("computes median absolute error, bias and the total ratio", () => {
    const s = errorStats([
      { simUsd: 15, actualUsd: 10 }, // +50
      { simUsd: 9, actualUsd: 10 }, // -10
      { simUsd: 12, actualUsd: 10 }, // +20
      { simUsd: 5, actualUsd: 0 }, // dropped: no actual fees
    ]);
    expect(s.n).toBe(3);
    expect(s.medianAbsPctErr).toBeCloseTo(20);
    expect(s.biasPct).toBeCloseTo(20);
    expect(s.totalRatio).toBeCloseTo(36 / 30);
    expect(s.within25).toBeCloseTo(2 / 3);
  });
  it("interpolates quantiles", () => {
    expect(quantile([0, 10], 0.5)).toBe(5);
    expect(quantile([1, 2, 3, 4], 0.25)).toBeCloseTo(1.75);
  });
});

describe("fixed-position replay", () => {
  const base = { shape: "spot" as const, rangePct: 0, rebalance: { kind: "never" as const }, rebalanceCostBps: 0, txCostUsd: 0 };
  it("lays out a one-sided Y deposit only in bins at or below the active bin", () => {
    const r = simulate(flat(10, mid0, 0), pool, { ...base, depositUsd: 1000, bins: { minBin: -9, maxBin: 0 }, deposit: { x: 0, y: 1000 } }, {
      liquidity: { kind: "tvl", tvlUsd: 100_000, spreadBins: 10 },
    });
    expect(r.finalValueUsd).toBeCloseTo(1000, 0);
    expect(r.timeInRangePct).toBe(100);
  });
  it("earns nothing while price sits outside the fixed bins", () => {
    const r = simulate(flat(30, mid0, 50_000), pool, { ...base, depositUsd: 1000, bins: { minBin: 20, maxBin: 30 }, deposit: { x: 1000 / binPrice(25, 10, 6, 6), y: 0 } }, {
      liquidity: { kind: "tvl", tvlUsd: 100_000, spreadBins: 10 },
    });
    expect(r.pnl.feesUsd).toBe(0);
    expect(r.timeInRangePct).toBe(0);
  });
});
