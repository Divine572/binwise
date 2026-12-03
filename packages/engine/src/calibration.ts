/**
 * Error statistics for the calibration report: simulated vs actual fees for real, closed positions.
 * Signed error is (sim - actual) / actual, so +50% means the model credited 1.5x the real fees.
 */
export type CalibrationPair = { simUsd: number; actualUsd: number };

export type ErrorStats = {
  n: number;
  /** Median of |sim - actual| / actual. The headline accuracy figure. */
  medianAbsPctErr: number;
  /** Median signed error: positive means the model overstates fees. */
  biasPct: number;
  /** Interquartile range of the signed error. */
  p25Pct: number;
  p75Pct: number;
  /** Share of positions within +/-25% and +/-50% of the actual fees. */
  within25: number;
  within50: number;
  /** Sum of simulated fees / sum of actual fees: the error on the wallet's total. */
  totalRatio: number;
  totalSimUsd: number;
  totalActualUsd: number;
};

export function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

export function signedPctErr(p: CalibrationPair): number {
  return ((p.simUsd - p.actualUsd) / p.actualUsd) * 100;
}

/** Pairs with actual fees at or below `minActualUsd` are left out: a % error on a few cents is noise. */
export function errorStats(pairs: readonly CalibrationPair[], minActualUsd = 0.01): ErrorStats {
  const use = pairs.filter((p) => p.actualUsd > minActualUsd && Number.isFinite(p.simUsd));
  const signed = use.map(signedPctErr).sort((a, b) => a - b);
  const abs = signed.map(Math.abs).sort((a, b) => a - b);
  const totalSimUsd = use.reduce((a, p) => a + p.simUsd, 0);
  const totalActualUsd = use.reduce((a, p) => a + p.actualUsd, 0);
  const share = (lim: number) => (abs.length ? abs.filter((e) => e <= lim).length / abs.length : NaN);
  return {
    n: use.length,
    medianAbsPctErr: quantile(abs, 0.5),
    biasPct: quantile(signed, 0.5),
    p25Pct: quantile(signed, 0.25),
    p75Pct: quantile(signed, 0.75),
    within25: share(25),
    within50: share(50),
    totalRatio: totalActualUsd > 0 ? totalSimUsd / totalActualUsd : NaN,
    totalSimUsd,
    totalActualUsd,
  };
}
