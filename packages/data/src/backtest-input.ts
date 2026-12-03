import { feeParamsFromApi, type Candle, type DailyFeeTarget, type PoolConfig } from "@binwise/engine";
import type { CgPool, CoingeckoClient, OhlcvRow } from "./coingecko";
import type { MeteoraClient, MeteoraPool } from "./meteora";

export type Orientation = { token: string; flipped: boolean };

/**
 * Coingecko names a pool's tokens base/quote; Meteora names them X/Y, and engine prices are Y per X.
 * Ask Coingecko for the price of X: "base" when its base is X, otherwise X's mint address.
 */
export function orientation(cg: Pick<CgPool, "baseMint" | "quoteMint">, m: Pick<MeteoraPool, "token_x" | "token_y">): Orientation {
  const x = m.token_x.address;
  const y = m.token_y.address;
  if (cg.baseMint === x && cg.quoteMint === y) return { token: "base", flipped: false };
  if (cg.baseMint === y && cg.quoteMint === x) return { token: x, flipped: true };
  throw new Error(`Token mismatch between Coingecko (${cg.baseMint}/${cg.quoteMint}) and Meteora (${x}/${y})`);
}

/** Relative gap between two prices, symmetric. */
export const priceGap = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b));

/**
 * Turns Coingecko minute candles (currency=token: price of X in Y, volume in Y) and hourly USD candles
 * (price of X in USD) into engine candles. quoteUsd for each hour = X in USD / X in Y.
 */
export function buildCandles(minuteToken: OhlcvRow[], hourUsd: OhlcvRow[]): Candle[] {
  const lastTokenCloseInHour = new Map<number, number>();
  for (const r of minuteToken) if (r[4] > 0) lastTokenCloseInHour.set(Math.floor(r[0] / 3600) * 3600, r[4]);
  const quoteUsdByHour = new Map<number, number>();
  for (const r of hourUsd) {
    const tok = lastTokenCloseInHour.get(r[0]);
    if (tok && r[4] > 0) quoteUsdByHour.set(r[0], r[4] / tok);
  }
  const known = [...quoteUsdByHour.entries()].sort((a, b) => a[0] - b[0]);
  let q = known[0]?.[1] ?? 1;
  const out: Candle[] = [];
  for (const r of minuteToken) {
    const [t, o, h, l, c, v] = r;
    if (!(o > 0 && h > 0 && l > 0 && c > 0)) continue;
    q = quoteUsdByHour.get(Math.floor(t / 3600) * 3600) ?? q;
    out.push({ t, o, h, l, c, volumeUsd: v * q, quoteUsd: q });
  }
  return out;
}

export type DayVolume = { day: number; coingeckoUsd: number; meteoraUsd: number; scale: number; full: boolean };

/**
 * Rescales candle volume so each UTC day matches Meteora's reported daily volume for the pool, keeping
 * Coingecko's minute-by-minute shape. Partial days (range edges) use the median scale of full days.
 * Returns new candles; inputs are not mutated.
 */
export function scaleVolumeToDaily(
  candles: Candle[],
  daily: { timestamp: number; volume: number }[],
  from: number,
  to: number,
): { candles: Candle[]; days: DayVolume[]; medianScale: number } {
  const DAY = 86400;
  const cgByDay = new Map<number, number>();
  for (const c of candles) {
    const d = Math.floor(c.t / DAY) * DAY;
    cgByDay.set(d, (cgByDay.get(d) ?? 0) + c.volumeUsd);
  }
  const days: DayVolume[] = [];
  for (const m of daily) {
    const cg = cgByDay.get(m.timestamp) ?? 0;
    const full = m.timestamp >= from && m.timestamp + DAY <= to;
    days.push({ day: m.timestamp, coingeckoUsd: cg, meteoraUsd: m.volume, scale: cg > 0 ? m.volume / cg : NaN, full });
  }
  const fullScales = days.filter((d) => d.full && Number.isFinite(d.scale)).map((d) => d.scale).sort((a, b) => a - b);
  const medianScale = fullScales.length ? fullScales[Math.floor(fullScales.length / 2)]! : 1;
  const scaleOf = new Map(days.map((d) => [d.day, d.full && Number.isFinite(d.scale) ? d.scale : medianScale]));
  return {
    candles: candles.map((c) => {
      const s = scaleOf.get(Math.floor(c.t / DAY) * DAY) ?? medianScale;
      return { ...c, volumeUsd: c.volumeUsd * s };
    }),
    days,
    medianScale,
  };
}

export type VolumeSource = "meteora-scaled" | "coingecko";

export type BacktestInput = {
  candles: Candle[];
  pool: PoolConfig;
  /** Real daily fee rates from Meteora; pass as SimOptions.feeCalibration. */
  feeTargets: DailyFeeTarget[];
  meta: {
    address: string;
    name: string;
    symbolX: string;
    symbolY: string;
    tvlUsd: number;
    binStep: number;
    baseFeePct: number;
    feeParamDefaults: string[];
    orientation: Orientation;
    requested: { from: number; to: number };
    coverage: { from: number | null; to: number | null; candles: number; zeroVolumeCandles: number };
    meteoraPriceNow: number;
    volumeSource: VolumeSource;
    volumeDays: DayVolume[];
    volumeScaleMedian: number;
    protocolShare: { configured: number; observed: number | null; used: number };
    warnings: string[];
  };
};

export async function loadBacktestInput(
  cg: CoingeckoClient,
  met: MeteoraClient,
  address: string,
  from: number,
  to: number,
  onProgress?: (msg: string) => void,
  volumeSource: VolumeSource = "meteora-scaled",
): Promise<BacktestInput> {
  const warnings: string[] = [];
  const [mPool, cgPool] = await Promise.all([met.getPool(address), cg.getPool(address)]);
  const ori = orientation(cgPool, mPool);
  const { params, usedDefaults } = feeParamsFromApi(mPool.pool_config);
  const DAY = 86400;
  const daily = (await met.volumeHistory(address, Math.floor(from / DAY) * DAY, to - 1, "24h")).filter(
    (d) => d.timestamp + DAY > from && d.timestamp < to,
  );

  // Meteora's daily `fees` are LP fees; `protocol_fees` are reported separately. So the real total fee is
  // their sum, and the protocol share is protocol / (LP + protocol).
  const configured = params.protocolShareBps / 1e4;
  const lpSum = daily.reduce((a, d) => a + d.fees, 0);
  const protoSum = daily.reduce((a, d) => a + d.protocol_fees, 0);
  const observed = lpSum + protoSum > 0 ? protoSum / (lpSum + protoSum) : null;
  if (observed !== null) {
    params.protocolShareBps = Math.round(observed * 1e4);
    if (Math.abs(observed - configured) > 0.01) {
      warnings.push(`Protocol share from Meteora's reported fees: ${(observed * 100).toFixed(1)}% (pool config says ${(configured * 100).toFixed(1)}%).`);
    }
  }
  const feeTargets: DailyFeeTarget[] = daily
    .filter((d) => d.volume > 0)
    .map((d) => ({ day: d.timestamp, totalFeeRate: (d.fees + d.protocol_fees) / d.volume }));

  onProgress?.("Fetching minute candles and hourly USD prices");
  // Coingecko OHLCV pages take several seconds each, so both series are fetched at the same time.
  const [minute, hour] = await Promise.all([
    cg.candles(address, "minute", from, to, "token", ori.token, (d, t) => onProgress?.(`Minute candles: page ${d}/${t}`)),
    cg.candles(address, "hour", Math.floor(from / 3600) * 3600, to, "usd", ori.token),
  ]);
  const raw = buildCandles(minute, hour);
  if (raw.length === 0) throw new Error("No candles in the requested range (pool may not have been tracked yet).");
  const scaled = scaleVolumeToDaily(raw, daily, from, to);
  const candles = volumeSource === "meteora-scaled" && daily.length > 0 ? scaled.candles : raw;
  if (volumeSource === "meteora-scaled") {
    if (daily.length === 0) warnings.push("Meteora daily volume unavailable; using Coingecko volume unscaled.");
    else
      warnings.push(
        `Volume rescaled to Meteora's daily totals (median factor ${scaled.medianScale.toFixed(3)} vs Coingecko).`,
      );
  }

  // Orientation / decimals assertion: a flipped or mis-scaled series would be far from Meteora's price.
  const nowS = Math.floor(Date.now() / 1000);
  const last = candles[candles.length - 1]!;
  if (nowS - last.t < 6 * 3600) {
    const gap = priceGap(last.c, mPool.current_price);
    // A flipped series is off by price^2 and a decimals slip by powers of ten, so 25% still catches
    // both while tolerating the lag between Coingecko's last candle and Meteora's live bin on volatile pairs.
    if (gap > 0.25) {
      throw new Error(
        `Price orientation check failed: Coingecko ${last.c} vs Meteora ${mPool.current_price} (${(gap * 100).toFixed(1)}% apart)`,
      );
    }
    if (gap > 0.05) {
      warnings.push(`Latest Coingecko close is ${(gap * 100).toFixed(1)}% from Meteora's live price; usual on a fast-moving pair.`);
    }
  } else {
    warnings.push("Range ends more than 6h ago, so the live price orientation check was skipped; base/quote mints were matched instead.");
  }
  if (candles[0]!.t - from > 3600) warnings.push(`History starts at ${new Date(candles[0]!.t * 1000).toISOString()}, later than requested.`);
  if (usedDefaults.length) warnings.push(`Variable-fee parameters: ${usedDefaults.join(", ")} (from sampled on-chain pools; not exposed by Meteora's API).`);

  return {
    candles,
    feeTargets,
    pool: { fee: params, decimalsX: mPool.token_x.decimals, decimalsY: mPool.token_y.decimals },
    meta: {
      address,
      name: mPool.name,
      symbolX: mPool.token_x.symbol,
      symbolY: mPool.token_y.symbol,
      tvlUsd: mPool.tvl,
      binStep: mPool.pool_config.bin_step,
      baseFeePct: mPool.pool_config.base_fee_pct,
      feeParamDefaults: usedDefaults,
      orientation: ori,
      requested: { from, to },
      coverage: {
        from: candles[0]?.t ?? null,
        to: last.t,
        candles: candles.length,
        zeroVolumeCandles: candles.filter((c) => c.volumeUsd === 0).length,
      },
      meteoraPriceNow: mPool.current_price,
      volumeSource: volumeSource === "meteora-scaled" && daily.length > 0 ? "meteora-scaled" : "coingecko",
      volumeDays: scaled.days,
      volumeScaleMedian: scaled.medianScale,
      protocolShare: { configured, observed, used: params.protocolShareBps / 1e4 },
      warnings,
    },
  };
}
