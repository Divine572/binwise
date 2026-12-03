/**
 * Coingecko Pro API client (onchain endpoints). Server-side only: the key is sent as a header and
 * never appears in URLs, cache keys or errors.
 *
 * Verified live (Dec 2026, Analyst key):
 *  - GET /onchain/networks/solana/pools/{addr}: dex id "meteora" for DLMM pools; base/quote in relationships
 *  - GET .../pools/{addr}/ohlcv/minute?aggregate=1&limit=1000&before_timestamp=B&include_empty_intervals=true
 *      returns exactly the 1000 minutes [B-60000, B), newest first; before_timestamp is exclusive.
 *      currency=token gives price of base in quote and volume in quote-token units.
 *  - Minute history reaches back to the pool's tracking start (Coingecko's pool_created_at), months back.
 *  - GET .../pools/{addr}/trades/range?from&to&per_page<=300 with meta.next_cursor; 30-day window max.
 *  - GET /onchain/pools/megafilter?networks=solana&dexes=meteora: 20 per page, includes dead pools.
 */
import { FileCache } from "./cache";
import { fetchJson, RateLimiter, type CallStats } from "./http";

export const CG_BASE_URL = "https://pro-api.coingecko.com/api/v3";
export const MINUTE_PAGE = 1000; // candles per OHLCV call
const MIN = 60;
const HOUR = 3600;
const PAGE_CONCURRENCY = 12;

/** [timestamp, open, high, low, close, volume] */
export type OhlcvRow = [number, number, number, number, number, number];

export type CgPool = {
  address: string;
  name: string;
  dexId: string;
  baseMint: string;
  quoteMint: string;
  basePriceQuote: number;
  baseSymbol?: string;
  quoteSymbol?: string;
  reserveUsd: number;
  volume24hUsd: number;
  createdAt: string | null;
};

export type CgTrade = {
  blockTime: number;
  txHash: string;
  kind: "buy" | "sell";
  fromToken: string;
  toToken: string;
  fromAmount: number;
  toAmount: number;
  volumeUsd: number;
  priceFromUsd: number;
  priceToUsd: number;
};

export type CoingeckoOptions = {
  apiKey?: string;
  baseUrl?: string;
  cache: FileCache;
  /** Requests per minute. Default 400 (plan allows 500). */
  rpm?: number;
  now?: () => number;
  fetchImpl?: typeof fetch;
};

const mintFromId = (id: string) => id.replace(/^solana_/, "");

export class CoingeckoClient {
  readonly stats: CallStats = { network: 0, cacheHits: 0, retries: 0, errors: 0 };
  private readonly limiter: RateLimiter;
  private readonly base: string;
  private readonly now: () => number;

  constructor(private readonly o: CoingeckoOptions) {
    this.limiter = new RateLimiter(o.rpm ?? 400, 60_000);
    this.base = o.baseUrl ?? CG_BASE_URL;
    this.now = o.now ?? Date.now;
  }

  get hasKey(): boolean {
    return Boolean(this.o.apiKey);
  }

  private async get<T>(path: string, ttlMs: number, immutable = false): Promise<T> {
    const cached = await this.o.cache.get<T>("cg", path, ttlMs);
    if (cached !== undefined) {
      this.stats.cacheHits++;
      return cached;
    }
    if (!this.o.apiKey) throw new Error(`No COINGECKO_API_KEY set and no cached data for ${path}`);
    const value = await fetchJson<T>(this.base + path, {
      headers: { "x-cg-pro-api-key": this.o.apiKey },
      limiter: this.limiter,
      stats: this.stats,
      redactedUrl: path,
      ...(this.o.fetchImpl ? { fetchImpl: this.o.fetchImpl } : {}),
    });
    await this.o.cache.set("cg", path, value, immutable);
    return value;
  }

  async getPool(address: string): Promise<CgPool> {
    const j = await this.get<any>(`/onchain/networks/solana/pools/${address}?include=base_token,quote_token`, 5 * 60_000);
    return parsePool(j.data, j.included);
  }

  /**
   * Token logo URLs by mint, via /onchain/networks/solana/tokens/multi (30 per call). Each mint is
   * cached on its own for a day, so fixtures can carry logos for the offline demo. Unknown -> null.
   */
  async tokenImages(mints: string[]): Promise<Record<string, string | null>> {
    const DAY = 24 * 60 * 60_000;
    const key = (m: string) => `token-image/${m}`;
    const out: Record<string, string | null> = {};
    const missing: string[] = [];
    for (const m of [...new Set(mints)].filter(Boolean)) {
      const hit = await this.o.cache.get<string | null>("cg", key(m), DAY);
      if (hit !== undefined) {
        this.stats.cacheHits++;
        out[m] = hit;
      } else missing.push(m);
    }
    if (missing.length && this.o.apiKey) {
      for (let i = 0; i < missing.length; i += 30) {
        const chunk = missing.slice(i, i + 30);
        const path = `/onchain/networks/solana/tokens/multi/${chunk.join(",")}`;
        try {
          const j = await fetchJson<any>(this.base + path, {
            headers: { "x-cg-pro-api-key": this.o.apiKey },
            limiter: this.limiter,
            stats: this.stats,
            redactedUrl: path,
            ...(this.o.fetchImpl ? { fetchImpl: this.o.fetchImpl } : {}),
          });
          const found = new Map<string, string | null>();
          for (const d of j?.data ?? []) {
            const url = d?.attributes?.image_url;
            found.set(d?.attributes?.address, typeof url === "string" && url.startsWith("https://") ? url : null);
          }
          for (const m of chunk) {
            const v = found.get(m) ?? null;
            out[m] = v;
            await this.o.cache.set("cg", key(m), v, false);
          }
        } catch {
          for (const m of chunk) out[m] = null;
        }
      }
    }
    for (const m of missing) out[m] ??= null;
    return out;
  }

  async searchPools(query: string): Promise<CgPool[]> {
    const q = encodeURIComponent(query);
    const j = await this.get<any>(`/onchain/search/pools?query=${q}&network=solana&include=base_token,quote_token`, 10 * 60_000);
    return (j.data ?? []).map((d: any) => parsePool(d, j.included));
  }

  async tokenPools(mint: string, page = 1): Promise<CgPool[]> {
    const j = await this.get<any>(
      `/onchain/networks/solana/tokens/${mint}/pools?page=${page}&include=base_token,quote_token`,
      10 * 60_000,
    );
    return (j.data ?? []).map((d: any) => parsePool(d, j.included));
  }

  /** Meteora pools on Solana, newest first. Includes inactive pools. 20 per page. */
  async megafilterMeteora(page: number, extra: Record<string, string | number> = {}): Promise<CgPool[]> {
    const qs = new URLSearchParams({
      networks: "solana",
      dexes: "meteora",
      sort: "pool_created_at_desc",
      page: String(page),
      ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])),
    });
    const j = await this.get<any>(`/onchain/pools/megafilter?${qs}`, 6 * 60 * 60_000);
    return (j.data ?? []).map((d: any) => parsePool(d, j.included));
  }

  /**
   * One grid-aligned OHLCV page: the `MINUTE_PAGE` intervals ending (exclusive) at `boundary`.
   * Pages that ended more than two minutes ago are immutable and cached forever.
   */
  async ohlcvPage(
    address: string,
    timeframe: "minute" | "hour",
    boundary: number,
    currency: "usd" | "token",
    token: string = "base",
  ): Promise<OhlcvRow[]> {
    const nowS = Math.floor(this.now() / 1000);
    const immutable = boundary <= nowS - 120;
    // The boundary is used as-is even when it is in the future (the API accepts that), so the
    // URL and cache key stay stable and the newest page is refreshed in place rather than duplicated.
    const path =
      `/onchain/networks/solana/pools/${address}/ohlcv/${timeframe}?aggregate=1&limit=${MINUTE_PAGE}` +
      `&before_timestamp=${boundary}&include_empty_intervals=true&currency=${currency}&token=${token}`;
    const j = await this.get<any>(path, 60_000, immutable);
    const rows = (j?.data?.attributes?.ohlcv_list ?? []) as OhlcvRow[];
    return rows.map((r) => r.map(Number) as OhlcvRow);
  }

  /** Candles in [from, to), ascending, deduplicated. Fetches grid-aligned pages so caching is reusable. */
  async candles(
    address: string,
    timeframe: "minute" | "hour",
    from: number,
    to: number,
    currency: "usd" | "token",
    token = "base",
    onPage?: (done: number, total: number) => void,
  ): Promise<OhlcvRow[]> {
    const step = (timeframe === "minute" ? MIN : HOUR) * MINUTE_PAGE;
    const first = Math.floor(from / step) + 1;
    const last = Math.ceil(to / step);
    const byT = new Map<number, OhlcvRow>();
    const total = last - first + 1;
    let done = 0;
    // Newest first, in parallel batches (the rate limiter still applies). Stop after a batch that reached
    // the pool's tracking start (an empty page).
    for (let hi = last; hi >= first; hi -= PAGE_CONCURRENCY) {
      const ks: number[] = [];
      for (let k = hi; k > hi - PAGE_CONCURRENCY && k >= first; k--) ks.push(k);
      const pages = await Promise.all(ks.map((k) => this.ohlcvPage(address, timeframe, k * step, currency, token)));
      for (const rows of pages) for (const r of rows) if (r[0] >= from && r[0] < to) byT.set(r[0], r);
      done += ks.length;
      onPage?.(done, total);
      if (pages.some((rows) => rows.length === 0)) break;
    }
    return [...byT.values()].sort((a, b) => a[0] - b[0]);
  }

  /** Trades in [from, to] (at most 30 days), oldest first. Follows the cursor up to maxPages. */
  async tradesRange(address: string, from: number, to: number, maxPages = 200): Promise<{ trades: CgTrade[]; complete: boolean }> {
    if (to - from > 30 * 86400) throw new Error("trades range is limited to 30 days per request window");
    const nowS = Math.floor(this.now() / 1000);
    const immutable = to <= nowS - 300;
    const out: CgTrade[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < maxPages; i++) {
      const path =
        `/onchain/networks/solana/pools/${address}/trades/range?from=${from}&to=${to}&per_page=300` +
        (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
      const j = await this.get<any>(path, 60_000, immutable);
      for (const d of j.data ?? []) out.push(parseTrade(d.attributes));
      cursor = j.meta?.next_cursor ?? undefined;
      if (!cursor || (j.data ?? []).length === 0) return { trades: out.sort((a, b) => a.blockTime - b.blockTime), complete: true };
    }
    return { trades: out.sort((a, b) => a.blockTime - b.blockTime), complete: false };
  }
}

export function parsePool(d: any, included?: any[]): CgPool {
  const a = d.attributes ?? {};
  const rel = d.relationships ?? {};
  const baseId: string = rel.base_token?.data?.id ?? "";
  const quoteId: string = rel.quote_token?.data?.id ?? "";
  const sym = (id: string) => included?.find((x: any) => x.id === id)?.attributes?.symbol as string | undefined;
  const [bn, qn] = String(a.name ?? "").split(" / ");
  const baseSymbol = sym(baseId) ?? bn;
  const quoteSymbol = sym(quoteId) ?? qn;
  return {
    address: a.address,
    name: a.name,
    dexId: rel.dex?.data?.id ?? "",
    baseMint: mintFromId(baseId),
    quoteMint: mintFromId(quoteId),
    basePriceQuote: Number(a.base_token_price_quote_token),
    ...(baseSymbol ? { baseSymbol } : {}),
    ...(quoteSymbol ? { quoteSymbol } : {}),
    reserveUsd: Number(a.reserve_in_usd ?? 0),
    volume24hUsd: Number(a.volume_usd?.h24 ?? 0),
    createdAt: a.pool_created_at ?? null,
  };
}

function parseTrade(a: any): CgTrade {
  return {
    blockTime: Math.floor(Date.parse(a.block_timestamp) / 1000),
    txHash: a.tx_hash,
    kind: a.kind,
    fromToken: a.from_token_address,
    toToken: a.to_token_address,
    fromAmount: Number(a.from_token_amount),
    toAmount: Number(a.to_token_amount),
    volumeUsd: Number(a.volume_in_usd ?? 0),
    priceFromUsd: Number(a.price_from_in_usd),
    priceToUsd: Number(a.price_to_in_usd),
  };
}
