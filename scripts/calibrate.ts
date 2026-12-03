/**
 * Run the calibration report for real wallets and save it for the methodology page.
 *   pnpm calibrate <wallet> [<wallet> ...] [--days 14]
 * Writes apps/web/data/calibration/<wallet>.json. Needs COINGECKO_API_KEY.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createClients, runCalibration } from "@binwise/data";

const args = process.argv.slice(2);
const daysIdx = args.indexOf("--days");
const daysBack = daysIdx >= 0 ? Number(args[daysIdx + 1]) : 14;
const wallets = args.filter((a, i) => !a.startsWith("--") && (daysIdx < 0 || i !== daysIdx + 1));
if (!wallets.length) {
  console.error("usage: pnpm calibrate <wallet> [...] [--days 14]");
  process.exit(1);
}
const { coingecko, meteora, offline } = createClients(process.env);
if (offline) {
  console.error("COINGECKO_API_KEY is required for calibration runs.");
  process.exit(1);
}
const outDir = join(process.cwd(), "apps", "web", "data", "calibration");
await mkdir(outDir, { recursive: true });
const pct = (n: number) => (Number.isFinite(n) ? `${n >= 0 ? "+" : ""}${n.toFixed(1)}%` : "–");

for (const w of wallets) {
  const t0 = Date.now();
  const report = await runCalibration(coingecko, meteora, w, { daysBack }, (e) => {
    if (e.type === "stage") console.log(`  ${e.message}`);
    if (e.type === "episodes") console.log(`  ${e.total} episodes in ${e.pools} pools; skipped ${JSON.stringify(e.skipped)}`);
    if (e.type === "pool") console.log(`  ${e.result.name} (bin ${e.result.binStep}): ${e.result.rows.length} replayed${e.result.error ? `, error: ${e.result.error}` : ""}`);
  });
  await writeFile(join(outDir, `${w}.json`), JSON.stringify(report, null, 1));
  const c = report.stats.calibrated;
  const m = report.stats.model;
  console.log(`\n${w}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  console.log(`  episodes compared   ${c.n}`);
  console.log(`  calibrated  median |err| ${pct(c.medianAbsPctErr)}  bias ${pct(c.biasPct)}  IQR ${pct(c.p25Pct)}..${pct(c.p75Pct)}  total ${c.totalSimUsd.toFixed(2)} vs ${c.totalActualUsd.toFixed(2)} USD`);
  console.log(`  model only  median |err| ${pct(m.medianAbsPctErr)}  bias ${pct(m.biasPct)}  IQR ${pct(m.p25Pct)}..${pct(m.p75Pct)}  total ${m.totalSimUsd.toFixed(2)} USD`);
  console.log(`  implied spread      ${report.stats.impliedSpreadBins ?? "–"} bins (assumed ${report.assumptions.spreadBins})`);
  console.log(`  coingecko calls ${coingecko.stats.network} (cached ${coingecko.stats.cacheHits}), meteora ${meteora.stats.network}\n`);
}
