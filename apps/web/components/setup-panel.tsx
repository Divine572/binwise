import { binIdFromPrice, binPrice, describeStrategy, rangeToBins, type PoolConfig, type Strategy } from "@binwise/engine";
import { price as fmtPrice } from "@/lib/format";
import type { PoolCard } from "@/lib/types";
import { Card } from "./ui";

/** The exact setup to open today, centred on the current price. */
export function SetupPanel({ strategy, pool, card }: { strategy: Strategy; pool: PoolConfig; card: PoolCard }) {
  const { binStep } = pool.fee;
  const active = card.priceNow > 0 ? binIdFromPrice(card.priceNow, binStep, pool.decimalsX, pool.decimalsY) : null;
  const r = active !== null ? rangeToBins(active, strategy.rangePct, binStep) : null;
  const p = (b: number) => fmtPrice(binPrice(b, binStep, pool.decimalsX, pool.decimalsY));
  const rows: [string, string][] = [
    ["Pool", `${card.name} · bin step ${binStep} · ${card.baseFeePct}% base fee`],
    ["Shape", strategy.shape === "bidask" ? "Bid-Ask" : strategy.shape[0]!.toUpperCase() + strategy.shape.slice(1)],
    ["Bin range", r ? `${r.minBin} → ${r.maxBin} (${r.maxBin - r.minBin + 1} bins), active ${active}` : "–"],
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
        <button
          type="button"
          disabled
          className="flex-1 rounded-sm bg-accent-strong/90 px-4 py-2.5 text-[13px] font-semibold text-white opacity-50"
          title="Signing the add-liquidity transaction ships with the open-position milestone (devnet first)"
        >
          Open position
        </button>
        <a
          href={`https://app.meteora.ag/dlmm/${card.address}`}
          target="_blank"
          rel="noreferrer"
          className="rounded-sm border border-line-strong px-3.5 py-2.5 text-[13px] font-medium text-ink-2 hover:text-ink"
        >
          View on Meteora ↗
        </a>
      </div>
      <p className="mt-2 text-[12px] text-ink-3">One-click open with your wallet is coming next (devnet first).</p>
    </Card>
  );
}
