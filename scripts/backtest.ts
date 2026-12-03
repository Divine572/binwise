/**
 * Run a backtest from the command line.
 *   pnpm backtest <poolAddress> [days=7]     live data (or local cache)
 *   pnpm backtest --demo [poolAddress]       the committed fixture dataset, no API key needed
 */
import { simulate, describeStrategy, type Strategy } from "@binwise/engine";
import { createClients, loadBacktestInput, readFixtureManifest } from "@binwise/data";

const args = process.argv.slice(2);
const demo = args.includes("--demo");
let address = args.find((a) => !a.startsWith("--") && a.length > 30);
const days = Number(args.find((a) => /^\d+$/.test(a)) ?? 7);
const env = { ...process.env };
let from: number;
let to: number;
if (demo) {
  delete env.COINGECKO_API_KEY; // force offline: fixtures only
  const manifest = await readFixtureManifest();
  const entry = manifest.find((m) => m.address === address) ?? manifest[0];
  if (!entry) throw new Error("No fixture dataset found (packages/data/fixtures/manifest.json)");
  ({ address, from, to } = entry);
  console.error(`Demo mode: ${entry.name}, fixture snapshot from ${entry.snapshotAt}`);
} else {
  if (!address) {
    console.error("usage: pnpm backtest <poolAddress> [days]   |   pnpm backtest --demo [poolAddress]");
    process.exit(1);
  }
  to = Math.floor(Date.now() / 1000 / 86400) * 86400; // UTC midnight, to line up with Meteora's daily buckets
  from = to - days * 86400;
}
const { coingecko, meteora } = createClients(env);
const input = await loadBacktestInput(coingecko, meteora, address!, from, to, (m) => process.stderr.write(`\r${m}        `));
process.stderr.write("\n");

const strategy: Strategy = {
  shape: "spot",
  rangePct: 0.05,
  rebalance: { kind: "outOfRange", afterMinutes: 30 },
  rebalanceCostBps: 10,
  txCostUsd: 0.05,
  depositUsd: 10_000,
};
const r = simulate(input.candles, input.pool, strategy, {
  liquidity: { kind: "tvl", tvlUsd: input.meta.tvlUsd, spreadBins: 50 },
  ...(args.includes("--uncalibrated") ? {} : { feeCalibration: input.feeTargets }),
});
const daily = await meteora.volumeHistory(address!, Math.floor(from / 86400) * 86400, to - 1, "24h");

const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
console.log(JSON.stringify({ pool: input.meta.name, binStep: input.meta.binStep, coverage: input.meta.coverage, warnings: input.meta.warnings }, null, 1));
console.log(`\n${describeStrategy(strategy)}, deposit ${usd(strategy.depositUsd)}`);
console.log(
  `net ${usd(r.pnl.netUsd)} = market ${usd(r.pnl.marketMoveUsd)} + IL ${usd(r.pnl.ilUsd)} + fees ${usd(r.pnl.feesUsd)} - costs ${usd(r.pnl.rebalanceCostUsd)}`,
);
console.log(`in range ${r.timeInRangePct.toFixed(1)}%, rebalances ${r.rebalances}, max DD ${r.maxDrawdownPct.toFixed(2)}%`);
// Compare only UTC days fully inside the backtest window, day by day.
const full = daily.filter((d) => d.timestamp >= from && d.timestamp + 86400 <= to);
const simByDay = new Map(r.poolDaily.map((d) => [d.day, d]));
let simVol = 0, simFees = 0, metVol = 0, metFees = 0;
console.log(`\nday          volume (sim / Meteora)            total fees incl. protocol (sim / Meteora)   fee rate (sim / Meteora)`);
for (const d of full) {
  const s = simByDay.get(d.timestamp);
  if (!s) continue;
  simVol += s.volumeUsd; simFees += s.totalFeesUsd; metVol += d.volume; metFees += d.fees + d.protocol_fees;
  console.log(
    `${new Date(d.timestamp * 1000).toISOString().slice(0, 10)}  ${usd(s.volumeUsd).padStart(15)} / ${usd(d.volume).padEnd(15)}  ` +
      `${usd(s.totalFeesUsd).padStart(11)} / ${usd(d.fees + d.protocol_fees).padEnd(11)}  ${((s.totalFeesUsd / s.volumeUsd) * 100).toFixed(4)}% / ${(((d.fees + d.protocol_fees) / d.volume) * 100).toFixed(4)}%`,
  );
}
console.log(
  `total (${full.length} full days): fees sim ${usd(simFees)} vs Meteora ${usd(metFees)} (${(((simFees - metFees) / metFees) * 100).toFixed(1)}%), ` +
    `rate ${((simFees / simVol) * 100).toFixed(4)}% vs ${((metFees / metVol) * 100).toFixed(4)}%`,
);
console.log(`\nAPI calls: coingecko ${JSON.stringify(coingecko.stats)}, meteora ${JSON.stringify(meteora.stats)}`);
