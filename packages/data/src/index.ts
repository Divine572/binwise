import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FileCache } from "./cache";
import { CoingeckoClient } from "./coingecko";
import { MeteoraClient } from "./meteora";

export * from "./http";
export * from "./cache";
export * from "./coingecko";
export * from "./meteora";
export * from "./backtest-input";

/** Committed, read-only cache snapshot so a judge can run backtests without an API key. */
export const FIXTURE_CACHE_DIR = findFixtureDir();

/**
 * Next.js bundles this file elsewhere, so import.meta.url is not reliable there. Try it first, then walk up
 * from the working directory looking for packages/data/fixtures. BINWISE_FIXTURE_DIR overrides both.
 */
function findFixtureDir(): string {
  if (process.env.BINWISE_FIXTURE_DIR) return process.env.BINWISE_FIXTURE_DIR;
  const candidates: string[] = [];
  try {
    candidates.push(resolve(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "cache"));
  } catch {
    // not a file: URL in some bundles
  }
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    candidates.push(join(dir, "packages", "data", "fixtures", "cache"));
    dir = dirname(dir);
  }
  return candidates.find((c) => existsSync(join(c, "..", "manifest.json"))) ?? candidates[0]!;
}

/**
 * Clients configured from the environment:
 *   COINGECKO_API_KEY  (optional; without it only cached/fixture data is available)
 *   BINWISE_CACHE_DIR  (default: <repo>/.cache; /tmp/binwise-cache on Vercel, whose filesystem is read-only)
 */
export function createClients(env: Record<string, string | undefined> = process.env) {
  const cacheDir = env.BINWISE_CACHE_DIR ?? (env.VERCEL ? "/tmp/binwise-cache" : join(FIXTURE_CACHE_DIR, "..", "..", "..", "..", ".cache")); // <repo>/.cache
  // Fixtures never expire, so only fall back to them when there is no key to fetch fresh data with.
  const offline = !env.COINGECKO_API_KEY;
  const cache = new FileCache(cacheDir, offline && cacheDir !== FIXTURE_CACHE_DIR ? [FIXTURE_CACHE_DIR] : []);
  const coingecko = new CoingeckoClient({ cache, ...(env.COINGECKO_API_KEY ? { apiKey: env.COINGECKO_API_KEY } : {}) });
  const meteora = new MeteoraClient({ cache });
  return { cache, coingecko, meteora, offline };
}

export type FixtureEntry = { address: string; name: string; from: number; to: number; snapshotAt: string };

/** Pools and exact ranges stored in the committed fixture cache. */
export async function readFixtureManifest(): Promise<FixtureEntry[]> {
  const { readFile } = await import("node:fs/promises");
  try {
    return JSON.parse(await readFile(join(FIXTURE_CACHE_DIR, "..", "manifest.json"), "utf8")) as FixtureEntry[];
  } catch {
    return [];
  }
}
export * from "./calibration";
export * from "./cohort";
