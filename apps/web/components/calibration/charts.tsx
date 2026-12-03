"use client";

import { useEffect, useRef, useState } from "react";
import { usd } from "@/lib/format";

export type FeePoint = { id: string; label: string; actual: number; sim: number };

function useWidth(min = 280) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(min, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return [ref, w] as const;
}

const decades = (lo: number, hi: number) => {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) out.push(10 ** e);
  return out;
};
const tickLabel = (v: number) => (v >= 1 ? `$${v.toLocaleString("en-US")}` : `$${Number(v.toPrecision(1))}`);

/**
 * Simulated vs actual fees per episode, both on log scales. On the diagonal the model is exact; the
 * shaded band is within ±50%. Points below the line are fees the model missed.
 */
export function FeeScatter({ points, height = 360 }: { points: FeePoint[]; height?: number }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<FeePoint | null>(null);
  const H = height;
  const M = { l: 62, r: 16, t: 14, b: 42 };
  const pos = points.flatMap((p) => [p.actual, p.sim]).filter((v) => v > 0);
  const lo = Math.max(1e-4, pos.length ? Math.min(...pos) / 1.6 : 0.01);
  const hi = pos.length ? Math.max(...pos) * 1.6 : 10;
  const L = (v: number) => Math.log10(Math.max(lo, v));
  // Rounded so server and browser render identical attributes (log10 can differ in the last digit).
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const sx = (v: number) => r2(M.l + ((L(v) - L(lo)) / (L(hi) - L(lo))) * (W - M.l - M.r));
  const sy = (v: number) => r2(M.t + ((L(hi) - L(v)) / (L(hi) - L(lo))) * (H - M.t - M.b));
  const ticks = decades(lo, hi).filter((v) => v >= lo && v <= hi);
  const band = `M${sx(lo)},${sy(lo * 1.5)} L${sx(hi / 1.5)},${sy(hi)} L${sx(hi)},${sy(hi)} L${sx(hi)},${sy(hi * 0.5)} L${sx(lo)},${sy(lo * 0.5)} Z`;
  const under = points.filter((p) => p.sim < p.actual).length;
  return (
    <div ref={ref} className="relative" style={{ height: H }}>
      <svg width={W} height={H} className="absolute inset-0" role="img" aria-label="Simulated fees against actual fees for each replayed episode">
        <defs>
          <clipPath id="fs-clip">
            <rect x={M.l} y={M.t} width={Math.max(0, W - M.l - M.r)} height={H - M.t - M.b} />
          </clipPath>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} stroke="var(--border)" strokeDasharray="2 4" />
            <line y1={M.t} y2={H - M.b} x1={sx(v)} x2={sx(v)} stroke="var(--border)" strokeDasharray="2 4" />
            <text x={M.l - 8} y={sy(v)} dy="0.32em" textAnchor="end" fontSize={12} fill="var(--text-tertiary)">
              {tickLabel(v)}
            </text>
            <text x={sx(v)} y={H - M.b + 18} textAnchor="middle" fontSize={12} fill="var(--text-tertiary)">
              {tickLabel(v)}
            </text>
          </g>
        ))}
        <g clipPath="url(#fs-clip)">
          <path d={band} fill="var(--accent-strong)" fillOpacity={0.08} />
          <line x1={sx(lo)} y1={sy(lo)} x2={sx(hi)} y2={sy(hi)} stroke="var(--text-secondary)" strokeWidth={1} />
          {points.map((p) => (
            <circle key={p.id} cx={sx(p.actual)} cy={sy(p.sim)} r={4.5} fill="var(--accent-strong)" fillOpacity={0.85} stroke="var(--surface-1)" strokeWidth={1.5} />
          ))}
        </g>
        <text x={W - M.r} y={H - 6} textAnchor="end" fontSize={12} fill="var(--text-tertiary)">
          Actual fees claimed
        </text>
        <text x={M.l + 6} y={M.t + 12} fontSize={12} fill="var(--text-tertiary)">
          Simulated fees
        </text>
        <text
          x={sx(hi / 2.2)}
          y={sy(hi / 2.2)}
          dy={-8}
          textAnchor="end"
          fontSize={12}
          fill="var(--text-secondary)"
          style={{ paintOrder: "stroke", stroke: "var(--surface-1)", strokeWidth: 4 }}
        >
          exact
        </text>
        {points.map((p) => (
          <circle key={`h${p.id}`} cx={sx(p.actual)} cy={sy(p.sim)} r={9} fill="transparent" onMouseEnter={() => setHover(p)} onMouseLeave={() => setHover(null)} />
        ))}
      </svg>
      {hover ? (
        <div
          className="pointer-events-none absolute z-10 w-[220px] rounded-sm border border-line-strong bg-surface-2 px-3 py-2 text-[13px] shadow-[0_6px_18px_rgba(0,0,0,0.4)]"
          style={{ left: Math.min(W - 230, sx(hover.actual) + 12), top: Math.max(4, sy(hover.sim) - 64) }}
        >
          <div className="font-medium text-ink">{hover.label}</div>
          <div className="num mt-1 flex justify-between">
            <span className="text-ink-2">Actual</span>
            <span>{usd(hover.actual)}</span>
          </div>
          <div className="num flex justify-between">
            <span className="text-ink-2">Simulated</span>
            <span>{usd(hover.sim)}</span>
          </div>
        </div>
      ) : null}
      <span className="sr-only">
        {under} of {points.length} episodes were simulated below the fees actually claimed.
      </span>
    </div>
  );
}

const BUCKETS = [
  { lo: -Infinity, hi: -75, label: "below −75%" },
  { lo: -75, hi: -50, label: "−75 to −50" },
  { lo: -50, hi: -25, label: "−50 to −25" },
  { lo: -25, hi: 0, label: "−25 to 0" },
  { lo: 0, hi: 25, label: "0 to +25" },
  { lo: 25, hi: 50, label: "+25 to +50" },
  { lo: 50, hi: 100, label: "+50 to +100" },
  { lo: 100, hi: Infinity, label: "above +100%" },
];

/** Signed error (simulated vs actual) as rows; the two buckets around zero are within ±25%. */
export function ErrorHistogram({ errors }: { errors: number[] }) {
  const counts = BUCKETS.map((b) => errors.filter((e) => e >= b.lo && e < b.hi).length);
  const max = Math.max(1, ...counts);
  return (
    <div className="space-y-1.5">
      {BUCKETS.map((b, i) => {
        const close = b.lo >= -25 && b.hi <= 25;
        return (
          <div key={b.label} className="grid grid-cols-[100px_minmax(0,1fr)_32px] items-center gap-3 text-[13px]">
            <span className={`num whitespace-nowrap text-right ${close ? "text-ink" : "text-ink-3"}`}>{b.label}</span>
            <span className="h-5 bg-surface-2">
              <span className={`block h-full ${close ? "bg-accent-strong" : "bg-ink-3/50"}`} style={{ width: `${(counts[i]! / max) * 100}%` }} />
            </span>
            <span className="num text-ink-2">{counts[i]}</span>
          </div>
        );
      })}
      <p className="pt-1 text-[12px] text-ink-3">Simulated minus actual, as a % of actual. Negative means the model missed fees.</p>
    </div>
  );
}
