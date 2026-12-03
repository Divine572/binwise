import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildCandles,
  CoingeckoClient,
  fetchJson,
  FileCache,
  orientation,
  parsePool,
  RateLimiter,
  type OhlcvRow,
} from "../src/index.js";

const samples = join(__dirname, "..", "fixtures", "samples");
const load = async (f: string) => JSON.parse(await readFile(join(samples, f), "utf8"));
const tmp = () => mkdtemp(join(tmpdir(), "binwise-"));

describe("RateLimiter", () => {
  it("never lets more than max calls through per window", async () => {
    let t = 0;
    const sleeps: number[] = [];
    const lim = new RateLimiter(3, 1000, () => t, async (ms) => {
      sleeps.push(ms);
      t += ms;
    });
    const times: number[] = [];
    for (let i = 0; i < 7; i++) {
      await lim.acquire();
      times.push(t);
    }
    for (let i = 3; i < times.length; i++) expect(times[i]! - times[i - 3]!).toBeGreaterThanOrEqual(1000);
  });
});

describe("fetchJson", () => {
  it("retries 429 and 5xx, counts calls, then succeeds", async () => {
    const codes = [429, 503, 200];
    const fake = (async () => {
      const code = codes.shift()!;
      return new Response(code === 200 ? '{"ok":true}' : "busy", { status: code });
    }) as typeof fetch;
    const stats = { network: 0, cacheHits: 0, retries: 0, errors: 0 };
    const r = await fetchJson<{ ok: boolean }>("https://x", {
      limiter: new RateLimiter(100, 1000),
      stats,
      fetchImpl: fake,
      sleep: async () => {},
    });
    expect(r.ok).toBe(true);
    expect(stats).toMatchObject({ network: 3, retries: 2, errors: 0 });
  });
  it("does not retry 4xx and reports the redacted URL", async () => {
    const fake = (async () => new Response("nope", { status: 404 })) as typeof fetch;
    const stats = { network: 0, cacheHits: 0, retries: 0, errors: 0 };
    await expect(
      fetchJson("https://x/secret", { limiter: new RateLimiter(100, 1000), stats, fetchImpl: fake, redactedUrl: "/path" }),
    ).rejects.toThrow(/HTTP 404 for \/path/);
    expect(stats.network).toBe(1);
  });
});

describe("FileCache", () => {
  it("expires mutable entries, keeps immutable ones, and falls back to fixture dirs", async () => {
    let now = 0;
    const dir = await tmp();
    const fixtures = await tmp();
    const c = new FileCache(dir, [fixtures], () => now);
    await c.set("ns", "a", 1, false);
    await c.set("ns", "b", 2, true);
    now = 10_000;
    expect(await c.get("ns", "a", 5_000)).toBeUndefined();
    expect(await c.get("ns", "a", 20_000)).toBe(1);
    expect(await c.get("ns", "b", 0)).toBe(2);
    await new FileCache(fixtures, [], () => 0).set("ns", "f", "fixture", false);
    expect(await c.get("ns", "f", 0)).toBe("fixture");
  });
});

describe("Coingecko parsing and orientation", () => {
  it("parses the pool response", async () => {
    const j = await load("cg-pool.json");
    const p = parsePool(j.data, j.included);
    expect(p.dexId).toBe("meteora");
    expect(p.baseMint).toBe("So11111111111111111111111111111111111111112");
    expect(p.quoteMint).toBe("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
    expect(p.basePriceQuote).toBeGreaterThan(1);
  });
  it("matches Coingecko base/quote to Meteora X/Y, including flipped pools", async () => {
    const m = (await load("meteora-pools.json")).data[0];
    const cg = parsePool((await load("cg-pool.json")).data);
    expect(orientation(cg, m)).toEqual({ token: "base", flipped: false });
    const flipped = { ...cg, baseMint: cg.quoteMint, quoteMint: cg.baseMint };
    expect(orientation(flipped, m)).toEqual({ token: m.token_x.address, flipped: true });
    expect(() => orientation({ ...cg, baseMint: "other" }, m)).toThrow(/mismatch/);
  });
  it("sample minute page is exactly 1000 consecutive minutes, newest first", async () => {
    const rows: OhlcvRow[] = (await load("cg-ohlcv-minute-token.json")).data.attributes.ohlcv_list;
    expect(rows).toHaveLength(1000);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1]![0] - rows[i]![0]).toBe(60);
  });
});

describe("buildCandles", () => {
  it("derives quoteUsd per hour and converts quote-token volume to USD", () => {
    const h = 1_800_000_000 - (1_800_000_000 % 3600);
    const minute: OhlcvRow[] = [
      [h, 0.5, 0.5, 0.5, 0.5, 100],
      [h + 60, 0.5, 0.51, 0.49, 0.5, 200],
      [h + 3600, 0.5, 0.5, 0.5, 0.5, 10],
      [h + 3660, 0, 0, 0, 0, 0], // empty leading/garbage rows are dropped
    ];
    const hourUsd: OhlcvRow[] = [
      [h, 100, 100, 100, 100, 1],
      [h + 3600, 120, 120, 120, 120, 1],
    ];
    const c = buildCandles(minute, hourUsd);
    expect(c).toHaveLength(3);
    expect(c[0]!.quoteUsd).toBeCloseTo(200); // X = $100 and X = 0.5 Y  =>  Y = $200
    expect(c[1]!.volumeUsd).toBeCloseTo(200 * 200);
    expect(c[2]!.quoteUsd).toBeCloseTo(240);
  });
});

describe("CoingeckoClient", () => {
  it("fetches grid-aligned pages, caches closed pages, and keeps the key out of URLs and cache", async () => {
    const dir = await tmp();
    const requested: string[] = [];
    const headers: (string | null)[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      requested.push(url);
      headers.push(new Headers(init.headers).get("x-cg-pro-api-key"));
      const before = Number(new URL(url).searchParams.get("before_timestamp"));
      const rows = Array.from({ length: 1000 }, (_, i) => [before - 60 * (i + 1), 1, 1, 1, 1, 5]);
      return new Response(JSON.stringify({ data: { attributes: { ohlcv_list: rows } } }), { status: 200 });
    }) as unknown as typeof fetch;
    const nowMs = 1_800_000_000_000;
    const client = new CoingeckoClient({ apiKey: "SECRET-KEY", cache: new FileCache(dir), now: () => nowMs, fetchImpl: fake });
    const from = 1_799_000_040; // minute-aligned
    const to = from + 2000 * 60;
    const rows = await client.candles("POOL", "minute", from, to, "token");
    expect(rows).toHaveLength(2000);
    expect(rows[0]![0]).toBe(from);
    for (const u of requested) {
      expect(Number(new URL(u).searchParams.get("before_timestamp")) % 60_000).toBe(0);
      expect(u).not.toContain("SECRET");
    }
    expect(headers.every((h) => h === "SECRET-KEY")).toBe(true);
    const n = requested.length;
    await client.candles("POOL", "minute", from, to, "token");
    expect(requested.length).toBe(n); // all served from cache
    const files = await readdir(join(dir, "cg"));
    for (const f of files) expect(await readFile(join(dir, "cg", f), "utf8")).not.toContain("SECRET");
  });

  it("without a key, serves cached data and fails clearly otherwise", async () => {
    const client = new CoingeckoClient({ cache: new FileCache(await tmp()) });
    await expect(client.getPool("X")).rejects.toThrow(/No COINGECKO_API_KEY/);
  });
});

describe("scaleVolumeToDaily", () => {
  it("matches full days to Meteora totals and uses the median factor on partial days", async () => {
    const { scaleVolumeToDaily } = await import("../src/index.js");
    const D = 86400;
    const d0 = 1_800_000_000 - (1_800_000_000 % D);
    const mk = (t: number, v: number) => ({ t, o: 1, h: 1, l: 1, c: 1, volumeUsd: v, quoteUsd: 1 });
    const candles = [mk(d0, 100), mk(d0 + 60, 100), mk(d0 + D, 300), mk(d0 + 2 * D, 50)];
    const daily = [
      { timestamp: d0, volume: 150 },
      { timestamp: d0 + D, volume: 240 },
      { timestamp: d0 + 2 * D, volume: 999 },
    ];
    // Range covers days 0 and 1 fully, day 2 only partly.
    const r = scaleVolumeToDaily(candles, daily, d0, d0 + 2 * D + 3600);
    expect(r.candles[0]!.volumeUsd + r.candles[1]!.volumeUsd).toBeCloseTo(150);
    expect(r.candles[2]!.volumeUsd).toBeCloseTo(240);
    expect(r.medianScale).toBeCloseTo(0.8); // full-day scales 0.75 and 0.8, upper median
    expect(r.candles[3]!.volumeUsd).toBeCloseTo(50 * 0.8);
    expect(candles[0]!.volumeUsd).toBe(100); // input untouched
  });
});
