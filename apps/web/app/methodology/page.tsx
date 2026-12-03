import Link from "next/link";
import { impliedSpread } from "@binwise/data";
import { errorStats, quantile, VARIABLE_FEE_PRESETS } from "@binwise/engine";
import { CalibrationReportView } from "@/components/calibration/report";
import { shortAddress, shortDate } from "@/lib/format";
import { savedCalibrations, savedPoolFeeCheck } from "@/lib/saved-data";

export const metadata = { title: "Methodology · Binwise" };

const SECTIONS = [
  ["replay", "How a minute is replayed"],
  ["fees", "Fee rate against Meteora"],
  ["wallets", "Fees against real wallets"],
  ["survivorship", "Survivorship check"],
  ["assumptions", "Assumptions you control"],
  ["presets", "Variable-fee parameters"],
  ["limits", "What isn't modelled"],
  ["sources", "Data sources"],
] as const;

const signed = (n: number, d = 0) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(d)}%`;

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="scroll-mt-24 font-display text-[24px] font-semibold leading-tight text-ink">
      {children}
    </h2>
  );
}

function Formula({ children }: { children: React.ReactNode }) {
  return <pre className="overflow-x-auto rounded-sm border border-line bg-surface-1 px-4 py-3 text-[13px] leading-relaxed text-ink">{children}</pre>;
}

export default async function MethodologyPage() {
  const [reports, feeCheck] = await Promise.all([savedCalibrations(), savedPoolFeeCheck()]);
  const rows = reports.flatMap((r) => r.pools.flatMap((p) => p.rows.map((row) => ({ ...row, wallet: r.wallet }))));
  const skipped: Record<string, number> = {};
  for (const r of reports) for (const [k, n] of Object.entries(r.skipped)) skipped[k] = (skipped[k] ?? 0) + n;
  const spreadBins = reports[0]?.assumptions.spreadBins ?? 50;
  const cal = errorStats(rows.map((r) => ({ simUsd: r.simFeesUsd, actualUsd: r.feesUsd })));
  const implied = impliedSpread(rows, spreadBins);
  const usedReports = reports.filter((r) => r.pools.some((p) => p.rows.some((x) => x.feesUsd > 0.01)));
  const walletsUsed = usedReports.length;
  const byStep = (lo: number, hi: number) =>
    errorStats(rows.filter((r) => r.binStep >= lo && r.binStep <= hi).map((r) => ({ simUsd: r.simFeesUsd, actualUsd: r.feesUsd })));
  const narrow = byStep(1, 20);
  const wide = byStep(21, 1000);
  const stepRows = [
    { label: "1–20", range: [1, 20] as const },
    { label: "21–60", range: [21, 60] as const },
    { label: "61 and wider", range: [61, 1000] as const },
  ].map((b) => ({ ...b, stats: byStep(b.range[0], b.range[1]), pools: [...new Set(rows.filter((r) => r.binStep >= b.range[0] && r.binStep <= b.range[1] && r.feesUsd > 0.01).map((r) => r.name))] }));

  const pools = feeCheck?.pools ?? [];
  const rateErr = pools.map((p) => ((p.simRatePct - p.meteoraRatePct) / p.meteoraRatePct) * 100);
  const absSorted = rateErr.map(Math.abs).sort((a, b) => a - b);
  const medianRateErr = absSorted.length ? quantile(absSorted, 0.5) : NaN;
  const closePools = rateErr.filter((e) => Math.abs(e) <= 10).length;

  const presetGroups = new Map<string, number[]>();
  for (const [step, p] of Object.entries(VARIABLE_FEE_PRESETS)) {
    const key = JSON.stringify(p);
    presetGroups.set(key, [...(presetGroups.get(key) ?? []), Number(step)]);
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 pt-8 sm:px-5">
      <div className="max-w-[860px]">
        <h1 className="font-display text-[32px] font-semibold leading-[1.05] text-ink">Methodology</h1>
        <p className="mt-3 text-[16px] leading-relaxed text-ink-2">
          Binwise replays a pool minute by minute through Meteora&apos;s own bin and fee maths. The fee <em>rate</em> it computes matches Meteora&apos;s reported pool fees within
          10% on {closePools} of {pools.length} pools checked. Its biggest error is the <em>share</em> of those fees a position earns: against {cal.n} real, closed episodes
          the median miss is {signed(cal.biasPct)}, and its direction depends on the bin step
          {narrow.n && wide.n ? ` (${signed(narrow.biasPct)} on bin steps up to 20, ${signed(wide.biasPct)} on 50 and wider)` : ""}. Every number below comes from saved
          runs on real pools and real wallets.
        </p>
      </div>

      <dl className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line md:grid-cols-4">
        {[
          ["Fee rate vs Meteora", Number.isFinite(medianRateErr) ? `${medianRateErr.toFixed(0)}%` : "–", `median error across ${pools.length} pools, model only`],
          ["Episodes compared", String(cal.n), `${walletsUsed} wallets, real claimed fees`],
          ["Fee share bias", signed(cal.biasPct), `median; ${(cal.within50 * 100).toFixed(0)}% of episodes within ±50%`],
          ["Implied liquidity spread", implied ? `±${implied} bins` : "–", `vs the ±${spreadBins} default`],
        ].map(([k, v, sub]) => (
          <div key={k} className="bg-surface-1 px-4 py-4">
            <dt className="text-[13px] text-ink-3">{k}</dt>
            <dd className="num font-display mt-1.5 text-[26px] font-semibold leading-none text-ink">{v}</dd>
            <dd className="mt-1.5 text-[13px] text-ink-3">{sub}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-10 grid gap-10 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav className="hidden lg:block" aria-label="On this page">
          <ol className="sticky top-24 space-y-1 border-l border-line text-[14px]">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="-ml-px block border-l border-transparent py-1 pl-3 text-ink-2 hover:border-ink-3 hover:text-ink">
                  {label}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="min-w-0 space-y-14 text-[16px] leading-relaxed text-ink-2">
          <section className="max-w-[860px] space-y-4">
            <H2 id="replay">Each minute is walked bin by bin through Meteora&apos;s maths</H2>
            <p>
              Coingecko serves one-minute OHLCV candles for the pool. Each candle becomes a path through bins: up candles go open → low → high → close, down candles
              open → high → low → close (switchable). Every bin crossed is visited in order, and the candle&apos;s volume is shared across the visits by distance travelled.
              Coingecko&apos;s volume is then rescaled per UTC day to Meteora&apos;s reported volume for that pool.
            </p>
            <Formula>{`price(bin)       = (1 + binStep / 10_000) ^ binId × 10^(decimalsX − decimalsY)      quote per base
base fee rate    = baseFactor × binStep × 10 × 10^powerFactor / 1e9
variable fee     = ceil(variableFeeControl × (volatilityAccumulator × binStep)² / 1e11) / 1e9
total fee rate   = min(base + variable, 10%)
your fee in bin  = fee × (1 − protocol share) × yourLiquidity / (yourLiquidity + otherLiquidity)`}</Formula>
            <p>
              The volatility accumulator follows the on-chain program: it grows with each bin crossed, its reference decays after the filter period and resets after the
              decay period, and its timestamp only moves when the active bin changes (checked against live mainnet accounts). Liquidity shapes match the SDK&apos;s spot,
              curve and bid-ask deposits. Bins below the price hold the quote token, bins above hold the base token, and the active bin holds both in proportion to where
              the price sits inside it.
            </p>
            <p>
              PnL is split exactly: <span className="text-ink">net = market move + impermanent loss + fees − rebalance costs</span>. Market move is what holding the
              initial tokens would have made, so impermanent loss is everything the position lost or gained against that. A rebalance withdraws, swaps to the new
              range&apos;s ratio at the stated swap cost, pays the fixed transaction cost, and redeposits around the current price.
            </p>
          </section>

          <section className="space-y-4">
            <div className="max-w-[860px] space-y-4">
              <H2 id="fees">The fee rate matches Meteora on most pools, and runs high on tiny bin steps and fast tokens</H2>
              <p>
                With no calibration, the model&apos;s total fees per unit of volume are compared with what Meteora reports for the same full UTC days
                {feeCheck ? ` (${shortDate(feeCheck.from)} to ${shortDate(feeCheck.to - 86400)})` : ""}. Where the variable fee is small the two agree within a few percent.
                On bin steps of 2 and 4, and on a fast-moving token like STONK, the model runs high. Those pools are dominated by the variable fee, and their
                variable-fee parameters aren&apos;t in Meteora&apos;s API, so a bin-step preset stands in. That is why backtests default to <span className="text-ink">calibrated</span>{" "}
                fees: each day&apos;s rate is scaled to Meteora&apos;s actual fees for the pool, which removes this error by construction.
              </p>
            </div>
            <div className="overflow-x-auto rounded-md border border-line bg-surface-1">
              <table className="w-full min-w-[640px] border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-line text-left text-ink-3">
                    <th className="py-2.5 pl-4 pr-3 font-medium">Pool</th>
                    <th className="px-3 py-2.5 text-right font-medium">Bin step</th>
                    <th className="px-3 py-2.5 text-right font-medium">Base fee</th>
                    <th className="px-3 py-2.5 text-right font-medium">Model fee rate</th>
                    <th className="px-3 py-2.5 text-right font-medium">Meteora fee rate</th>
                    <th className="px-3 py-2.5 font-medium">Model error</th>
                  </tr>
                </thead>
                <tbody>
                  {pools.map((p, i) => {
                    const e = rateErr[i]!;
                    return (
                      <tr key={p.address} className="border-b border-line last:border-0">
                        <td className="py-2 pl-4 pr-3">
                          <Link href={`/pool/${p.address}`} className="text-ink hover:text-accent">
                            {p.name}
                          </Link>{" "}
                          <span className="num text-ink-3">{shortAddress(p.address)}</span>
                        </td>
                        <td className="num px-3 py-2 text-right">{p.binStep}</td>
                        <td className="num px-3 py-2 text-right">{p.baseFeePct}%</td>
                        <td className="num px-3 py-2 text-right text-ink">{p.simRatePct.toFixed(3)}%</td>
                        <td className="num px-3 py-2 text-right text-ink">{p.meteoraRatePct.toFixed(3)}%</td>
                        <td className="px-3 py-2">
                          <span className="flex items-center gap-2">
                            <span className="relative h-2 w-[140px] bg-surface-3">
                              <span className="absolute inset-y-0 left-0 bg-accent-strong" style={{ width: `${Math.min(100, (Math.abs(e) / 130) * 100)}%` }} />
                            </span>
                            <span className="num w-14 text-ink">{signed(e, 1)}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-4">
            <div className="max-w-[860px] space-y-4">
              <H2 id="wallets">Against real wallets, the fee share misses, and the bin step sets the direction</H2>
              <p>
                The calibration report replays real, closed liquidity: the same pool, the exact bins, the exact minutes and the deposited amounts, taken from
                Meteora&apos;s position history. Each &ldquo;episode&rdquo; is one deposit through the withdrawal that emptied it. Its simulated fees are compared with the
                claim_fee events Meteora recorded. These runs use calibrated fee rates, so what remains is the error in the fee <em>share</em>.
              </p>
              <p>
                The share depends on how much of other LPs&apos; liquidity sits in the bins the price crosses. Meteora doesn&apos;t publish per-bin liquidity history, so the
                default spreads the pool&apos;s TVL evenly over ±{spreadBins} bins. A fixed number of bins is a very different price width from pool to pool: ±{spreadBins}{" "}
                bins is about ±{((1.001 ** spreadBins - 1) * 100 * 10).toFixed(0)}% at bin step 10 and about ±{((1.01 ** spreadBins - 1) * 100).toFixed(0)}% at bin step 100.
                On narrow-step pools real liquidity near the price is thicker in the model than in the market, so it understates; on wide-step memecoin pools the
                even spread puts too little liquidity next to the price, so it overstates.
                {implied ? ` Across every episode the median miss disappears at about ±${implied} bins.` : ""} Use the backtest&apos;s &ldquo;Other LPs&apos;
                liquidity&rdquo; control to move between the two, and read fee figures on unusual bin steps with that in mind.
              </p>
              <p className="text-[14px] text-ink-3">
                Wallets: {usedReports.map((r) => shortAddress(r.wallet)).join(", ")}
                {reports.length > usedReports.length ? ` (${reports.length - usedReports.length} more had no closed episodes with fees in the window)` : ""}. They were found by sampling liquidity transactions on busy DLMM pools, and every one is
                a public mainnet address. Run your own on the{" "}
                <Link href="/calibrate" className="text-accent hover:underline">
                  calibration page
                </Link>
                , or with <code className="text-ink">pnpm calibrate &lt;wallet&gt;</code>.
              </p>
            </div>
            {rows.length ? (
              <div className="max-w-[860px] overflow-x-auto rounded-md border border-line bg-surface-1">
                <table className="w-full min-w-[600px] border-collapse text-[14px]">
                  <thead>
                    <tr className="border-b border-line text-left text-[13px] text-ink-3">
                      <th className="py-2.5 pl-4 pr-3 font-medium">Bin step</th>
                      <th className="px-3 py-2.5 text-right font-medium">Episodes</th>
                      <th className="px-3 py-2.5 text-right font-medium">Median miss</th>
                      <th className="px-3 py-2.5 text-right font-medium">Within ±50%</th>
                      <th className="py-2.5 pl-3 pr-4 font-medium">Pools</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stepRows.map((b) => (
                      <tr key={b.label} className="border-b border-line last:border-0">
                        <td className="num py-2.5 pl-4 pr-3 text-ink">{b.label}</td>
                        <td className="num px-3 py-2.5 text-right text-ink-2">{b.stats.n}</td>
                        <td className="num px-3 py-2.5 text-right text-ink">{b.stats.n ? signed(b.stats.biasPct) : "–"}</td>
                        <td className="num px-3 py-2.5 text-right text-ink-2">{b.stats.n ? `${(b.stats.within50 * 100).toFixed(0)}%` : "–"}</td>
                        <td className="py-2.5 pl-3 pr-4 text-[13px] text-ink-3">{b.pools.join(", ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {rows.length ? (
              <CalibrationReportView rows={rows} skipped={skipped} spreadBins={spreadBins} impliedSpreadBins={implied} showWallet />
            ) : (
              <p className="rounded-md border border-line bg-surface-1 p-5 text-[14px]">No saved calibration runs yet.</p>
            )}
          </section>

          <section className="max-w-[860px] space-y-4">
            <H2 id="survivorship">The survivorship check picks pools before knowing which survived</H2>
            <p>
              A backtest run across today&apos;s pool list only sees pools that are still trading. The ones that rugged or emptied are gone, and they are exactly the
              pools where a liquidity strategy lost the most. The survivorship check fixes the cohort first and looks at the outcome after:
            </p>
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Coingecko&apos;s onchain pool filter lists every Meteora pool quoted in the same token and created in a window (2–6 weeks, 1–3 months or 3–6 months
                ago), whether or not it still trades. The sample is spread evenly over creation time, not the newest or biggest.
              </li>
              <li>Meteora&apos;s API confirms each pool is DLMM (anything else is skipped and counted) and gives its fee parameters.</li>
              <li>
                Each pool&apos;s first 7 days, starting an hour after creation, are replayed minute by minute with the chosen strategy. Today&apos;s TVL says nothing about
                launch-week liquidity, so every pool uses the same assumption: your liquidity is a fixed share of the active bin.
              </li>
              <li>
                Only then is each pool labelled: &ldquo;alive&rdquo; means TVL of at least $10k and 24h volume of at least $1k today. The page compares the median return of
                the whole cohort with the survivors alone. The gap is how much a survivors-only backtest would have flattered the strategy.
              </li>
            </ol>
            <p className="text-[14px] text-ink-3">
              Pools Coingecko never indexed with minute candles can&apos;t be replayed and are listed as such rather than dropped silently.
            </p>
          </section>

          <section className="space-y-4">
            <H2 id="assumptions">Every assumption is a control on the backtest</H2>
            <div className="overflow-x-auto rounded-md border border-line bg-surface-1">
              <table className="w-full min-w-[720px] border-collapse text-[14px]">
                <thead>
                  <tr className="border-b border-line text-left text-[13px] text-ink-3">
                    <th className="py-2.5 pl-4 pr-3 font-medium">Assumption</th>
                    <th className="px-3 py-2.5 font-medium">Default</th>
                    <th className="px-3 py-2.5 font-medium">Why</th>
                  </tr>
                </thead>
                <tbody className="align-top">
                  {[
                    ["Other LPs' liquidity", `Pool TVL spread over ±${spreadBins} bins, or your share of the active bin`, "Per-bin liquidity history isn't published. The biggest source of error (see above)."],
                    ["Fee level", "Calibrated to Meteora's daily fees", "Variable-fee parameters aren't in Meteora's API; calibration removes the preset error."],
                    ["Intra-minute path", "By candle direction", "OHLC candles don't say whether the high or the low came first."],
                    ["Swap cost per rebalance", "10 bps of the amount swapped", "Covers the swap fee and slippage of moving to the new range's ratio."],
                    ["Fixed cost per rebalance", "$0.05", "Transaction fees and priority fees; position rent is refunded on close."],
                    ["Liquidity shape in calibration", "Spot", "The API records bins and amounts, not the shape."],
                  ].map(([a, d, w]) => (
                    <tr key={a} className="border-b border-line last:border-0">
                      <td className="py-2.5 pl-4 pr-3 text-ink">{a}</td>
                      <td className="px-3 py-2.5">{d}</td>
                      <td className="px-3 py-2.5 text-ink-3">{w}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-4">
            <div className="max-w-[860px] space-y-3">
              <H2 id="presets">Variable-fee parameters come from 300 on-chain pools</H2>
              <p>
                Meteora&apos;s API gives the bin step, base fee and protocol share but not the variable-fee parameters. They were read straight from the LbPair accounts of
                the 300 busiest DLMM pools (scripts/research-fee-params.ts). Within a bin step nearly every pool uses the same values, and the most common set is used. A
                pool can still differ; results say when a preset was used.
              </p>
            </div>
            <div className="overflow-x-auto rounded-md border border-line bg-surface-1">
              <table className="w-full min-w-[640px] border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-line text-left text-ink-3">
                    <th className="py-2.5 pl-4 pr-3 font-medium">Bin steps</th>
                    <th className="px-3 py-2.5 text-right font-medium">Variable fee control</th>
                    <th className="px-3 py-2.5 text-right font-medium">Max volatility acc.</th>
                    <th className="px-3 py-2.5 text-right font-medium">Filter period</th>
                    <th className="px-3 py-2.5 text-right font-medium">Decay period</th>
                    <th className="py-2.5 pl-3 pr-4 text-right font-medium">Reduction</th>
                  </tr>
                </thead>
                <tbody>
                  {[...presetGroups.entries()].map(([k, steps]) => {
                    const p = JSON.parse(k) as (typeof VARIABLE_FEE_PRESETS)[number];
                    return (
                      <tr key={k} className="border-b border-line last:border-0">
                        <td className="num py-2 pl-4 pr-3 text-ink">{steps.join(", ")}</td>
                        <td className="num px-3 py-2 text-right">{p.variableFeeControl.toLocaleString()}</td>
                        <td className="num px-3 py-2 text-right">{p.maxVolatilityAccumulator.toLocaleString()}</td>
                        <td className="num px-3 py-2 text-right">{p.filterPeriod}s</td>
                        <td className="num px-3 py-2 text-right">{p.decayPeriod}s</td>
                        <td className="num py-2 pl-3 pr-4 text-right">{p.reductionFactor / 100}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="max-w-[860px] space-y-3">
            <H2 id="limits">Some things aren&apos;t modelled, and they all cut both ways</H2>
            <ul className="list-disc space-y-2 pl-5">
              <li>Fees are not compounded back into the position, matching how Meteora accrues them until claimed.</li>
              <li>The entry swap to the starting token ratio is free; only rebalances pay the swap cost.</li>
              <li>Farm rewards, MEV and slippage beyond the swap-cost assumption are left out.</li>
              <li>Volume inside a minute is spread by price distance. Real trades cluster, so very short positions are the least reliable.</li>
              <li>Other LPs&apos; liquidity is held constant over the run, although it moves with the price and over time in reality.</li>
              <li>Survivorship: the pool list shows live pools only. The survivorship check tab on every pool replays a cohort chosen by creation date, dead pools included, and compares survivors with the rest.</li>
            </ul>
          </section>

          <section className="max-w-[860px] space-y-3">
            <H2 id="sources">Data sources</H2>
            <p>
              On-chain market data is from{" "}
              <a className="text-accent hover:underline" href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">
                GeckoTerminal
              </a>{" "}
              via the Coingecko API: pool details and token logos, one-minute and hourly OHLCV with volume, pool search and the onchain megafilter of Meteora pools. Pool
              parameters, daily volume and fees, wallet portfolios, position PnL and position event history are from Meteora&apos;s public DLMM API. Solana RPC is used only
              to open a position. Closed OHLCV pages are cached permanently, and a fixture snapshot lets the two demo pools run with no API key.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
