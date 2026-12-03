/**
 * Builds the committed offline dataset: fetches each pool's backtest input into
 * packages/data/fixtures/cache and records the exact ranges in fixtures/manifest.json.
 *   pnpm snapshot-fixtures
 * Needs COINGECKO_API_KEY. Ranges end on a closed OHLCV page boundary so every page is final.
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createClients, FIXTURE_CACHE_DIR, loadBacktestInput, type FixtureEntry } from "@binwise/data";

const POOLS = [
  "5rCf1DM8LjKTw4YqhnoLcngyZYeNnQqztScTogYHAS6", // SOL-USDC, bin step 4
  "zxTpi4BtaWX3mgdAPoezkMD1hxx8CdeCfrqXMWvSCLX", // STONK-SOL, bin step 20 (long tail, SOL-quoted)
];
const DAYS = 7;

if (!process.env.COINGECKO_API_KEY) throw new Error("COINGECKO_API_KEY is required to snapshot fixtures");
const { coingecko, meteora } = createClients({ ...process.env, BINWISE_CACHE_DIR: FIXTURE_CACHE_DIR });
const page = 60 * 1000;
const to = Math.floor((Date.now() / 1000 - 300) / page) * page;
const from = to - DAYS * 86400;

const manifest: FixtureEntry[] = [];
for (const address of POOLS) {
  const input = await loadBacktestInput(coingecko, meteora, address, from, to, (m) => process.stderr.write(`\r${address.slice(0, 6)} ${m}      `));
  process.stderr.write("\n");
  manifest.push({ address, name: input.meta.name, from, to, snapshotAt: new Date().toISOString() });
  console.log(`${input.meta.name}: ${input.candles.length} candles, ${input.meta.warnings.length} warnings`);
}
await writeFile(join(FIXTURE_CACHE_DIR, "..", "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`calls: coingecko ${JSON.stringify(coingecko.stats)}, meteora ${JSON.stringify(meteora.stats)}`);
