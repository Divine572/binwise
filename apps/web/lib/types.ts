import type { DailyFeeTarget, PoolConfig } from "@binwise/engine";

export type PoolCard = {
  address: string;
  name: string;
  symbolX: string;
  symbolY: string;
  mintX: string;
  mintY: string;
  logoX?: string | null;
  logoY?: string | null;
  binStep: number;
  baseFeePct: number;
  tvlUsd: number;
  volume24hUsd: number;
  fees24hUsd: number;
  priceNow: number;
  demo?: boolean;
};

/** Candle rows: [t, o, h, l, c, volumeUsd, quoteUsd]. Compact for transfer. */
export type CandleRow = [number, number, number, number, number, number, number];

export type BacktestPayload = {
  mode: "live" | "demo";
  pool: PoolConfig;
  feeTargets: DailyFeeTarget[];
  candles: CandleRow[];
  card: PoolCard;
  meta: {
    from: number;
    to: number;
    coverage: { from: number | null; to: number | null; candles: number; zeroVolumeCandles: number };
    volumeSource: string;
    volumeScaleMedian: number;
    protocolShare: { configured: number; observed: number | null; used: number };
    feeParamDefaults: string[];
    warnings: string[];
    snapshotAt?: string;
    apiCalls: { coingecko: number; coingeckoCached: number; meteora: number; meteoraCached: number };
  };
};

/** Pools of one token pair, summed. `pools` holds the members we already know (all of them once expanded). */
export type PairGroup = {
  key: string;
  name: string;
  symbolX: string;
  symbolY: string;
  mintX: string;
  mintY: string;
  logoX?: string | null;
  logoY?: string | null;
  tvlUsd: number;
  volume24hUsd: number;
  fees24hUsd: number;
  pools: PoolCard[];
  demo?: boolean;
};

export type ApiError = { error: string };
