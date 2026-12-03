"use client";

import Link from "next/link";
import { price as fmtPrice, shortAddress, usd } from "@/lib/format";
import { PERIODS, type Period } from "@/lib/pool-data";
import type { BacktestPayload } from "@/lib/types";
import { TokenPair } from "./token-pair";
import { Badge, Segmented } from "./ui";

export function PoolHeader({
  address,
  payload,
  days,
  setDays,
  tab,
  status,
  query = "",
  failed = false,
}: {
  failed?: boolean;
  address: string;
  payload: BacktestPayload | null;
  days: Period;
  setDays: (d: Period) => void;
  tab: "backtest" | "grid" | "cohort";
  status?: React.ReactNode;
  query?: string;
}) {
  const card = payload?.card;
  const demo = payload?.mode === "demo";
  const tabs = [
    { key: "backtest", label: "Backtest", href: `/pool/${address}${query ? `?${query}` : ""}` },
    { key: "grid", label: "Strategy grid", href: `/pool/${address}/grid` },
    { key: "cohort", label: "Survivorship check", href: `/pool/${address}/cohort${query ? `?${query}` : ""}` },
  ] as const;
  return (
    <div className="border-b border-line">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4 pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" className="grid size-8 place-items-center rounded-xs text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Back to pools">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
              <path d="M9 2.5 4.5 7 9 11.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </Link>
          {card ? <TokenPair x={card.symbolX} y={card.symbolY} logoX={card.logoX} logoY={card.logoY} size="lg" /> : failed ? null : <div className="skeleton size-[30px] rounded-full" />}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-[24px] font-semibold leading-none">{card?.name ?? (failed ? "Pool unavailable" : "Loading pool…")}</h1>
              {card ? <Badge>Bin step {card.binStep}</Badge> : null}
              {card ? <Badge>{card.baseFeePct}% base fee</Badge> : null}
              {demo ? <Badge tone="warning">Demo snapshot {payload?.meta.snapshotAt?.slice(0, 10)}</Badge> : payload ? <Badge tone="accent">Live</Badge> : null}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[13px] text-ink-3">
              <span className="num">{shortAddress(address)}</span>
              <a className="hover:text-ink-2" href={`https://app.meteora.ag/dlmm/${address}`} target="_blank" rel="noreferrer">
                Meteora ↗
              </a>
              <a className="hover:text-ink-2" href={`https://www.geckoterminal.com/solana/pools/${address}`} target="_blank" rel="noreferrer">
                GeckoTerminal ↗
              </a>
              <a className="hover:text-ink-2" href={`https://solscan.io/account/${address}`} target="_blank" rel="noreferrer">
                Solscan ↗
              </a>
            </div>
          </div>
        </div>
        {card ? (
          <dl className="flex flex-wrap gap-x-7 gap-y-2 text-[13px]">
            {[
              ["Price", `${fmtPrice(card.priceNow)} ${card.symbolY}`],
              ["TVL", usd(card.tvlUsd, { compact: true })],
              ["Volume 24h", usd(card.volume24hUsd, { compact: true })],
              ["LP fees 24h", usd(card.fees24hUsd, { compact: true })],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-ink-3">{k}</dt>
                <dd className="num mt-0.5 text-[15px] font-medium text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <nav className="-mb-px flex text-[14px]" aria-label="Pool views">
          {tabs.map((t) => (
            <Link
              key={t.key}
              href={t.href}
              aria-current={tab === t.key ? "page" : undefined}
              className={`border-b-2 px-3 pb-2.5 pt-1 transition-colors ${tab === t.key ? "border-accent-strong text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <div className="mb-2 ml-auto flex items-center gap-3">
          {status ? <span className="num text-[13px] text-ink-3">{status}</span> : null}
          {tab === "cohort" ? null : <div className="w-[180px]" title={demo ? "Demo pools use a fixed 7-day snapshot" : "Backtest window"}>
            <Segmented ariaLabel="Backtest window" value={days} onChange={(v) => !demo && setDays(v)} options={PERIODS.map((p) => ({ value: p, label: `${p}D` }))} />
          </div>}
        </div>
      </div>
    </div>
  );
}

export function LoadingState({ step, days, steps }: { step: number; days: number; steps: string[] }) {
  return (
    <div className="space-y-4">
      <div className="rounded-md border border-line bg-surface-1 p-5">
        <div className="text-[15px] font-semibold">Building a {days}-day minute-by-minute replay</div>
        <p className="mt-1 max-w-[70ch] text-[13px] text-ink-3">
          The first load of a pool can take up to about 30 seconds while Coingecko serves {(days * 1440).toLocaleString()} minute candles. Closed pages are cached
          for good, so the next load is instant.
        </p>
        <ol className="mt-4 space-y-2">
          {steps.map((s, i) => (
            <li key={s} className="flex items-center gap-3 text-[13px]">
              {i < step ? (
                <span className="grid size-4 place-items-center rounded-full bg-accent-strong text-white" aria-hidden>
                  <svg width="9" height="9" viewBox="0 0 10 10">
                    <path d="m2 5 2 2 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" />
                  </svg>
                </span>
              ) : i === step ? (
                <span className="size-4 animate-spin rounded-full border-2 border-accent-strong border-t-transparent" aria-hidden />
              ) : (
                <span className="size-4 rounded-full border border-line-strong" aria-hidden />
              )}
              <span className={i <= step ? "text-ink" : "text-ink-3"}>{s}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="skeleton h-[92px] w-full" />
      <div className="skeleton h-[360px] w-full" />
    </div>
  );
}
