import { describe, expect, it } from "vitest";
import {
  baseFactorFromPct,
  baseFeeRate,
  binIdFromPrice,
  binPrice,
  binPricePerLamport,
  newVolatilityState,
  rangeToBins,
  totalFeeRate,
  updateReferences,
  updateVolatilityAccumulator,
  variableFeeRate,
  type FeeParams,
} from "../src/index.js";

// Reference values produced by running @meteora-ag/dlmm 1.9.14 (getBaseFee, getVariableFee, getTotalFee,
// getPriceOfBinByBinId) directly on these inputs.
describe("bin price (vs SDK getPriceOfBinByBinId)", () => {
  it("binStep 4, binId -5000", () => {
    expect(binPricePerLamport(-5000, 4)).toBeCloseTo(0.13538941374096655648, 12);
  });
  it("binStep 100, binId 10", () => {
    expect(binPricePerLamport(10, 100)).toBeCloseTo(1.10462212541120451, 12);
  });
  it("binId 0 is price 1 per lamport", () => {
    expect(binPricePerLamport(0, 25)).toBe(1);
  });
});

describe("price orientation and decimals (SOL-USDC, X=SOL 9dp, Y=USDC 6dp)", () => {
  const step = 4;
  it("a ~$70 SOL price maps to a negative bin, and the bin brackets the price", () => {
    const p = 70.43468718389758;
    const b = binIdFromPrice(p, step, 9, 6);
    expect(b).toBeLessThan(0);
    expect(binPrice(b, step, 9, 6)).toBeLessThanOrEqual(p);
    expect(binPrice(b + 1, step, 9, 6)).toBeGreaterThan(p);
  });
  it("inverting the price (USDC per SOL vs SOL per USDC) lands far away: catches flipped orientation", () => {
    const right = binIdFromPrice(70.43, step, 9, 6);
    const flipped = binIdFromPrice(1 / 70.43, step, 9, 6);
    expect(Math.abs(right - flipped)).toBeGreaterThan(10_000);
  });
  it("round-trips exact bin prices", () => {
    for (const b of [-6649, -1, 0, 1, 5000]) {
      expect(binIdFromPrice(binPrice(b, step, 9, 6), step, 9, 6)).toBe(b);
    }
  });
});

describe("rangeToBins", () => {
  it("±5% at binStep 10 is about 49 bins up, 51 down", () => {
    const r = rangeToBins(0, 0.05, 10);
    expect(r.maxBin).toBe(Math.round(Math.log(1.05) / Math.log(1.001)));
    expect(r.minBin).toBe(-Math.round(-Math.log(0.95) / Math.log(1.001)));
  });
});

const params: FeeParams = {
  binStep: 100,
  baseFactor: 8000,
  baseFeePowerFactor: 0,
  variableFeeControl: 7500,
  filterPeriod: 30,
  decayPeriod: 600,
  reductionFactor: 5000,
  maxVolatilityAccumulator: 350000,
  protocolShareBps: 500,
};

describe("fees (vs SDK)", () => {
  it("base fee", () => {
    expect(baseFeeRate({ baseFactor: 10000, binStep: 4, baseFeePowerFactor: 0 })).toBe(400000);
    expect(baseFeeRate({ baseFactor: 8000, binStep: 100, baseFeePowerFactor: 0 })).toBe(8000000);
    expect(baseFeeRate({ baseFactor: 1000, binStep: 10, baseFeePowerFactor: 1 })).toBe(1000000);
  });
  it("variable fee", () => {
    expect(variableFeeRate({ variableFeeControl: 40000, binStep: 10 }, 10000)).toBe(4000);
    expect(variableFeeRate({ variableFeeControl: 7500, binStep: 100 }, 350000)).toBe(91875000);
    expect(variableFeeRate({ variableFeeControl: 0, binStep: 100 }, 350000)).toBe(0);
  });
  it("total fee is capped at 10%", () => {
    expect(totalFeeRate(params, 350000)).toBe(99875000);
    expect(totalFeeRate({ ...params, baseFactor: 20000 }, 350000)).toBe(100000000);
  });
  it("base factor from the API's base_fee_pct", () => {
    expect(baseFactorFromPct(0.04, 4)).toEqual({ baseFactor: 10000, baseFeePowerFactor: 0 });
    expect(baseFactorFromPct(0.8, 100)).toEqual({ baseFactor: 8000, baseFeePowerFactor: 0 });
  });
});

describe("volatility accumulator (hand-computed from the SDK logic)", () => {
  it("accumulates within the filter period, decays after it, resets after the decay period", () => {
    const s = newVolatilityState(100, 0);
    const step = (t: number, id: number) => {
      updateReferences(s, params, id, t);
      updateVolatilityAccumulator(s, params, id);
      s.lastUpdateTimestamp = t;
      return [s.volatilityAccumulator, s.volatilityReference, s.indexReference];
    };
    expect(step(10, 101)).toEqual([10000, 0, 100]); // 10s < filter: no reference update
    expect(step(15, 103)).toEqual([30000, 0, 100]);
    expect(step(50, 103)).toEqual([15000, 15000, 103]); // 35s >= filter: ref = 30000 * 0.5
    expect(step(60, 99)).toEqual([55000, 15000, 103]); // 15000 + 4 bins * 10000
    expect(step(800, 99)).toEqual([0, 0, 99]); // 740s >= decay: reset
  });
  it("is capped at maxVolatilityAccumulator", () => {
    const s = newVolatilityState(0, 0);
    updateVolatilityAccumulator(s, params, 1000);
    expect(s.volatilityAccumulator).toBe(350000);
  });
});
