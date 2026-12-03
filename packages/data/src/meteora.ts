/**
 * Meteora DLMM public REST API client (https://dlmm.datapi.meteora.ag, OpenAPI at /api-docs/openapi.json).
 * No key. Documented limit 30 req/s; we stay at 20.
 */
import { FileCache } from "./cache";
import { fetchJson, RateLimiter, type CallStats } from "./http";

export const METEORA_BASE_URL = "https://dlmm.datapi.meteora.ag";

export type MeteoraToken = { address: string; symbol: string; name: string; decimals: number; price: number };

export type MeteoraPool = {
  address: string;
  name: string;
  token_x: MeteoraToken;
  token_y: MeteoraToken;
  pool_config: { bin_step: number; base_fee_pct: number; max_fee_pct: number; protocol_fee_pct: number; collect_fee_mode?: number };
  dynamic_fee_pct: number;
  tvl: number;
  current_price: number;
  created_at: number; // ms
  volume: Record<string, number>;
  fees: Record<string, number>;
  is_blacklisted?: boolean;
};

export type MeteoraVolumePoint = { timestamp: number; volume: number; fees: number; protocol_fees: number };

type TokenAmount = { amount: string; usd: string };
type TokenPairWithTotal = { tokenX: TokenAmount; tokenY: TokenAmount; total: { usd?: string } & Record<string, unknown> };

export type MeteoraPositionPnl = {
  positionAddress: string;
  lowerBinId: number;
  upperBinId: number;
  minPrice: string;
  maxPrice: string;
  createdAt: number | null;
  closedAt: number | null;
  isClosed: boolean;
  pnlUsd: string;
  allTimeDeposits: TokenPairWithTotal;
  allTimeWithdrawals: TokenPairWithTotal;
  allTimeFees: TokenPairWithTotal;
};

export type MeteoraPositionEvent = {
  eventType: "add" | "remove" | "claim_fee" | "claim_reward" | string;
  blockTime: number;
  signature: string;
  amountX: string;
  amountY: string;
  amountXUsd: string;
  amountYUsd: string;
  totalUsd: string;
  poolAddress: string;
  positionAddress: string;
};

export type MeteoraPortfolioPool = {
  poolAddress: string;
  tokenX: string;
  tokenY: string;
  tokenXMint: string;
  tokenYMint: string;
  binStep: string;
  baseFee: string;
  lastClosedAt: number | null;
  pnlUsd: string;
  totalDeposit: string;
};

export type MeteoraOptions = { cache: FileCache; baseUrl?: string; rps?: number; fetchImpl?: typeof fetch };

export class MeteoraClient {
  readonly stats: CallStats = { network: 0, cacheHits: 0, retries: 0, errors: 0 };
  private readonly limiter: RateLimiter;
  private readonly base: string;

  constructor(private readonly o: MeteoraOptions) {
    this.limiter = new RateLimiter(o.rps ?? 20, 1000);
    this.base = o.baseUrl ?? METEORA_BASE_URL;
  }

  private async get<T>(path: string, ttlMs: number, immutable = false): Promise<T> {
    const cached = await this.o.cache.get<T>("meteora", path, ttlMs);
    if (cached !== undefined) {
      this.stats.cacheHits++;
      return cached;
    }
    const value = await fetchJson<T>(this.base + path, {
      limiter: this.limiter,
      stats: this.stats,
      ...(this.o.fetchImpl ? { fetchImpl: this.o.fetchImpl } : {}),
    });
    await this.o.cache.set("meteora", path, value, immutable);
    return value;
  }

  /** Throws HttpError 404 when the address is not a DLMM pool. */
  getPool(address: string): Promise<MeteoraPool> {
    return this.get(`/pools/${address}`, 5 * 60_000);
  }

  /** Pools sorted by a metric, e.g. "volume_24h:desc", with an optional filter like "tvl>=100000". */
  async listPools(sortBy: string, filterBy?: string, pageSize = 20): Promise<MeteoraPool[]> {
    const qs = new URLSearchParams({ page: "1", page_size: String(pageSize), sort_by: sortBy });
    if (filterBy) qs.set("filter_by", filterBy);
    const j = await this.get<{ data: MeteoraPool[] }>(`/pools?${qs}`, 5 * 60_000);
    return j.data;
  }

  /** Every pool of one token pair (either orientation), largest TVL first. */
  async pairPools(mintA: string, mintB: string, minTvl = 0, pageSize = 100): Promise<MeteoraPool[]> {
    const both = `[${mintA}|${mintB}]`;
    const filter = `token_x=${both} && token_y=${both} && is_blacklisted=false` + (minTvl > 0 ? ` && tvl>=${minTvl}` : "");
    const qs = new URLSearchParams({ page: "1", page_size: String(pageSize), sort_by: "tvl:desc", filter_by: filter });
    const j = await this.get<{ data: MeteoraPool[] }>(`/pools?${qs}`, 5 * 60_000);
    return j.data;
  }

  async searchPools(query: string, pageSize = 20): Promise<MeteoraPool[]> {
    const j = await this.get<{ data: MeteoraPool[] }>(
      `/pools?page=1&page_size=${pageSize}&query=${encodeURIComponent(query)}`,
      10 * 60_000,
    );
    return j.data;
  }

  /** Daily (or other timeframe) pool volume and fees, for cross-checking simulated pool fees. */
  async volumeHistory(address: string, start: number, end: number, timeframe: "1h" | "24h" = "24h"): Promise<MeteoraVolumePoint[]> {
    const j = await this.get<{ data: MeteoraVolumePoint[] }>(
      `/pools/${address}/volume/history?timeframe=${timeframe}&start_time=${start}&end_time=${end}`,
      60 * 60_000,
    );
    return j.data;
  }

  /** Pools where the wallet has closed positions (paginated, max 50 per page). */
  async portfolioClosed(user: string, page = 1, daysBack?: number): Promise<{ pools: MeteoraPortfolioPool[]; hasNext: boolean; totalPositions: number }> {
    const db = daysBack ? `&days_back=${daysBack}` : "";
    return this.get(`/portfolio?user=${user}&page=${page}&page_size=50${db}`, 10 * 60_000);
  }

  async positionsPnl(
    pool: string,
    user: string,
    status: "open" | "closed" | "all" = "closed",
    page = 1,
  ): Promise<{ positions: MeteoraPositionPnl[]; hasNext: boolean; totalCount: number }> {
    return this.get(`/positions/${pool}/pnl?user=${user}&status=${status}&page=${page}&page_size=100`, 10 * 60_000);
  }

  async positionEvents(position: string): Promise<MeteoraPositionEvent[]> {
    const j = await this.get<{ events: MeteoraPositionEvent[] }>(`/positions/${position}/historical?order_direction=asc`, 60 * 60_000);
    return j.events;
  }
}
