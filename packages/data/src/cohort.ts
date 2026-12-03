/**
 * Survivorship-free cohort test: run one strategy across "pools like this" chosen by when they were
 * created, not by whether they are still alive. Coingecko's onchain megafilter lists Meteora pools by
 * creation date including ones that have since died; Meteora's API confirms each is a DLMM pool and
 * gives its state today, which decides "survivor" only after the cohort is fixed.
 *
 * Each pool is replayed over its launch week (from an hour after creation, 7 days). Today's TVL says
 * nothing about liquidity back then (a dead pool has ~0), so the cohort always uses the
 * "your share of the active bin" liquidity assumption, the same for every pool.
 */
import { quantile, simulate, type Strategy } from "@binwise/engine";
import type { CoingeckoClient } from "./coingecko";
import { HttpError } from "./http";
import type { MeteoraClient } from "./meteora";
import { loadBacktestInput } from "./backtest-input";

export type CohortPool = {
  address: string;
  name: string;
  createdAt: number; // s
  binStep: number;
  tvlNowUsd: number;
  volume24hNowUsd: number;
  alive: boolean;
};

export type CohortRow = CohortPool & {
  from: number;
  to: number;
  netPct: number;
  feesPct: number;
  ilPct: number;
  hodlPct: number;
  timeInRangePct: number;
  maxDrawdownPct: number;
  rebalances: number;
  error?: string;
};

export type CohortSummary = {
  n: number;
  survivors: number;
  died: number;
  failed: number;
  medianNetPctAll: number;
  medianNetPctSurvivors: number;
  medianNetPctDied: number;
  shareProfitableAll: number;
  shareProfitableSurvivors: number;
};

export type CohortEvent =
  | { type: "stage"; message: string }
  | { type: "cohort"; pools: CohortPool[]; candidates: number; notDlmm: number }
  | { type: "row"; row: CohortRow }
  | { type: "done"; summary: CohortSummary };

export const SURVIVOR_RULE = { minTvlUsd: 10_000, minVolume24hUsd: 1_000 };

export async function findCohort(
  cg: CoingeckoClient,
  met: MeteoraClient,
  o: { quoteMint: string; minAgeDays: number; maxAgeDays: number; limit: number; now: number },
): Promise<{ pools: CohortPool[]; candidates: number; notDlmm: number }> {
  const raw: { address: string; createdAt: number }[] = [];
  for (let page = 1; page <= 10; page++) {
    const list = await cg.megafilterMeteora(page, {
      quote_token_addresses: o.quoteMint,
      pool_created_hour_min: o.minAgeDays * 24,
      pool_created_hour_max: o.maxAgeDays * 24,
    });
    for (const p of list) if (p.createdAt) raw.push({ address: p.address, createdAt: Math.floor(Date.parse(p.createdAt) / 1000) });
    if (list.length < 20) break;
  }
  const lo = o.now - o.maxAgeDays * 86400;
  const hi = o.now - o.minAgeDays * 86400;
  const inWindow = [...new Map(raw.filter((r) => r.createdAt >= lo && r.createdAt <= hi).map((r) => [r.address, r])).values()].sort((a, b) => a.createdAt - b.createdAt);
  // Spread the sample evenly over the creation window (not the newest N), oversampling for non-DLMM pools.
  const want = Math.min(inWindow.length, Math.ceil(o.limit * 1.6));
  const picked = Array.from({ length: want }, (_, i) => inWindow[Math.floor((i * inWindow.length) / want)]!);
  const pools: CohortPool[] = [];
  let notDlmm = 0;
  for (const c of picked) {
    if (pools.length >= o.limit) break;
    try {
      const m = await met.getPool(c.address);
      const tvl = m.tvl ?? 0;
      const vol = m.volume?.["24h"] ?? 0;
      pools.push({
        address: c.address,
        name: m.name,
        createdAt: c.createdAt,
        binStep: m.pool_config.bin_step,
        tvlNowUsd: tvl,
        volume24hNowUsd: vol,
        alive: tvl >= SURVIVOR_RULE.minTvlUsd && vol >= SURVIVOR_RULE.minVolume24hUsd,
      });
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) notDlmm++;
      else throw e;
    }
  }
  return { pools, candidates: inWindow.length, notDlmm };
}

export function summarizeCohort(rows: readonly CohortRow[]): CohortSummary {
  const ok = rows.filter((r) => !r.error);
  const med = (xs: number[]) => (xs.length ? quantile([...xs].sort((a, b) => a - b), 0.5) : NaN);
  const surv = ok.filter((r) => r.alive);
  const died = ok.filter((r) => !r.alive);
  const prof = (xs: CohortRow[]) => (xs.length ? xs.filter((r) => r.netPct > 0).length / xs.length : NaN);
  return {
    n: ok.length,
    survivors: surv.length,
    died: died.length,
    failed: rows.length - ok.length,
    medianNetPctAll: med(ok.map((r) => r.netPct)),
    medianNetPctSurvivors: med(surv.map((r) => r.netPct)),
    medianNetPctDied: med(died.map((r) => r.netPct)),
    shareProfitableAll: prof(ok),
    shareProfitableSurvivors: prof(surv),
  };
}

export async function runCohort(
  cg: CoingeckoClient,
  met: MeteoraClient,
  o: { quoteMint: string; strategy: Strategy; activeShare: number; minAgeDays?: number; maxAgeDays?: number; limit?: number; windowDays?: number; now?: number },
  emit: (e: CohortEvent) => void = () => {},
): Promise<{ rows: CohortRow[]; summary: CohortSummary }> {
  const now = o.now ?? Math.floor(Date.now() / 1000);
  const windowDays = o.windowDays ?? 7;
  emit({ type: "stage", message: "Listing pools created in the window, dead or alive" });
  const cohort = await findCohort(cg, met, { quoteMint: o.quoteMint, minAgeDays: o.minAgeDays ?? 14, maxAgeDays: o.maxAgeDays ?? 45, limit: o.limit ?? 16, now });
  emit({ type: "cohort", ...cohort });
  const rows: CohortRow[] = [];
  for (let k = 0; k < cohort.pools.length; k += 3) {
    const batch = cohort.pools.slice(k, k + 3);
    const out = await Promise.all(
      batch.map(async (p): Promise<CohortRow> => {
        const from = Math.ceil((p.createdAt + 3600) / 3600) * 3600;
        const to = Math.min(now - 3600, from + windowDays * 86400);
        const base = { ...p, from, to, netPct: NaN, feesPct: NaN, ilPct: NaN, hodlPct: NaN, timeInRangePct: NaN, maxDrawdownPct: NaN, rebalances: 0 };
        try {
          const input = await loadBacktestInput(cg, met, p.address, from, to);
          if (input.candles.length < 60) throw new Error("too little price history");
          const r = simulate(input.candles, input.pool, o.strategy, {
            liquidity: { kind: "activeShare", share: o.activeShare },
            feeCalibration: input.feeTargets,
            maxSeriesPoints: 2,
          });
          const d = o.strategy.depositUsd;
          return {
            ...base,
            netPct: (r.pnl.netUsd / d) * 100,
            feesPct: (r.pnl.feesUsd / d) * 100,
            ilPct: (r.pnl.ilUsd / d) * 100,
            hodlPct: (r.pnl.marketMoveUsd / d) * 100,
            timeInRangePct: r.timeInRangePct,
            maxDrawdownPct: r.maxDrawdownPct,
            rebalances: r.rebalances,
          };
        } catch (e) {
          return { ...base, error: e instanceof Error ? e.message : String(e) };
        }
      }),
    );
    for (const row of out) {
      rows.push(row);
      emit({ type: "row", row });
    }
  }
  const summary = summarizeCohort(rows);
  emit({ type: "done", summary });
  return { rows, summary };
}
