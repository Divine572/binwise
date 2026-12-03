import { binIdFromPrice, binPrice, fractionWithinBin, rangeToBins } from "./dlmm";
import { buildFeeTape } from "./feeTape";
import { shapeWeights } from "./shapes";
import type {
  Candle,
  Epoch,
  PathPoint,
  PoolDay,
  PoolConfig,
  SeriesPoint,
  SimOptions,
  SimResult,
  Strategy,
} from "./types";

/** Position liquidity per bin. liq[i] is the liquidity (token Y value at the bin's own price) of bin minBin + i. */
type Position = { minBin: number; maxBin: number; centerBin: number; liq: Float64Array };

type Ctx = { binStep: number; dx: number; dy: number };

const priceOf = (ctx: Ctx, b: number) => binPrice(b, ctx.binStep, ctx.dx, ctx.dy);

/** Token amounts held by a position at a market price. Bins below the active bin hold Y, above hold X. */
export function positionTokens(
  pos: Position,
  ctx: Ctx,
  activeBin: number,
  price: number,
): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (let i = 0; i < pos.liq.length; i++) {
    const L = pos.liq[i]!;
    if (L === 0) continue;
    const b = pos.minBin + i;
    if (b < activeBin) y += L;
    else if (b > activeBin) x += L / priceOf(ctx, b);
    else {
      // Inside the active bin: share of Y grows as price moves up through the bin.
      const f = fractionWithinBin(price, b, ctx.binStep, ctx.dx, ctx.dy);
      y += L * f;
      x += (L * (1 - f)) / priceOf(ctx, b);
    }
  }
  return { x, y };
}

function buildPosition(strategy: Strategy, ctx: Ctx, centerBin: number): Position {
  if (strategy.bins && strategy.deposit) {
    const { minBin, maxBin } = strategy.bins;
    if (maxBin < minBin) throw new Error("bins.maxBin < bins.minBin");
    const liq = new Float64Array(maxBin - minBin + 1);
    const nBid = Math.max(0, Math.min(maxBin, centerBin) - minBin + 1);
    const nAsk = Math.max(0, maxBin - Math.max(minBin, centerBin) + 1);
    for (let b = minBin; b <= maxBin; b++) {
      let L = 0;
      if (b <= centerBin && nBid > 0) L += strategy.deposit.y / nBid;
      if (b >= centerBin && nAsk > 0) L += (strategy.deposit.x * priceOf(ctx, b)) / nAsk;
      liq[b - minBin] = L;
    }
    return { minBin, maxBin, centerBin, liq };
  }
  const { minBin, maxBin } = strategy.bins ?? rangeToBins(centerBin, strategy.rangePct, ctx.binStep);
  const w = shapeWeights(strategy.shape, minBin, maxBin, centerBin);
  const liq = new Float64Array(maxBin - minBin + 1);
  w.forEach((bw, i) => (liq[i] = bw.weight));
  return { minBin, maxBin, centerBin, liq };
}

function scale(pos: Position, k: number): Position {
  const liq = new Float64Array(pos.liq.length);
  for (let i = 0; i < liq.length; i++) liq[i] = pos.liq[i]! * k;
  return { ...pos, liq };
}

function inferCandleSeconds(candles: readonly Candle[]): number {
  let best = Infinity;
  for (let i = 1; i < candles.length; i++) {
    const d = candles[i]!.t - candles[i - 1]!.t;
    if (d > 0 && d < best) best = d;
  }
  return Number.isFinite(best) ? best : 60;
}

export function simulate(candles: readonly Candle[], pool: PoolConfig, strategy: Strategy, opts: SimOptions): SimResult {
  if (candles.length === 0) throw new Error("no candles");
  for (let i = 1; i < candles.length; i++) {
    if (candles[i]!.t <= candles[i - 1]!.t) throw new Error("candles must be sorted by time, ascending, without duplicates");
  }
  const warnings: string[] = [];
  const pathAssumption = opts.pathAssumption ?? "byDirection";
  const candleSec = opts.candleSeconds ?? inferCandleSeconds(candles);
  const maxPts = opts.maxSeriesPoints ?? 1500;
  const fee = pool.fee;
  const ctx: Ctx = { binStep: fee.binStep, dx: pool.decimalsX, dy: pool.decimalsY };
  const toBin = (p: number) => binIdFromPrice(p, ctx.binStep, ctx.dx, ctx.dy, "floor");
  const lpShare = 1 - fee.protocolShareBps / 10_000;

  // ---- entry ----
  const first = candles[0]!;
  const q0 = first.quoteUsd ?? 1;
  let price = first.o;
  let activeBin = toBin(price);
  const depositY = strategy.depositUsd / q0;

  const unit = buildPosition(strategy, ctx, activeBin);
  const unitTok = positionTokens(unit, ctx, activeBin, price);
  const unitValue = unitTok.y + unitTok.x * price;
  let pos = scale(unit, depositY / unitValue);
  const hodl = { x: unitTok.x * (depositY / unitValue), y: unitTok.y * (depositY / unitValue) };
  if (pos.maxBin - pos.minBin + 1 > 1400) warnings.push("Range spans more than 1400 bins; Meteora positions cannot be that wide.");
  else if (pos.maxBin - pos.minBin + 1 > 70)
    warnings.push(`Range spans ${pos.maxBin - pos.minBin + 1} bins; opening it needs more than one 70-bin position or an extended position.`);

  // Other LPs' liquidity per bin, in token Y. Constant over the run (see LiquidityAssumption).
  let otherLiqY: number;
  if (opts.liquidity.kind === "tvl") {
    otherLiqY = opts.liquidity.tvlUsd / q0 / (2 * opts.liquidity.spreadBins + 1);
  } else {
    const s = opts.liquidity.share;
    if (!(s > 0 && s <= 1)) throw new Error("activeShare must be in (0, 1]");
    const mine = pos.liq[activeBin - pos.minBin] ?? 0;
    otherLiqY = (mine * (1 - s)) / s;
  }

  // ---- state ----
  let feesX = 0;
  let feesY = 0;
  let feesUsdAtEarn = 0;
  let costUsd = 0;
  let rebalances = 0;
  let poolLpFeesUsd = 0;
  let poolVolumeUsd = 0;
  let poolFeeWeighted = 0;
  let inRangeSec = 0;
  let totalSec = 0;
  let outSince: number | null = null;
  let longestOut = 0;
  let lastRebalanceT = first.t;
  let peak = strategy.depositUsd;
  let maxDdUsd = 0;
  let maxDdPct = 0;

  const epochs: Epoch[] = [];
  const openEpoch = (t: number, q: number) => {
    epochs.push({
      start: t,
      end: t,
      minBin: pos.minBin,
      maxBin: pos.maxBin,
      centerBin: pos.centerBin,
      bins: Array.from(pos.liq, (L, i) => ({ binId: pos.minBin + i, liquidityUsd: L * q })),
    });
  };
  openEpoch(first.t, q0);

  const poolDaily = new Map<number, PoolDay>();
  const rawSeries: SeriesPoint[] = [];
  const rawPath: PathPoint[] = [];

  const tape = buildFeeTape(candles, pool, pathAssumption, candleSec, opts.feeCalibration);

  for (let ci = 0; ci < candles.length; ci++) {
    const k = candles[ci]!;
    if (!tape.valid[ci]) {
      warnings.push(`Skipped candle at ${k.t} with a non-positive price.`);
      continue;
    }
    const q = k.quoteUsd ?? 1;
    const volPerVisit = tape.volPerVisitY[ci]!;
    poolVolumeUsd += Math.max(0, k.volumeUsd);

    const dayKey = Math.floor(k.t / 86400) * 86400;
    let day = poolDaily.get(dayKey);
    if (!day) poolDaily.set(dayKey, (day = { day: dayKey, volumeUsd: 0, totalFeesUsd: 0, lpFeesUsd: 0 }));
    day.volumeUsd += Math.max(0, k.volumeUsd);

    const s0 = tape.start[ci]!;
    const s1 = tape.start[ci + 1]!;
    for (let j = s0; j < s1; j++) {
      const binId = tape.binIds[j]!;
      const rate = tape.rates[j]!;
      const lpFeeY = volPerVisit * rate * lpShare;
      poolLpFeesUsd += lpFeeY * q;
      poolFeeWeighted += volPerVisit * rate * q;
      day.totalFeesUsd += volPerVisit * rate * q;
      day.lpFeesUsd += lpFeeY * q;

      const idx = binId - pos.minBin;
      const mine = idx >= 0 && idx < pos.liq.length ? pos.liq[idx]! : 0;
      if (mine <= 0 || lpFeeY <= 0) continue;
      const myFeeY = (lpFeeY * mine) / (mine + otherLiqY);
      // Fees are charged on the input token: moving up = buyers pay Y, moving down = sellers pay X.
      const d0 = tape.dirs[j]!;
      const dir = d0 !== 0 ? d0 : s1 - s0 > 1 ? tape.dirs[s0 + 1]! : 0;
      const pb = priceOf(ctx, binId);
      if (dir > 0) feesY += myFeeY;
      else if (dir < 0) feesX += myFeeY / pb;
      else {
        feesY += myFeeY / 2;
        feesX += myFeeY / 2 / pb;
      }
      feesUsdAtEarn += myFeeY * q;
    }

    price = k.c;
    activeBin = toBin(price);
    const closeT = k.t + candleSec;
    const nextT = ci + 1 < candles.length ? candles[ci + 1]!.t : closeT;
    const dur = Math.max(candleSec, nextT - k.t);
    totalSec += dur;
    const inRange = activeBin >= pos.minBin && activeBin <= pos.maxBin;
    if (inRange) {
      inRangeSec += dur;
      outSince = null;
    } else {
      if (outSince === null) outSince = k.t;
      longestOut = Math.max(longestOut, closeT - outSince);
    }

    // ---- rebalance ----
    const rb = strategy.rebalance;
    const due =
      (rb.kind === "outOfRange" && outSince !== null && closeT - outSince >= rb.afterMinutes * 60) ||
      (rb.kind === "interval" && closeT - lastRebalanceT >= rb.minutes * 60);
    if (due && ci + 1 < candles.length) {
      const cur = positionTokens(pos, ctx, activeBin, price);
      const valueY = cur.y + cur.x * price;
      const u = buildPosition(strategy, ctx, activeBin);
      const ut = positionTokens(u, ctx, activeBin, price);
      const uv = ut.y + ut.x * price;
      const txY = strategy.txCostUsd / q;
      const bps = strategy.rebalanceCostBps / 10_000;
      // Solve value(target) = valueY - txCost - bps * |X swapped| * price, by fixed-point iteration.
      let kScale = Math.max(0, valueY - txY) / uv;
      let costY = 0;
      for (let it = 0; it < 8; it++) {
        costY = txY + bps * Math.abs(kScale * ut.x - cur.x) * price;
        kScale = Math.max(0, valueY - costY) / uv;
      }
      costUsd += costY * q;
      pos = scale(u, kScale);
      rebalances++;
      lastRebalanceT = closeT;
      outSince = null;
      const last = epochs[epochs.length - 1]!;
      last.end = closeT;
      openEpoch(closeT, q);
    }

    // ---- valuation ----
    const tok = positionTokens(pos, ctx, activeBin, price);
    const positionUsd = (tok.y + tok.x * price) * q;
    const feesUsd = (feesY + feesX * price) * q;
    const equity = positionUsd + feesUsd;
    const hodlUsd = (hodl.y + hodl.x * price) * q;
    const quoteOnlyUsd = depositY * q;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDdUsd) maxDdUsd = dd;
    if (peak > 0 && dd / peak > maxDdPct) maxDdPct = dd / peak;
    rawSeries.push({ t: closeT, positionUsd, feesUsd, equityUsd: equity, hodlUsd, quoteOnlyUsd, price });
    rawPath.push({ t: k.t, lowBin: tape.lowBin[ci]!, highBin: tape.highBin[ci]!, closeBin: activeBin });
  }

  const lastCandle = candles[candles.length - 1]!;
  const qEnd = lastCandle.quoteUsd ?? 1;
  const endT = lastCandle.t + candleSec;
  epochs[epochs.length - 1]!.end = endT;

  const endTok = positionTokens(pos, ctx, activeBin, price);
  const positionEndUsd = (endTok.y + endTok.x * price) * qEnd;
  const feesUsd = (feesY + feesX * price) * qEnd;
  const finalValueUsd = positionEndUsd + feesUsd;
  const hodlValueUsd = (hodl.y + hodl.x * price) * qEnd;
  const quoteOnlyValueUsd = depositY * qEnd;
  const netUsd = finalValueUsd - strategy.depositUsd;
  const marketMoveUsd = hodlValueUsd - strategy.depositUsd;
  // Residual, so net = marketMove + il + fees - costs holds exactly.
  const ilUsd = netUsd - marketMoveUsd - feesUsd + costUsd;

  return {
    strategy,
    depositUsd: strategy.depositUsd,
    finalValueUsd,
    hodlValueUsd,
    quoteOnlyValueUsd,
    pnl: { netUsd, feesUsd, feesUsdAtEarn, marketMoveUsd, ilUsd, rebalanceCostUsd: costUsd },
    timeInRangePct: totalSec > 0 ? (inRangeSec / totalSec) * 100 : 0,
    rebalances,
    longestOutOfRangeSec: longestOut,
    maxDrawdownPct: maxDdPct * 100,
    maxDrawdownUsd: maxDdUsd,
    poolLpFeesUsd,
    poolVolumeUsd,
    avgFeeRatePct: poolVolumeUsd > 0 ? (poolFeeWeighted / poolVolumeUsd) * 100 : 0,
    poolDaily: [...poolDaily.values()].sort((a, b) => a.day - b.day),
    startTime: first.t,
    endTime: endT,
    candles: candles.length,
    series: downsampleSeries(rawSeries, maxPts),
    path: downsamplePath(rawPath, maxPts),
    epochs,
    assumptions: {
      pathAssumption,
      liquidity: opts.liquidity,
      otherLiquidityPerBinUsd: otherLiqY * q0,
      candleSeconds: candleSec,
      rebalanceCostBps: strategy.rebalanceCostBps,
      txCostUsd: strategy.txCostUsd,
      feeCalibrated: Boolean(opts.feeCalibration?.length),
    },
    feeDays: tape.days,
    warnings,
  };
}

function downsampleSeries(s: SeriesPoint[], max: number): SeriesPoint[] {
  if (s.length <= max) return s;
  const step = s.length / max;
  const out: SeriesPoint[] = [];
  for (let i = 0; i < max; i++) out.push(s[Math.floor(i * step)]!);
  out[out.length - 1] = s[s.length - 1]!;
  return out;
}

function downsamplePath(p: PathPoint[], max: number): PathPoint[] {
  if (p.length <= max) return p;
  const size = Math.ceil(p.length / max);
  const out: PathPoint[] = [];
  for (let i = 0; i < p.length; i += size) {
    const chunk = p.slice(i, i + size);
    out.push({
      t: chunk[0]!.t,
      lowBin: Math.min(...chunk.map((c) => c.lowBin)),
      highBin: Math.max(...chunk.map((c) => c.highBin)),
      closeBin: chunk[chunk.length - 1]!.closeBin,
    });
  }
  return out;
}
