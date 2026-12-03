"use client";

import { binIdFromPrice, binPrice, describeStrategy, rangeToBins, type PoolConfig, type SimResult, type Strategy } from "@binwise/engine";
import { useState } from "react";
import { price as fmtPrice } from "@/lib/format";
import type { PoolCard } from "@/lib/types";
import { OpenPositionDialog } from "./open-position-dialog";
import { Card } from "./ui";

/** The exact setup to open today, centred on the current price, with the open-position flow. */
export function SetupPanel({ strategy, pool, card, result, quoteUsd }: { strategy: Strategy; pool: PoolConfig; card: PoolCard; result: SimResult; quoteUsd: number }) {
  const [open, setOpen] = useState(false);
  const { binStep } = pool.fee;
  const active = card.priceNow > 0 ? binIdFromPrice(card.priceNow, binStep, pool.decimalsX, pool.decimalsY) : null;
  const r = active !== null ? rangeToBins(active, strategy.rangePct, binStep) : null;
  const p = (b: number) => fmtPrice(binPrice(b, binStep, pool.decimalsX, pool.decimalsY));
  const bins = r ? r.maxBin - r.minBin + 1 : 0;
  const days = Math.max(1 / 24, (result.endTime - result.startTime) / 86400);
  const rows: [string, string][] = [
    ["Pool", `${card.name} · bin step ${binStep} · ${card.baseFeePct}% base fee`],
    ["Shape", strategy.shape === "bidask" ? "Bid-Ask" : strategy.shape[0]!.toUpperCase() + strategy.shape.slice(1)],
    ["Bin range", r ? `${r.minBin} → ${r.maxBin} (${bins} bins), active ${active}` : "–"],
    ["Price range", r ? `${p(r.minBin)} – ${p(r.maxBin + 1)} ${card.symbolY}` : "–"],
    ["Rule", describeStrategy(strategy).split(", ").slice(1).join(", ")],
  ];
  return (
    <Card title="Use this setup" subtitle="The same strategy, placed around today's price">
      <dl className="space-y-2 text-[13px]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-4">
            <dt className="w-24 shrink-0 text-ink-3">{k}</dt>
            <dd className="num text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex items-center gap-3">
        <button type="button" onClick={() => setOpen(true)} className="h-10 flex-1 rounded-xs bg-accent-strong px-4 text-[14px] font-semibold text-white hover:bg-[#2a7bd6]">
          Open position
        </button>
        <a
          href={`https://app.meteora.ag/dlmm/${card.address}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-10 items-center rounded-xs border border-line-strong px-3.5 text-[13px] font-medium text-ink-2 hover:border-ink-3 hover:text-ink"
        >
          Meteora ↗
        </a>
      </div>
      <p className="mt-2 text-[12px] text-ink-3">
        {bins > 70 ? `This range needs ${Math.ceil(bins / 70)} positions of up to 70 bins; narrow it to open in one click.` : "Signs one add-liquidity transaction with your wallet. Devnet or mainnet."}
      </p>
      <OpenPositionDialog
        open={open}
        onClose={() => setOpen(false)}
        strategy={strategy}
        card={card}
        quoteUsd={quoteUsd}
        feesPerDayUsd={result.pnl.feesUsd / days}
      />
    </Card>
  );
}
