import type { SimResult } from "@binwise/engine";
import { usd } from "@/lib/format";
import { Card } from "./ui";

/**
 * Net PnL decomposition: net = market move + impermanent loss + fees − rebalance costs (exact identity).
 * Diverging encoding from a zero axis: gains right in the gain hue, losses left in the loss hue, signed labels.
 */
export function PnlBreakdown({ result }: { result: SimResult }) {
  const p = result.pnl;
  const rows = [
    { label: "Market move", help: "What holding the starting tokens would have made", v: p.marketMoveUsd },
    { label: "Impermanent loss", help: "LP position vs holding, before fees and costs", v: p.ilUsd },
    { label: "Fees earned", help: "Your share of swap fees, valued at the end", v: p.feesUsd },
    { label: "Rebalance costs", help: "Swap cost and fixed cost of every recenter", v: -p.rebalanceCostUsd },
  ];
  const max = Math.max(...rows.map((r) => Math.abs(r.v)), Math.abs(p.netUsd), 1e-9);

  // A render helper, not a component: defined per render, so it must not be used as <Bar />.
  const bar = (v: number) => {
    const w = (Math.abs(v) / max) * 50;
    return (
      <div className="relative h-5 flex-1">
        <div className="absolute inset-y-0 left-1/2 w-px bg-line-strong" aria-hidden />
        {v !== 0 ? (
          <div
            className="absolute top-1/2 h-2.5 -translate-y-1/2"
            style={{
              width: `${w}%`,
              left: v >= 0 ? "50%" : `${50 - w}%`,
              background: v >= 0 ? "var(--gain)" : "var(--loss)",
              borderRadius: v >= 0 ? "0 4px 4px 0" : "4px 0 0 4px",
            }}
          />
        ) : null}
      </div>
    );
  };

  return (
    <Card title="Where the PnL came from" subtitle={`Net = market move + impermanent loss + fees − costs, on a ${usd(result.depositUsd, { digits: 0 })} deposit`}>
      <div className="space-y-2.5">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center gap-4" title={r.help}>
            <span className="w-36 shrink-0 text-[13px] text-ink-2">{r.label}</span>
            {bar(r.v)}
            <span className="num w-24 shrink-0 text-right text-[13px] font-medium">{usd(r.v, { sign: true })}</span>
          </div>
        ))}
        <div className="flex items-center gap-4 border-t border-line pt-3">
          <span className="w-36 shrink-0 text-[13px] font-semibold">Net PnL</span>
          {bar(p.netUsd)}
          <span className="num w-24 shrink-0 text-right text-[14px] font-semibold">{usd(p.netUsd, { sign: true })}</span>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-sm border border-line bg-line text-[12px]">
        {[
          { k: "Final value", v: result.finalValueUsd },
          { k: "If held tokens", v: result.hodlValueUsd },
          { k: "If held quote", v: result.quoteOnlyValueUsd },
        ].map((x) => (
          <div key={x.k} className="bg-bg px-3 py-2">
            <div className="text-ink-3">{x.k}</div>
            <div className="num mt-0.5 font-medium">{usd(x.v)}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}
