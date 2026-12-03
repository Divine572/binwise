/**
 * DLMM fee model, transcribed from @meteora-ag/dlmm 1.9.14 (src/dlmm/helpers/fee.ts and
 * DLMM.updateReference / DLMM.updateVolatilityAccumulator). All rates are in FEE_PRECISION (1e9) units.
 *
 *   baseFee     = baseFactor * binStep * 10 * 10^baseFeePowerFactor
 *   variableFee = ceil(variableFeeControl * (volatilityAccumulator * binStep)^2 / 1e11)
 *   totalFee    = min(baseFee + variableFee, MAX_FEE_RATE)          MAX_FEE_RATE = 1e8 (10%)
 *
 * Volatility accumulator, per swap:
 *   elapsed = now - lastUpdateTimestamp
 *   if elapsed >= filterPeriod:
 *       indexReference = activeId
 *       volatilityReference = elapsed < decayPeriod ? floor(volatilityAccumulator * reductionFactor / 10_000) : 0
 *   then for each bin the swap touches:
 *       volatilityAccumulator = min(volatilityReference + |indexReference - activeId| * 10_000, maxVolatilityAccumulator)
 */
import { BASIS_POINT_MAX } from "./dlmm.js";

export const FEE_PRECISION = 1_000_000_000;
export const MAX_FEE_RATE = 100_000_000;

export type FeeParams = {
  binStep: number;
  baseFactor: number;
  baseFeePowerFactor: number;
  variableFeeControl: number;
  filterPeriod: number; // seconds
  decayPeriod: number; // seconds
  reductionFactor: number; // bps
  maxVolatilityAccumulator: number;
  protocolShareBps: number; // share of each fee that goes to the protocol, in bps
};

export type VolatilityState = {
  volatilityAccumulator: number;
  volatilityReference: number;
  indexReference: number;
  lastUpdateTimestamp: number;
};

export function baseFeeRate(p: Pick<FeeParams, "baseFactor" | "binStep" | "baseFeePowerFactor">): number {
  return p.baseFactor * p.binStep * 10 * Math.pow(10, p.baseFeePowerFactor);
}

export function variableFeeRate(
  p: Pick<FeeParams, "variableFeeControl" | "binStep">,
  volatilityAccumulator: number,
): number {
  if (p.variableFeeControl <= 0) return 0;
  // BigInt: (va * binStep)^2 * vfc overflows 2^53 for realistic inputs.
  const sq = BigInt(Math.round(volatilityAccumulator)) * BigInt(p.binStep);
  const vFee = BigInt(p.variableFeeControl) * sq * sq;
  const denom = 100_000_000_000n;
  return Number((vFee + denom - 1n) / denom);
}

export function totalFeeRate(p: FeeParams, volatilityAccumulator: number): number {
  return Math.min(baseFeeRate(p) + variableFeeRate(p, volatilityAccumulator), MAX_FEE_RATE);
}

export function newVolatilityState(activeId: number, timestamp: number): VolatilityState {
  return { volatilityAccumulator: 0, volatilityReference: 0, indexReference: activeId, lastUpdateTimestamp: timestamp };
}

/** Mutates state. Called once at the start of each swap. */
export function updateReferences(s: VolatilityState, p: FeeParams, activeId: number, now: number): void {
  const elapsed = now - s.lastUpdateTimestamp;
  if (elapsed >= p.filterPeriod) {
    s.indexReference = activeId;
    s.volatilityReference =
      elapsed < p.decayPeriod ? Math.floor((s.volatilityAccumulator * p.reductionFactor) / BASIS_POINT_MAX) : 0;
  }
}

/** Mutates state. Called for each bin a swap touches. */
export function updateVolatilityAccumulator(s: VolatilityState, p: FeeParams, activeId: number): void {
  const deltaId = Math.abs(s.indexReference - activeId);
  s.volatilityAccumulator = Math.min(s.volatilityReference + deltaId * BASIS_POINT_MAX, p.maxVolatilityAccumulator);
}

/**
 * Derive baseFactor from the API's base_fee_pct (e.g. 0.04 means 0.04%), assuming baseFeePowerFactor = 0
 * unless the result is not an integer, in which case the smallest power factor that makes it one is used.
 */
export function baseFactorFromPct(baseFeePct: number, binStep: number): { baseFactor: number; baseFeePowerFactor: number } {
  const rate = (baseFeePct / 100) * FEE_PRECISION;
  for (let pf = 0; pf <= 4; pf++) {
    const bf = rate / (binStep * 10 * Math.pow(10, pf));
    if (Math.abs(bf - Math.round(bf)) < 1e-6 && Math.round(bf) <= 65535) {
      return { baseFactor: Math.round(bf), baseFeePowerFactor: pf };
    }
  }
  return { baseFactor: rate / (binStep * 10), baseFeePowerFactor: 0 };
}
