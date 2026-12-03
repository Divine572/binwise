import { baseFactorFromPct, type FeeParams } from "./fees.js";

/**
 * Variable-fee parameters are not returned by Meteora's REST API (GET /pools/{address} only gives
 * bin_step, base_fee_pct, max_fee_pct, protocol_fee_pct). Until a pool's own on-chain parameters are read,
 * these defaults are used and every result says so.
 *
 * STATUS: provisional. filterPeriod / decayPeriod / reductionFactor are Meteora's common preset values;
 * variableFeeControl and maxVolatilityAccumulator per bin step still need checking against real
 * lb_pair accounts (milestone 2). Keep `verified` false until they are.
 */
export const VARIABLE_FEE_DEFAULTS = {
  verified: false,
  filterPeriod: 30,
  decayPeriod: 600,
  reductionFactor: 5000,
  byBinStep: {} as Record<number, { variableFeeControl: number; maxVolatilityAccumulator: number }>,
  fallback: { variableFeeControl: 7500, maxVolatilityAccumulator: 150000 },
};

export function feeParamsFromApi(api: { bin_step: number; base_fee_pct: number; protocol_fee_pct: number }): {
  params: FeeParams;
  usedDefaults: string[];
} {
  const { baseFactor, baseFeePowerFactor } = baseFactorFromPct(api.base_fee_pct, api.bin_step);
  const v = VARIABLE_FEE_DEFAULTS.byBinStep[api.bin_step] ?? VARIABLE_FEE_DEFAULTS.fallback;
  return {
    params: {
      binStep: api.bin_step,
      baseFactor,
      baseFeePowerFactor,
      variableFeeControl: v.variableFeeControl,
      maxVolatilityAccumulator: v.maxVolatilityAccumulator,
      filterPeriod: VARIABLE_FEE_DEFAULTS.filterPeriod,
      decayPeriod: VARIABLE_FEE_DEFAULTS.decayPeriod,
      reductionFactor: VARIABLE_FEE_DEFAULTS.reductionFactor,
      protocolShareBps: Math.round(api.protocol_fee_pct * 100),
    },
    usedDefaults: ["variableFeeControl", "maxVolatilityAccumulator", "filterPeriod", "decayPeriod", "reductionFactor"],
  };
}
