import { describe, expect, it } from "vitest";
import {
  binPrice,
  binPath,
  expandGrid,
  rangeToBins,
  runGrid,
  shapeWeights,
  simulate,
  waypointOrder,
  type Candle,
  type FeeParams,
  type PoolConfig,
  type Strategy,
} from "../src/index.js";

const fee: FeeParams = {
  binStep: 10,
  baseFactor: 10000, // 0.1% base fee
  baseFeePowerFactor: 0,
  variableFeeControl: 40000,
  filterPeriod: 30,
  decayPeriod: 600,
  reductionFactor: 5000,
  maxVolatilityAccumulator: 350000,
  protocolShareBps: 500,
};
const pool: PoolConfig = { fee, decimalsX: 6, decimalsY: 6 };
const spot: Strategy = {
  shape: "spot",
  rangePct: 0.05,
  rebalance: { kind: "never" },
  rebalanceCostBps: 0,
  txCostUsd: 0,
  depositUsd: 10_000,
};
// A price in the middle of bin 0 (binStep 10, equal decimals: P(0) = 1).
const mid0 = Math.sqrt(binPrice(0, 10, 6, 6) * binPrice(1, 10, 6, 6));

function flat(n: number, price: number, volumeUsd: number, t0 = 1_700_000_000): Candle[] {
  return Array.from({ length: n }, (_, i) => ({ t: t0 + i * 60, o: price, h: price, l: price, c: price, volumeUsd }));
}

describe("candle path", () => {
  it("up candle goes O-L-H-C, down candle O-H-L-C", () => {
    expect(waypointOrder(1, 3, 0.5, 2, "byDirection")).toEqual([1, 0.5, 3, 2]);
    expect(waypointOrder(2, 3, 0.5, 1, "byDirection")).toEqual([2, 3, 0.5, 1]);
    expect(waypointOrder(2, 3, 0.5, 1, "OLHC")).toEqual([2, 0.5, 3, 1]);
  });
  it("visits every bin step by step", () => {
    expect(binPath([0, -2, 1, 1]).map((v) => v.binId)).toEqual([0, -1, -2, -1, 0, 1]);
    expect(binPath([0, -2, 1]).map((v) => v.dir)).toEqual([0, -1, -1, 1, 1, 1]);
  });
});

describe("shapes", () => {
  it("spot is flat, curve peaks at the active bin, bid-ask is highest at the edges", () => {
    const s = shapeWeights("spot", -3, 3, 0).map((w) => w.weight);
    expect(new Set(s).size).toBe(1);
    const c = shapeWeights("curve", -3, 3, 0).map((w) => w.weight);
    expect(Math.max(...c)).toBe(c[3]);
    expect(c[0]!).toBeLessThan(c[2]!);
    expect(c[6]).toBe(0); // SDK curve: ask-side delta = -x0 / maxDelta reaches zero at the top bin
    const b = shapeWeights("bidask", -3, 3, 0).map((w) => w.weight);
    expect(b).toEqual([4, 3, 2, 1, 1, 2, 3]);
  });
});

describe("simulate: flat price", () => {
  it("earns exactly volume x base fee x LP share x pool share, with no IL", () => {
    const candles = flat(100, mid0, 1000);
    const r = simulate(candles, pool, spot, { liquidity: { kind: "activeShare", share: 0.5 } });
    // 100 candles x $1000 x 0.1% x 95% (after 5% protocol) x 50% share of the active bin
    expect(r.pnl.feesUsdAtEarn).toBeCloseTo(100 * 1000 * 0.001 * 0.95 * 0.5, 8);
    // Half the fees are paid in X at the bin price P(0); the end valuation uses the market price, which sits
    // half a bin step (0.05%) higher, so the X half is worth up to ~0.05% more at the end.
    const xHalfUplift = (r.pnl.feesUsdAtEarn / 2) * (mid0 / binPrice(0, 10, 6, 6) - 1);
    expect(r.pnl.feesUsd).toBeCloseTo(r.pnl.feesUsdAtEarn + xHalfUplift, 8);
    expect(r.pnl.marketMoveUsd).toBeCloseTo(0, 8);
    expect(r.pnl.ilUsd).toBeCloseTo(0, 6);
    expect(r.finalValueUsd).toBeCloseTo(10_000 + r.pnl.feesUsd, 6);
    expect(r.timeInRangePct).toBe(100);
    expect(r.poolLpFeesUsd).toBeCloseTo(100 * 1000 * 0.001 * 0.95, 8);
  });
});

describe("simulate: price leaves the range", () => {
  const up = binPrice(200, 10, 6, 6) * 1.0001; // far above a ±5% range around bin 0
  const candles: Candle[] = [
    ...flat(5, mid0, 0),
    ...flat(30, up, 0, 1_700_000_000 + 5 * 60),
  ];

  it("ends fully in quote token, below HODL (impermanent loss)", () => {
    const r = simulate(candles, pool, spot, { liquidity: { kind: "activeShare", share: 0.5 } });
    expect(r.pnl.ilUsd).toBeLessThan(0);
    expect(r.finalValueUsd).toBeLessThan(r.hodlValueUsd);
    expect(r.timeInRangePct).toBeLessThan(20);
    expect(r.longestOutOfRangeSec).toBe(30 * 60);
    // Above the range every bin holds Y, worth its liquidity: total = sum of liquidity.
    const totalLiq = r.epochs[0]!.bins.reduce((a, b) => a + b.liquidityUsd, 0);
    expect(r.finalValueUsd).toBeCloseTo(totalLiq, 6);
  });

  it("rebalances once after the out-of-range delay and charges its costs", () => {
    const s: Strategy = { ...spot, rebalance: { kind: "outOfRange", afterMinutes: 10 }, rebalanceCostBps: 30, txCostUsd: 0.5 };
    const r = simulate(candles, pool, s, { liquidity: { kind: "activeShare", share: 0.5 } });
    expect(r.rebalances).toBe(1);
    expect(r.epochs).toHaveLength(2);
    expect(r.pnl.rebalanceCostUsd).toBeGreaterThan(0.5);
    // Recentering an all-Y position swaps roughly half of it into X.
    expect(r.pnl.rebalanceCostUsd).toBeLessThan(0.5 + 0.003 * r.finalValueUsd);
    expect(r.timeInRangePct).toBeGreaterThan(50);
  });

  it("interval rebalancing fires on schedule", () => {
    const s: Strategy = { ...spot, rebalance: { kind: "interval", minutes: 10 } };
    const r = simulate(candles, pool, s, { liquidity: { kind: "activeShare", share: 0.5 } });
    expect(r.rebalances).toBe(3);
  });
});

describe("simulate: accounting", () => {
  const candles: Candle[] = [];
  let p = mid0;
  for (let i = 0; i < 500; i++) {
    const o = p;
    p = p * (1 + 0.002 * Math.sin(i / 7) + 0.0005 * Math.cos(i / 3));
    candles.push({ t: 1_700_000_000 + i * 60, o, h: Math.max(o, p) * 1.001, l: Math.min(o, p) * 0.999, c: p, volumeUsd: 500 + (i % 13) * 40 });
  }
  const opts = { liquidity: { kind: "tvl" as const, tvlUsd: 200_000, spreadBins: 50 } };

  it("net = market move + IL + fees - costs, for every shape and rebalance rule", () => {
    for (const s of expandGrid({
      shapes: ["spot", "curve", "bidask"],
      rangePcts: [0.01, 0.05],
      rebalances: [{ kind: "never" }, { kind: "outOfRange", afterMinutes: 5 }, { kind: "interval", minutes: 60 }],
      rebalanceCostBps: 20,
      txCostUsd: 0.1,
      depositUsd: 5000,
    })) {
      const r = simulate(candles, pool, s, opts);
      const { netUsd, marketMoveUsd, ilUsd, feesUsd, rebalanceCostUsd } = r.pnl;
      expect(netUsd).toBeCloseTo(marketMoveUsd + ilUsd + feesUsd - rebalanceCostUsd, 8);
      expect(feesUsd).toBeGreaterThan(0);
      expect(r.maxDrawdownPct).toBeGreaterThanOrEqual(0);
    }
  });

  it("is deterministic", () => {
    const a = simulate(candles, pool, spot, opts);
    const b = simulate(candles, pool, spot, opts);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("variable fee raises the average fee rate above the base fee when price moves", () => {
    const r = simulate(candles, pool, spot, opts);
    expect(r.avgFeeRatePct).toBeGreaterThan(0.1);
  });

  it("grid ranks by net PnL and marks a Pareto front", () => {
    const rows = runGrid(
      candles,
      pool,
      expandGrid({ shapes: ["spot", "curve"], rangePcts: [0.01, 0.03], rebalances: [{ kind: "never" }], rebalanceCostBps: 0, txCostUsd: 0, depositUsd: 1000 }),
      opts,
    );
    expect(rows).toHaveLength(4);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1]!.pnl.netUsd).toBeGreaterThanOrEqual(rows[i]!.pnl.netUsd);
    expect(rows.some((r) => r.paretoOptimal)).toBe(true);
  });

  it("deposit range matches rangeToBins", () => {
    const r = simulate(candles, pool, spot, opts);
    const exp = rangeToBins(r.epochs[0]!.centerBin, 0.05, 10);
    expect([r.epochs[0]!.minBin, r.epochs[0]!.maxBin]).toEqual([exp.minBin, exp.maxBin]);
  });
});

describe("fee calibration", () => {
  const candles: Candle[] = [];
  let p = mid0;
  for (let i = 0; i < 3 * 1440; i++) {
    const o = p;
    p = p * (1 + 0.003 * Math.sin(i / 11));
    candles.push({ t: 1_700_006_400 + i * 60, o, h: Math.max(o, p) * 1.002, l: Math.min(o, p) * 0.998, c: p, volumeUsd: 1000 });
  }
  const opts = { liquidity: { kind: "activeShare" as const, share: 0.1 } };

  it("scales each day's pool fees to the reported rate and leaves uncalibrated days alone", () => {
    const base = simulate(candles, pool, spot, opts);
    const days = base.poolDaily.map((d) => d.day);
    const target = [{ day: days[0]!, totalFeeRate: 0.0012 }];
    const cal = simulate(candles, pool, spot, { ...opts, feeCalibration: target });
    const d0 = cal.poolDaily[0]!;
    expect(d0.totalFeesUsd / d0.volumeUsd).toBeCloseTo(0.0012, 10);
    expect(cal.poolDaily[1]!.totalFeesUsd).toBeCloseTo(base.poolDaily[1]!.totalFeesUsd, 8);
    expect(cal.feeDays[0]!.targetRate).toBe(0.0012);
    expect(cal.assumptions.feeCalibrated).toBe(true);
  });

  it("reuses the fee tape across strategies on the same candles", () => {
    const t0 = performance.now();
    simulate(candles, pool, { ...spot, rangePct: 0.02 }, opts);
    const first = performance.now() - t0;
    const t1 = performance.now();
    simulate(candles, pool, { ...spot, rangePct: 0.03 }, opts);
    expect(performance.now() - t1).toBeLessThan(first * 2 + 50);
  });
});
