/**
 * Calibration report: replay a wallet's real, closed Meteora DLMM liquidity and compare the fees the
 * model credits with the fees the wallet actually claimed.
 *
 * Unit of comparison: an "episode", one deposit (add) through the withdrawal that empties it, with the
 * fees claimed for it. Active wallets reuse one position account for many episodes, so a position's
 * lifetime totals would mix them; episodes do not. The bin range is the position's own (fixed on-chain).
 *
 * What we cannot know and therefore assume (and show in the report):
 *  - the liquidity shape inside the range: spot (Meteora's default)
 *  - other LPs' liquidity per bin: the pool's TVL today spread over +/- spreadBins bins
 */
import { errorStats, quantile, simulate, type Candle, type ErrorStats, type PoolConfig, type DailyFeeTarget } from "@binwise/engine";
import type { CoingeckoClient } from "./coingecko";
import type { MeteoraClient, MeteoraPositionEvent, MeteoraPositionPnl } from "./meteora";
import { loadBacktestInput } from "./backtest-input";

export type Episode = {
  position: string;
  pool: string;
  start: number; // s
  end: number; // s
  depositX: number;
  depositY: number;
  depositUsd: number;
  feesUsd: number;
  lowerBinId: number;
  upperBinId: number;
};

export type SkipReason = "too-short" | "too-old" | "partial-withdrawal" | "top-up" | "still-open" | "no-deposit";

const toSec = (t: number) => (t > 1e12 ? Math.floor(t / 1000) : Math.floor(t));

/**
 * Split a position's event history into closed episodes. Pure.
 * An episode ends at a remove that is followed by an add (or by nothing). Two removes in a row mean a
 * partial withdrawal, and a second add before the remove means a top-up; both are skipped because a
 * single deposit replay would misstate them.
 */
export function extractEpisodes(
  pos: Pick<MeteoraPositionPnl, "positionAddress" | "lowerBinId" | "upperBinId">,
  pool: string,
  events: readonly MeteoraPositionEvent[],
  opts: { since: number; minSeconds: number },
): { episodes: Episode[]; skipped: SkipReason[] } {
  const ev = [...events].map((e) => ({ ...e, t: toSec(e.blockTime) })).sort((a, b) => a.t - b.t);
  const episodes: Episode[] = [];
  const skipped: SkipReason[] = [];
  let i = 0;
  while (i < ev.length) {
    if (ev[i]!.eventType !== "add") {
      i++;
      continue;
    }
    const add = ev[i]!;
    let j = i + 1;
    let adds = 1;
    let removes = 0;
    let endT: number | null = null;
    let fees = 0;
    // Walk to the next add after at least one remove (the start of the next episode).
    for (; j < ev.length; j++) {
      const e = ev[j]!;
      if (e.eventType === "add") {
        if (removes > 0) break;
        adds++;
      } else if (e.eventType === "remove") {
        removes++;
        endT = e.t;
      } else if (e.eventType === "claim_fee") {
        fees += Number(e.totalUsd) || 0;
      }
    }
    i = j;
    if (endT === null) skipped.push("still-open");
    else if (adds > 1) skipped.push("top-up");
    else if (removes > 1) skipped.push("partial-withdrawal");
    else if (endT < opts.since) skipped.push("too-old");
    else if (endT - add.t < opts.minSeconds) skipped.push("too-short");
    else if (!(Number(add.totalUsd) > 0)) skipped.push("no-deposit");
    else
      episodes.push({
        position: pos.positionAddress,
        pool,
        start: add.t,
        end: endT,
        depositX: Number(add.amountX) || 0,
        depositY: Number(add.amountY) || 0,
        depositUsd: Number(add.totalUsd),
        feesUsd: fees,
        lowerBinId: pos.lowerBinId,
        upperBinId: pos.upperBinId,
      });
  }
  return { episodes, skipped };
}

export type CalibrationRow = Episode & {
  name: string;
  binStep: number;
  simFeesUsd: number; // calibrated to Meteora's daily pool fees
  simFeesModelUsd: number; // fee model alone
  timeInRangePct: number;
};

export type CalibrationPoolResult = {
  pool: string;
  name: string;
  binStep: number;
  rows: CalibrationRow[];
  error?: string;
};

export type CalibrationReport = {
  wallet: string;
  generatedAt: string;
  daysBack: number;
  assumptions: { shape: "spot"; spreadBins: number; minSeconds: number; maxEpisodes: number };
  pools: CalibrationPoolResult[];
  skipped: Record<string, number>;
  stats: {
    calibrated: ErrorStats;
    model: ErrorStats;
    /**
     * Other LPs' liquidity assumption that would remove the median bias: fees scale with 1/otherLiq
     * while your share is small, so spread x median(actual / simulated). Null with too few points.
     */
    impliedSpreadBins: number | null;
  };
};

export function impliedSpread(rows: readonly { simFeesUsd: number; feesUsd: number }[], spreadBins: number): number | null {
  const ratios = rows.filter((r) => r.simFeesUsd > 0 && r.feesUsd > 0.01).map((r) => r.feesUsd / r.simFeesUsd).sort((a, b) => a - b);
  return ratios.length >= 5 ? Math.round(spreadBins * quantile(ratios, 0.5)) : null;
}

export type CalibrationEvent =
  | { type: "stage"; message: string }
  | { type: "episodes"; total: number; pools: number; skipped: Record<string, number> }
  | { type: "pool"; result: CalibrationPoolResult }
  | { type: "done"; report: CalibrationReport };

export type CalibrationOptions = {
  daysBack?: number;
  minSeconds?: number;
  maxEpisodes?: number;
  maxPools?: number;
  spreadBins?: number;
  now?: number;
};

/** Find the wallet's closed episodes in the last `daysBack` days, newest first, capped. */
export async function loadWalletEpisodes(
  met: MeteoraClient,
  wallet: string,
  o: Required<Pick<CalibrationOptions, "daysBack" | "minSeconds" | "maxEpisodes" | "maxPools">> & { now: number },
): Promise<{ episodes: Episode[]; skipped: Record<string, number> }> {
  const since = o.now - o.daysBack * 86400;
  const skipped: Record<string, number> = {};
  const pools: { poolAddress: string; lastClosedAt: number | null }[] = [];
  for (let page = 1; page <= 4; page++) {
    const r = await met.portfolioClosed(wallet, page, o.daysBack);
    pools.push(...r.pools);
    if (!r.hasNext) break;
  }
  pools.sort((a, b) => (b.lastClosedAt ?? 0) - (a.lastClosedAt ?? 0));
  const episodes: Episode[] = [];
  for (const p of pools.slice(0, o.maxPools)) {
    const positions: MeteoraPositionPnl[] = [];
    for (let page = 1; page <= 3; page++) {
      const r = await met.positionsPnl(p.poolAddress, wallet, "closed", page);
      positions.push(...r.positions);
      if (!r.hasNext) break;
    }
    const recent = positions.filter((x) => (x.closedAt ?? 0) >= since).sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0));
    const evs = await Promise.all(recent.slice(0, 40).map((x) => met.positionEvents(x.positionAddress).catch(() => [] as MeteoraPositionEvent[])));
    recent.slice(0, 40).forEach((x, k) => {
      const r = extractEpisodes(x, p.poolAddress, evs[k]!, { since, minSeconds: o.minSeconds });
      episodes.push(...r.episodes);
      for (const s of r.skipped) skipped[s] = (skipped[s] ?? 0) + 1;
    });
  }
  episodes.sort((a, b) => b.end - a.end);
  if (episodes.length > o.maxEpisodes) skipped["over-cap"] = episodes.length - o.maxEpisodes;
  return { episodes: episodes.slice(0, o.maxEpisodes), skipped };
}

function sliceCandles(candles: readonly Candle[], from: number, to: number): Candle[] {
  const f = Math.floor(from / 60) * 60;
  return candles.filter((c) => c.t >= f && c.t < to);
}

/** Replay one episode with both fee settings. Exported for tests and the CLI. */
export function replayEpisode(
  ep: Episode,
  candles: readonly Candle[],
  pool: PoolConfig,
  feeTargets: DailyFeeTarget[],
  tvlUsd: number,
  spreadBins: number,
): { cal: number; model: number; timeInRangePct: number } | null {
  const cs = sliceCandles(candles, ep.start, ep.end);
  if (cs.length < 2) return null;
  const q0 = cs[0]!.quoteUsd ?? 1;
  const depositUsd = (ep.depositY + ep.depositX * cs[0]!.o) * q0;
  if (!(depositUsd > 0)) return null;
  const strategy = {
    shape: "spot" as const,
    rangePct: 0,
    rebalance: { kind: "never" as const },
    rebalanceCostBps: 0,
    txCostUsd: 0,
    depositUsd,
    bins: { minBin: ep.lowerBinId, maxBin: ep.upperBinId },
    deposit: { x: ep.depositX, y: ep.depositY },
  };
  const liquidity = { kind: "tvl" as const, tvlUsd, spreadBins };
  const cal = simulate(cs, pool, strategy, { liquidity, feeCalibration: feeTargets, maxSeriesPoints: 2 });
  const model = simulate(cs, pool, strategy, { liquidity, maxSeriesPoints: 2 });
  return { cal: cal.pnl.feesUsdAtEarn, model: model.pnl.feesUsdAtEarn, timeInRangePct: cal.timeInRangePct };
}

export async function runCalibration(
  cg: CoingeckoClient,
  met: MeteoraClient,
  wallet: string,
  opts: CalibrationOptions = {},
  emit: (e: CalibrationEvent) => void = () => {},
): Promise<CalibrationReport> {
  const o = {
    daysBack: opts.daysBack ?? 14,
    minSeconds: opts.minSeconds ?? 10 * 60,
    maxEpisodes: opts.maxEpisodes ?? 60,
    maxPools: opts.maxPools ?? 6,
    spreadBins: opts.spreadBins ?? 50,
    now: opts.now ?? Math.floor(Date.now() / 1000),
  };
  emit({ type: "stage", message: "Reading the wallet's closed positions from Meteora" });
  const { episodes, skipped } = await loadWalletEpisodes(met, wallet, o);
  const byPool = new Map<string, Episode[]>();
  for (const e of episodes) byPool.set(e.pool, [...(byPool.get(e.pool) ?? []), e]);
  emit({ type: "episodes", total: episodes.length, pools: byPool.size, skipped });

  const pools: CalibrationPoolResult[] = [];
  const work = [...byPool.entries()];
  // Two pools at a time: each needs its own minute history from Coingecko.
  for (let k = 0; k < work.length; k += 2) {
    const batch = work.slice(k, k + 2);
    const results = await Promise.all(
      batch.map(async ([pool, eps]): Promise<CalibrationPoolResult> => {
        const from = Math.floor(Math.min(...eps.map((e) => e.start)) / 3600) * 3600;
        const to = Math.min(o.now, Math.ceil(Math.max(...eps.map((e) => e.end)) / 3600) * 3600);
        try {
          emit({ type: "stage", message: `Loading minute history for ${pool.slice(0, 4)}…${pool.slice(-4)}` });
          const input = await loadBacktestInput(cg, met, pool, from, to);
          const rows: CalibrationRow[] = [];
          for (const ep of eps) {
            const r = replayEpisode(ep, input.candles, input.pool, input.feeTargets, input.meta.tvlUsd, o.spreadBins);
            if (!r) continue;
            rows.push({ ...ep, name: input.meta.name, binStep: input.meta.binStep, simFeesUsd: r.cal, simFeesModelUsd: r.model, timeInRangePct: r.timeInRangePct });
          }
          return { pool, name: input.meta.name, binStep: input.meta.binStep, rows };
        } catch (e) {
          return { pool, name: pool, binStep: 0, rows: [], error: e instanceof Error ? e.message : String(e) };
        }
      }),
    );
    for (const r of results) {
      pools.push(r);
      emit({ type: "pool", result: r });
    }
  }
  const rows = pools.flatMap((p) => p.rows);
  const report: CalibrationReport = {
    wallet,
    generatedAt: new Date(o.now * 1000).toISOString(),
    daysBack: o.daysBack,
    assumptions: { shape: "spot", spreadBins: o.spreadBins, minSeconds: o.minSeconds, maxEpisodes: o.maxEpisodes },
    pools,
    skipped,
    stats: {
      calibrated: errorStats(rows.map((r) => ({ simUsd: r.simFeesUsd, actualUsd: r.feesUsd }))),
      model: errorStats(rows.map((r) => ({ simUsd: r.simFeesModelUsd, actualUsd: r.feesUsd }))),
      impliedSpreadBins: impliedSpread(rows, o.spreadBins),
    },
  };
  emit({ type: "done", report });
  return report;
}
