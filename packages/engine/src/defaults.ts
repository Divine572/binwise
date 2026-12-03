import { baseFactorFromPct, type FeeParams } from "./fees.js";

type VarPreset = { variableFeeControl: number; maxVolatilityAccumulator: number; filterPeriod: number; decayPeriod: number; reductionFactor: number };

/**
 * Variable-fee parameters are not returned by Meteora's REST API. These presets come from decoding the
 * on-chain LbPair accounts of the top 300 DLMM pools by 24h volume (scripts/research-fee-params.ts,
 * 3 Dec 2026). Within each bin step nearly every pool uses the same values; the most common set is used.
 * A pool can still deviate (e.g. 4 of 34 sampled bin-step-80 pools used vfc 50000 / filter 10 / decay 120),
 * so results always say these are presets, not the pool's own parameters.
 */
export const VARIABLE_FEE_PRESETS: Record<number, VarPreset> = {
  1: { variableFeeControl: 2000000, maxVolatilityAccumulator: 100000, filterPeriod: 10, decayPeriod: 120, reductionFactor: 5000 },
  2: { variableFeeControl: 500000, maxVolatilityAccumulator: 250000, filterPeriod: 10, decayPeriod: 120, reductionFactor: 5000 },
  4: { variableFeeControl: 120000, maxVolatilityAccumulator: 300000, filterPeriod: 30, decayPeriod: 600, reductionFactor: 5000 },
  5: { variableFeeControl: 120000, maxVolatilityAccumulator: 300000, filterPeriod: 30, decayPeriod: 600, reductionFactor: 5000 },
  8: { variableFeeControl: 120000, maxVolatilityAccumulator: 300000, filterPeriod: 30, decayPeriod: 600, reductionFactor: 5000 },
  10: { variableFeeControl: 40000, maxVolatilityAccumulator: 350000, filterPeriod: 30, decayPeriod: 600, reductionFactor: 5000 },
  15: { variableFeeControl: 30000, maxVolatilityAccumulator: 350000, filterPeriod: 30, decayPeriod: 600, reductionFactor: 5000 },
  16: { variableFeeControl: 30000, maxVolatilityAccumulator: 350000, filterPeriod: 30, decayPeriod: 600, reductionFactor: 5000 },
  20: { variableFeeControl: 20000, maxVolatilityAccumulator: 350000, filterPeriod: 30, decayPeriod: 600, reductionFactor: 5000 },
  25: { variableFeeControl: 15000, maxVolatilityAccumulator: 350000, filterPeriod: 30, decayPeriod: 600, reductionFactor: 5000 },
  30: { variableFeeControl: 15000, maxVolatilityAccumulator: 350000, filterPeriod: 30, decayPeriod: 600, reductionFactor: 5000 },
  50: { variableFeeControl: 10000, maxVolatilityAccumulator: 250000, filterPeriod: 120, decayPeriod: 1200, reductionFactor: 5000 },
  75: { variableFeeControl: 7500, maxVolatilityAccumulator: 150000, filterPeriod: 300, decayPeriod: 1200, reductionFactor: 5000 },
  80: { variableFeeControl: 7500, maxVolatilityAccumulator: 150000, filterPeriod: 300, decayPeriod: 1200, reductionFactor: 5000 },
  100: { variableFeeControl: 7500, maxVolatilityAccumulator: 150000, filterPeriod: 300, decayPeriod: 1200, reductionFactor: 5000 },
  125: { variableFeeControl: 7500, maxVolatilityAccumulator: 150000, filterPeriod: 300, decayPeriod: 1200, reductionFactor: 5000 },
  200: { variableFeeControl: 7500, maxVolatilityAccumulator: 150000, filterPeriod: 300, decayPeriod: 1200, reductionFactor: 5000 },
  250: { variableFeeControl: 7500, maxVolatilityAccumulator: 150000, filterPeriod: 300, decayPeriod: 1200, reductionFactor: 5000 },
  300: { variableFeeControl: 7500, maxVolatilityAccumulator: 150000, filterPeriod: 300, decayPeriod: 1200, reductionFactor: 5000 },
  400: { variableFeeControl: 7500, maxVolatilityAccumulator: 150000, filterPeriod: 300, decayPeriod: 1200, reductionFactor: 5000 },
};

/** Nearest sampled bin step, for bin steps not in the table. */
export function presetForBinStep(binStep: number): { preset: VarPreset; exact: boolean } {
  const exact = VARIABLE_FEE_PRESETS[binStep];
  if (exact) return { preset: exact, exact: true };
  const steps = Object.keys(VARIABLE_FEE_PRESETS).map(Number);
  const nearest = steps.reduce((a, b) => (Math.abs(b - binStep) < Math.abs(a - binStep) ? b : a));
  return { preset: VARIABLE_FEE_PRESETS[nearest]!, exact: false };
}

/**
 * On-chain protocol share was 10% for 294 of 300 sampled pools (20% for the rest), while the API's
 * protocol_fee_pct said 5% for 123 of them. So the API value is only trusted when it is higher than 10%.
 */
export const MIN_PROTOCOL_SHARE_BPS = 1000;

export function feeParamsFromApi(api: { bin_step: number; base_fee_pct: number; protocol_fee_pct: number }): {
  params: FeeParams;
  usedDefaults: string[];
} {
  const { baseFactor, baseFeePowerFactor } = baseFactorFromPct(api.base_fee_pct, api.bin_step);
  const { preset, exact } = presetForBinStep(api.bin_step);
  return {
    params: {
      binStep: api.bin_step,
      baseFactor,
      baseFeePowerFactor,
      ...preset,
      protocolShareBps: Math.max(MIN_PROTOCOL_SHARE_BPS, Math.round(api.protocol_fee_pct * 100)),
    },
    usedDefaults: [exact ? `bin-step ${api.bin_step} preset` : `nearest bin-step preset (no sample for ${api.bin_step})`],
  };
}
