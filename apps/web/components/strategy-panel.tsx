"use client";

import { rangeToBins, type PathAssumption, type Shape } from "@binwise/engine";
import { price as fmtPrice } from "@/lib/format";
import { Field, NumberInput, Segmented, Slider } from "./ui";
import { ShapePreview } from "./shape-preview";

export type Controls = {
  depositUsd: number;
  shape: Shape;
  rangePct: number; // percent, e.g. 5 = ±5%
  rebalanceKind: "never" | "outOfRange" | "interval";
  rebalanceMinutes: number;
  rebalanceCostBps: number;
  txCostUsd: number;
  liquidityKind: "tvl" | "activeShare";
  spreadBins: number;
  activeSharePct: number;
  calibrate: boolean;
  pathAssumption: PathAssumption;
};

export const DEFAULT_CONTROLS: Controls = {
  depositUsd: 10_000,
  shape: "spot",
  rangePct: 5,
  rebalanceKind: "outOfRange",
  rebalanceMinutes: 30,
  rebalanceCostBps: 10,
  txCostUsd: 0.05,
  liquidityKind: "tvl",
  spreadBins: 50,
  activeSharePct: 5,
  calibrate: true,
  pathAssumption: "byDirection",
};

const SHAPES: { value: Shape; label: string; help: string }[] = [
  { value: "spot", label: "Spot", help: "Even liquidity across the range" },
  { value: "curve", label: "Curve", help: "Concentrated around the entry price" },
  { value: "bidask", label: "Bid-Ask", help: "Weighted toward the range edges" },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4 border-b border-line px-5 py-5 last:border-b-0">
      <h4 className="text-[13px] font-semibold text-ink">{title}</h4>
      {children}
    </div>
  );
}

export function StrategyPanel({
  c,
  set,
  binStep,
  priceNow,
  symbolY,
}: {
  c: Controls;
  set: (patch: Partial<Controls>) => void;
  binStep: number;
  priceNow: number;
  symbolY: string;
}) {
  const bins = rangeToBins(0, c.rangePct / 100, binStep);
  const binCount = bins.maxBin - bins.minBin + 1;

  return (
    <div className="rounded-md border border-line bg-surface-1">
      <Section title="Position">
        <Field label="Deposit">
          <NumberInput ariaLabel="Deposit in USD" prefix="$" value={c.depositUsd} step={500} min={1} onChange={(v) => set({ depositUsd: v })} />
        </Field>
        <Field label="Liquidity shape">
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Liquidity shape">
            {SHAPES.map((s) => (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={c.shape === s.value}
                title={s.help}
                onClick={() => set({ shape: s.value })}
                className={`flex flex-col items-center gap-1.5 rounded-sm border px-2 py-2.5 transition-colors ${
                  c.shape === s.value ? "border-accent-strong/70 bg-accent-strong/[0.07]" : "border-line bg-bg hover:border-line-strong"
                }`}
              >
                <ShapePreview shape={s.value} active={c.shape === s.value} />
                <span className={`text-[12px] font-medium ${c.shape === s.value ? "text-ink" : "text-ink-2"}`}>{s.label}</span>
              </button>
            ))}
          </div>
        </Field>
        <Field
          label="Range around entry"
          right={`±${c.rangePct.toFixed(1)}%`}
          hint={
            <>
              {binCount} bins at bin step {binStep}
              {priceNow > 0 ? (
                <>
                  {" "}
                  · today that is {fmtPrice(priceNow * (1 - c.rangePct / 100))} – {fmtPrice(priceNow * (1 + c.rangePct / 100))} {symbolY}
                </>
              ) : null}
              {binCount > 70 ? <span className="text-warning"> · over 70 bins needs an extended position</span> : null}
            </>
          }
        >
          <Slider ariaLabel="Range percent" min={0.5} max={30} step={0.5} value={c.rangePct} onChange={(v) => set({ rangePct: v })} />
        </Field>
      </Section>

      <Section title="Rebalancing">
        <Segmented
          ariaLabel="Rebalance rule"
          value={c.rebalanceKind}
          onChange={(v) => set({ rebalanceKind: v })}
          options={[
            { value: "never", label: "Never" },
            { value: "outOfRange", label: "Out of range", title: "Recenter after price stays outside the range" },
            { value: "interval", label: "Every N", title: "Recenter on a fixed schedule" },
          ]}
        />
        {c.rebalanceKind !== "never" ? (
          <Field label={c.rebalanceKind === "outOfRange" ? "Wait before recentering" : "Recenter every"}>
            <NumberInput ariaLabel="Minutes" suffix="min" value={c.rebalanceMinutes} min={1} step={5} onChange={(v) => set({ rebalanceMinutes: v })} />
          </Field>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Swap cost">
            <NumberInput ariaLabel="Swap cost in basis points" suffix="bps" value={c.rebalanceCostBps} step={1} onChange={(v) => set({ rebalanceCostBps: v })} />
          </Field>
          <Field label="Tx cost">
            <NumberInput ariaLabel="Fixed cost per rebalance in USD" prefix="$" value={c.txCostUsd} step={0.01} onChange={(v) => set({ txCostUsd: v })} />
          </Field>
        </div>
      </Section>

      <Section title="Model assumptions">
        <Field
          label="Other LPs' liquidity"
          hint={
            c.liquidityKind === "tvl"
              ? "Pool TVL spread evenly over this many bins on each side of the price. Fewer bins = more competition for fees."
              : "Your share of the active bin's liquidity at entry. Sets how much of each bin's fees you earn."
          }
        >
          <Segmented
            ariaLabel="Liquidity assumption"
            size="sm"
            value={c.liquidityKind}
            onChange={(v) => set({ liquidityKind: v })}
            options={[
              { value: "tvl", label: "TVL spread" },
              { value: "activeShare", label: "My bin share" },
            ]}
          />
          {c.liquidityKind === "tvl" ? (
            <div className="flex items-center gap-3">
              <Slider ariaLabel="Spread bins" min={5} max={200} step={5} value={c.spreadBins} onChange={(v) => set({ spreadBins: v })} />
              <span className="num w-16 shrink-0 text-right text-[12px]">±{c.spreadBins} bins</span>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <Slider ariaLabel="Active bin share" min={0.5} max={100} step={0.5} value={c.activeSharePct} onChange={(v) => set({ activeSharePct: v })} />
              <span className="num w-16 shrink-0 text-right text-[12px]">{c.activeSharePct}%</span>
            </div>
          )}
        </Field>
        <Field
          label="Fee level"
          hint={
            c.calibrate
              ? "Daily fee rates scaled to the fees Meteora actually reported for this pool."
              : "Pure model: Meteora's base + variable fee formula on the inferred path. Overstates fees on volatile days."
          }
        >
          <Segmented
            ariaLabel="Fee model"
            size="sm"
            value={c.calibrate ? "cal" : "model"}
            onChange={(v) => set({ calibrate: v === "cal" })}
            options={[
              { value: "cal", label: "Calibrated" },
              { value: "model", label: "Model only" },
            ]}
          />
        </Field>
        <Field label="Intra-candle path" hint="Order in which each minute's high and low are assumed to happen.">
          <Segmented
            ariaLabel="Path assumption"
            size="sm"
            value={c.pathAssumption}
            onChange={(v) => set({ pathAssumption: v })}
            options={[
              { value: "byDirection", label: "By direction" },
              { value: "OLHC", label: "O→L→H→C" },
              { value: "OHLC", label: "O→H→L→C" },
            ]}
          />
        </Field>
      </Section>
    </div>
  );
}
