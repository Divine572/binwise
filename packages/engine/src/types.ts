import type { DailyFeeTarget } from "./feeTape";
import type { FeeParams } from "./fees";
import type { PathAssumption } from "./path";
import type { Shape } from "./shapes";

/** One OHLCV candle. Prices are pool prices: token Y per token X (per whole token, decimals applied). */
export type Candle = {
  t: number; // candle open time, unix seconds
  o: number;
  h: number;
  l: number;
  c: number;
  volumeUsd: number;
  /** USD price of token Y during this candle. Defaults to 1 (e.g. USDC-quoted pools). */
  quoteUsd?: number;
};

export type PoolConfig = {
  fee: FeeParams;
  decimalsX: number;
  decimalsY: number;
};

export type Rebalance =
  | { kind: "never" }
  | { kind: "outOfRange"; afterMinutes: number }
  | { kind: "interval"; minutes: number };

export type Strategy = {
  shape: Shape;
  rangePct: number; // 0.05 = +/-5% around entry
  rebalance: Rebalance;
  rebalanceCostBps: number; // swap cost + slippage on the notional swapped at each rebalance
  txCostUsd: number; // fixed cost per rebalance
  depositUsd: number;
  /**
   * Replay a fixed, real position instead of a range around entry: the exact bin ids it covered.
   * Used by the calibration report. `rangePct` is ignored when set.
   */
  bins?: { minBin: number; maxBin: number };
  /**
   * Actual token amounts deposited (human units). With `bins`, liquidity is laid out the way Meteora's
   * spot strategy does: Y spread evenly over bins at or below the active bin, X evenly over bins at or
   * above it. `depositUsd` should equal their value at entry.
   */
  deposit?: { x: number; y: number };
};

/**
 * Other LPs' liquidity per bin is not available historically, so it is an explicit assumption:
 *  - "tvl": pool TVL spread evenly over +/- spreadBins bins around the active bin
 *  - "activeShare": you hold `share` (0..1) of the active bin's liquidity at entry
 * Either way it becomes a constant "other liquidity per bin" (in token Y), applied to every bin.
 */
export type LiquidityAssumption =
  | { kind: "tvl"; tvlUsd: number; spreadBins: number }
  | { kind: "activeShare"; share: number };

export type SimOptions = {
  liquidity: LiquidityAssumption;
  pathAssumption?: PathAssumption;
  /** Candle length in seconds. Default: smallest gap between candles, or 60. */
  candleSeconds?: number;
  /** Max points kept in the equity series and price path (downsampled). Default 1500. */
  maxSeriesPoints?: number;
  /** Real daily fee rates to calibrate the fee level to (see feeTape.ts). */
  feeCalibration?: DailyFeeTarget[];
};

export type SeriesPoint = {
  t: number;
  positionUsd: number;
  feesUsd: number; // accumulated fees, valued at this time
  equityUsd: number; // position + fees
  hodlUsd: number;
  quoteOnlyUsd: number;
  price: number;
};

export type PathPoint = { t: number; lowBin: number; highBin: number; closeBin: number };

export type Epoch = {
  start: number;
  end: number;
  minBin: number;
  maxBin: number;
  centerBin: number;
  /** Position liquidity per bin at deployment, in USD. */
  bins: { binId: number; liquidityUsd: number }[];
};

/** Simulated pool-wide totals for one UTC day (all LPs). */
export type PoolDay = { day: number; volumeUsd: number; totalFeesUsd: number; lpFeesUsd: number };

export type PnlBreakdown = {
  netUsd: number;
  feesUsd: number; // fee tokens valued at the end
  feesUsdAtEarn: number; // fee tokens valued when earned
  marketMoveUsd: number; // HODL value - deposit
  ilUsd: number; // position value vs HODL, excluding fees and costs (impermanent loss / price effect)
  rebalanceCostUsd: number;
};

export type SimResult = {
  strategy: Strategy;
  depositUsd: number;
  finalValueUsd: number;
  hodlValueUsd: number;
  quoteOnlyValueUsd: number;
  pnl: PnlBreakdown;
  timeInRangePct: number;
  rebalances: number;
  longestOutOfRangeSec: number;
  maxDrawdownPct: number;
  maxDrawdownUsd: number;
  /** Simulated pool-wide LP fees (all LPs) and volume, for cross-checking against reported pool fees. */
  poolLpFeesUsd: number;
  poolVolumeUsd: number;
  avgFeeRatePct: number;
  poolDaily: PoolDay[];
  startTime: number;
  endTime: number;
  candles: number;
  series: SeriesPoint[];
  path: PathPoint[];
  epochs: Epoch[];
  assumptions: {
    pathAssumption: PathAssumption;
    liquidity: LiquidityAssumption;
    otherLiquidityPerBinUsd: number;
    candleSeconds: number;
    rebalanceCostBps: number;
    txCostUsd: number;
    feeCalibrated: boolean;
  };
  /** Per UTC day: mechanistic fee rate, the reported target (if calibrated) and the scale applied. */
  feeDays: { day: number; modelRate: number; targetRate: number | null; scale: number }[];
  warnings: string[];
};
