/**
 * Pool-level fee check: the fee model alone (no calibration) against the fees Meteora reports, per UTC
 * day, for a spread of pools and bin steps. Saved for the methodology page.
 *   pnpm pool-fee-check [days=7] [count=8]
 * Writes apps/web/data/pool-fee-check.json. Needs COINGECKO_API_KEY.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { simulate } from "@binwise/engine";
import { createClients, loadBacktestInput, readFixtureManifest } from "@binwise/data";

const days = Number(process.argv[2] ?? 7);
const count = Number(process.argv[3] ?? 8);
const { coingecko, meteora, offline } = createClients(process.env);
if (offline) {
  console.error("COINGECKO_API_KEY is required.");
  process.exit(1);
}

// Demo pools first, then the busiest pools with one pool per bin step so the check spans fee tiers.
const manifest = await readFixtureManifest();
const top = await meteora.listPools("volume_24h:desc", "tvl>=200000 && is_blacklisted=false", 60);
const picked = new Map<string, string>();
for (const m of manifest) picked.set(m.address, m.name);
const seenSteps = new Set<number>();
for (const p of top) {
  if (picked.size >= count) break;
  if (picked.has(p.address) || seenSteps.has(p.pool_config.bin_step)) continue;
  seenSteps.add(p.pool_config.bin_step);
  picked.set(p.address, p.name);
}

const to = Math.floor(Date.now() / 1000 / 86400) * 86400; // last full UTC day boundary
const from = to - days * 86400;
const out = [];
for (const [address, name] of picked) {
  try {
    const input = await loadBacktestInput(coingecko, meteora, address, from, to);
    const r = simulate(
      input.candles,
      input.pool,
      { shape: "spot", rangePct: 0.05, rebalance: { kind: "never" }, rebalanceCostBps: 0, txCostUsd: 0, depositUsd: 1000 },
      { liquidity: { kind: "tvl", tvlUsd: input.meta.tvlUsd, spreadBins: 50 } },
    );
    const daily = await meteora.volumeHistory(address, from, to - 1, "24h");
    const sim = new Map(r.poolDaily.map((d) => [d.day, d]));
    const rows = daily
      .filter((d) => d.timestamp >= from && d.timestamp + 86400 <= to && sim.has(d.timestamp) && d.volume > 0)
      .map((d) => {
        const s = sim.get(d.timestamp)!;
        return { day: d.timestamp, simFeesUsd: s.totalFeesUsd, meteoraFeesUsd: d.fees + d.protocol_fees, simVolumeUsd: s.volumeUsd, meteoraVolumeUsd: d.volume };
      });
    const sum = (k: keyof (typeof rows)[number]) => rows.reduce((a, x) => a + (x[k] as number), 0);
    const entry = {
      address,
      name: input.meta.name,
      binStep: input.meta.binStep,
      baseFeePct: input.meta.baseFeePct,
      days: rows,
      simFeesUsd: sum("simFeesUsd"),
      meteoraFeesUsd: sum("meteoraFeesUsd"),
      simRatePct: (sum("simFeesUsd") / sum("simVolumeUsd")) * 100,
      meteoraRatePct: (sum("meteoraFeesUsd") / sum("meteoraVolumeUsd")) * 100,
      feeParamDefaults: input.meta.feeParamDefaults,
    };
    out.push(entry);
    console.log(
      `${entry.name.padEnd(14)} bin ${String(entry.binStep).padStart(3)}  model ${entry.simRatePct.toFixed(4)}%  Meteora ${entry.meteoraRatePct.toFixed(4)}%  ` +
        `fees ${(((entry.simFeesUsd - entry.meteoraFeesUsd) / entry.meteoraFeesUsd) * 100).toFixed(1)}%`,
    );
  } catch (e) {
    console.log(`${name}: skipped (${e instanceof Error ? e.message : e})`);
  }
}
const dir = join(process.cwd(), "apps", "web", "data");
await mkdir(dir, { recursive: true });
await writeFile(join(dir, "pool-fee-check.json"), JSON.stringify({ generatedAt: new Date().toISOString(), from, to, pools: out }, null, 1));
console.log(`\nsaved ${out.length} pools; coingecko calls ${coingecko.stats.network} (cached ${coingecko.stats.cacheHits})`);
