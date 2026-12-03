"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { pct, shortAddress, usd } from "@/lib/format";
import type { PairGroup, PoolCard } from "@/lib/types";
import { PoolSearch } from "./pool-search";
import { TokenPair } from "./token-pair";
import { Segmented } from "./ui";

type SortKey = "volume" | "tvl" | "yield";
type Expanded = { status: "loading" | "done" | "error"; pools: PoolCard[]; error?: string };

const feeTvl = (fees: number, tvl: number) => (tvl > 0 ? (fees / tvl) * 100 : 0);
const sortVal = (k: SortKey, x: { volume24hUsd: number; tvlUsd: number; fees24hUsd: number }) =>
  k === "volume" ? x.volume24hUsd : k === "tvl" ? x.tvlUsd : feeTvl(x.fees24hUsd, x.tvlUsd);

function totals(pools: PoolCard[]) {
  return pools.reduce((a, p) => ({ tvlUsd: a.tvlUsd + p.tvlUsd, volume24hUsd: a.volume24hUsd + p.volume24hUsd, fees24hUsd: a.fees24hUsd + p.fees24hUsd }), {
    tvlUsd: 0,
    volume24hUsd: 0,
    fees24hUsd: 0,
  });
}

export function PoolExplorer() {
  const [groups, setGroups] = useState<PairGroup[] | null>(null);
  const [mode, setMode] = useState<"live" | "demo">("live");
  const [warning, setWarning] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("volume");
  const [open, setOpen] = useState<Record<string, Expanded>>({});

  useEffect(() => {
    fetch("/api/pools/featured")
      .then((r) => r.json())
      .then((j) => {
        setGroups(j.groups ?? []);
        setMode(j.mode);
        if (j.warning) setWarning(j.warning);
        // The first pair opens so the bin-step tiers are visible without a click.
        const first = (j.groups ?? [])[0] as PairGroup | undefined;
        if (first) expand(first, j.mode);
      })
      .catch((e) => setWarning(String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggle(g: PairGroup) {
    if (open[g.key]) {
      setOpen((prev) => {
        const { [g.key]: _, ...rest } = prev;
        return rest;
      });
    } else expand(g, mode);
  }

  function expand(g: PairGroup, m: "live" | "demo") {
    setOpen((prev) => (prev[g.key] ? prev : { ...prev, [g.key]: { status: m === "live" ? "loading" : "done", pools: g.pools } }));
    if (m !== "live") return;
    fetch(`/api/pools/pair?a=${g.mintX}&b=${g.mintY}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
        const known = new Set((j.pools as PoolCard[]).map((p) => p.address));
        // Keep demo pools (fixtures) even if they fall below the TVL floor.
        const pools = [...(j.pools as PoolCard[]).map((p) => ({ ...p, demo: g.pools.find((q) => q.address === p.address)?.demo })), ...g.pools.filter((p) => !known.has(p.address))];
        setOpen((prev) => (prev[g.key] ? { ...prev, [g.key]: { status: "done", pools } } : prev));
      })
      .catch((e) => setOpen((prev) => (prev[g.key] ? { ...prev, [g.key]: { status: "error", pools: g.pools, error: (e as Error).message } } : prev)));
  }

  const rows = useMemo(() => {
    if (!groups) return null;
    return groups
      .map((g) => {
        const ex = open[g.key];
        const pools = ex && ex.status === "done" ? ex.pools : g.pools;
        return { g, pools, ...totals(pools) };
      })
      .sort((a, b) => sortVal(sort, b) - sortVal(sort, a));
  }, [groups, open, sort]);

  const market = useMemo(() => (groups ? totals(groups.flatMap((g) => g.pools)) : null), [groups]);

  return (
    <div className="mx-auto max-w-[1440px] px-4 pt-8 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="max-w-[640px]">
          <h1 className="font-display text-[32px] font-semibold leading-[1.05] text-ink">Meteora DLMM pools</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
            Open a pool to replay up to 30 days of its history, minute by minute, with your own range, liquidity shape and rebalance rule.
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-x-8 text-[13px]">
          {[
            ["Listed TVL", market ? usd(market.tvlUsd, { compact: true }) : null],
            ["Volume 24h", market ? usd(market.volume24hUsd, { compact: true }) : null],
            ["LP fees 24h", market ? usd(market.fees24hUsd, { compact: true }) : null],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-ink-3">{k}</dt>
              <dd className="num font-display mt-1 text-[22px] font-semibold leading-none text-ink">{v ?? <span className="skeleton inline-block h-[22px] w-16" />}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-7 flex flex-wrap items-center gap-3">
        <div className="min-w-[260px] flex-1">
          <PoolSearch />
        </div>
        <div className="w-full sm:w-[300px]">
          <Segmented
            ariaLabel="Sort pairs by"
            value={sort}
            onChange={setSort}
            options={[
              { value: "volume", label: "Volume" },
              { value: "tvl", label: "TVL" },
              { value: "yield", label: "Fees / TVL", title: "24h LP fees as a share of TVL" },
            ]}
          />
        </div>
      </div>

      {mode === "demo" ? (
        <p className="mt-4 rounded-sm border border-warning/30 bg-warning/[0.06] px-3 py-2 text-[13px] text-ink-2">
          <span className="font-medium text-warning">Offline demo.</span> No COINGECKO_API_KEY is set, so only the two bundled pools are listed, with a fixed 7-day
          snapshot. Add a key to list every Meteora DLMM pool.
        </p>
      ) : null}
      {warning ? <p className="mt-3 text-[13px] text-loss">{warning}</p> : null}

      <div className="mt-4 overflow-x-auto rounded-md border border-line bg-surface-1">
        <table className="w-full min-w-[720px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-ink-3">
              <th className="py-2.5 pl-4 pr-3 font-medium">Pair</th>
              <th className="hidden px-3 py-2.5 font-medium lg:table-cell">Bin steps</th>
              <th className="px-3 py-2.5 text-right font-medium">TVL</th>
              <th className="px-3 py-2.5 text-right font-medium">Volume 24h</th>
              <th className="hidden px-3 py-2.5 text-right font-medium md:table-cell">LP fees 24h</th>
              <th className="px-3 py-2.5 text-right font-medium" title="24h LP fees divided by TVL">
                Fees / TVL
              </th>
              <th className="w-[120px] py-2.5 pl-3 pr-4">
                <span className="sr-only">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows === null
              ? Array.from({ length: 8 }, (_, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    <td colSpan={7} className="px-4 py-3">
                      <div className="skeleton h-6 w-full" />
                    </td>
                  </tr>
                ))
              : rows.map(({ g, pools, tvlUsd, volume24hUsd, fees24hUsd }) => {
                  const ex = open[g.key];
                  const steps = [...new Set(pools.map((p) => p.binStep))].sort((a, b) => a - b);
                  const top = [...pools].sort((a, b) => b.volume24hUsd - a.volume24hUsd)[0]!;
                  return (
                    <Fragment key={g.key}>
                      <tr className={`border-b border-line transition-colors hover:bg-surface-2 ${ex ? "bg-surface-2" : ""}`}>
                        <td className="py-0 pl-2 pr-3">
                          <button
                            type="button"
                            onClick={() => toggle(g)}
                            aria-expanded={Boolean(ex)}
                            className="flex min-h-[48px] w-full items-center gap-3 rounded-sm px-2 text-left"
                          >
                            <svg width="12" height="12" viewBox="0 0 12 12" className={`shrink-0 text-ink-3 transition-transform ${ex ? "rotate-90" : ""}`} aria-hidden>
                              <path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                            </svg>
                            <TokenPair x={g.symbolX} y={g.symbolY} logoX={g.logoX} logoY={g.logoY} />
                            <span className="min-w-0">
                              <span className="block truncate font-medium text-ink">
                                {g.symbolX}
                                <span className="text-ink-3">-</span>
                                {g.symbolY}
                              </span>
                              <span className="block text-[12px] text-ink-3">
                                {pools.length} {pools.length === 1 ? "pool" : "pools"}
                                {g.demo ? <span className="ml-1.5 text-accent">· runs offline</span> : null}
                              </span>
                            </span>
                          </button>
                        </td>
                        <td className="hidden px-3 lg:table-cell">
                          <span className="flex flex-wrap gap-1">
                            {steps.slice(0, 6).map((s) => (
                              <span key={s} className="num rounded-xs bg-surface-3 px-1.5 text-[12px] leading-5 text-ink-2">
                                {s}
                              </span>
                            ))}
                            {steps.length > 6 ? <span className="text-[12px] leading-5 text-ink-3">+{steps.length - 6}</span> : null}
                          </span>
                        </td>
                        <td className="num whitespace-nowrap px-3 text-right text-ink">{usd(tvlUsd, { compact: true })}</td>
                        <td className="num whitespace-nowrap px-3 text-right text-ink">{usd(volume24hUsd, { compact: true })}</td>
                        <td className="num hidden whitespace-nowrap px-3 text-right text-ink-2 md:table-cell">{usd(fees24hUsd, { compact: true })}</td>
                        <td className="num whitespace-nowrap px-3 text-right text-ink-2">{tvlUsd > 0 ? pct(feeTvl(fees24hUsd, tvlUsd)) : "–"}</td>
                        <td className="py-2 pl-3 pr-4 text-right">
                          <Link
                            href={`/pool/${top.address}`}
                            className="inline-flex h-8 items-center whitespace-nowrap rounded-xs px-2 text-[13px] text-ink-2 hover:text-ink"
                            title={`Backtest the busiest ${g.symbolX}-${g.symbolY} pool (bin step ${top.binStep})`}
                          >
                            Top pool →
                          </Link>
                        </td>
                      </tr>
                      {ex ? <PairTiers g={g} ex={ex} volume={volume24hUsd} /> : null}
                    </Fragment>
                  );
                })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[13px] text-ink-3">
        A pair can run in many pools, one per bin step and base fee. Wider bin steps suit volatile pairs; the base fee is what every swap pays before the
        volatility fee. Expanded rows list pools with at least $500 TVL.
      </p>
    </div>
  );
}

function PairTiers({ g, ex, volume }: { g: PairGroup; ex: Expanded; volume: number }) {
  const pools = [...ex.pools].sort((a, b) => b.tvlUsd - a.tvlUsd);
  return (
    <>
      <tr className="border-b border-line bg-bg/50 text-[12px] text-ink-3">
        <td className="py-1.5 pl-[52px] pr-3">Pool</td>
        <td className="hidden px-3 py-1.5 lg:table-cell">Share of pair volume</td>
        <td colSpan={5} className="px-4 py-1.5 text-right">
          {ex.status === "loading" ? "Loading every bin step and fee tier…" : ex.status === "error" ? `Couldn't load all tiers: ${ex.error}` : null}
        </td>
      </tr>
      {pools.map((p) => {
        const share = volume > 0 ? p.volume24hUsd / volume : 0;
        return (
          <tr key={p.address} className="group border-b border-line bg-bg/50 hover:bg-surface-2">
            <td className="py-2 pl-[52px] pr-3">
              <Link href={`/pool/${p.address}`} className="flex flex-wrap items-baseline gap-x-2">
                <span className="num font-medium text-ink">Bin step {p.binStep}</span>
                <span className="num text-ink-2">{p.baseFeePct}% fee</span>
                <span className="num text-[12px] text-ink-3">{shortAddress(p.address)}</span>
                {p.demo ? <span className="text-[12px] text-accent">offline demo</span> : null}
              </Link>
            </td>
            <td className="hidden px-3 lg:table-cell">
              <span className="flex items-center gap-2">
                <span className="h-1.5 w-[120px] bg-surface-3">
                  <span className="block h-full bg-accent-strong" style={{ width: `${Math.max(share > 0 ? 1.5 : 0, share * 100)}%` }} />
                </span>
                <span className="num w-10 text-[12px] text-ink-3">{share >= 0.001 ? `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%` : "–"}</span>
              </span>
            </td>
            <td className="num whitespace-nowrap px-3 text-right text-ink-2">{usd(p.tvlUsd, { compact: true })}</td>
            <td className="num whitespace-nowrap px-3 text-right text-ink-2">{usd(p.volume24hUsd, { compact: true })}</td>
            <td className="num hidden whitespace-nowrap px-3 text-right text-ink-3 md:table-cell">{usd(p.fees24hUsd, { compact: true })}</td>
            <td className="num whitespace-nowrap px-3 text-right text-ink-3">{p.tvlUsd > 0 ? pct(feeTvl(p.fees24hUsd, p.tvlUsd)) : "–"}</td>
            <td className="py-1.5 pl-3 pr-4 text-right">
              <Link
                href={`/pool/${p.address}`}
                className="inline-flex h-8 items-center rounded-xs border border-line-strong px-3 text-[13px] font-medium text-ink transition-colors group-hover:border-accent-strong group-hover:bg-accent-strong group-hover:text-white"
              >
                Backtest
              </Link>
            </td>
          </tr>
        );
      })}
    </>
  );
}
