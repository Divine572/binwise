"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { expandGrid, type GridRow, type Rebalance, type Shape, type SimOptions, type SimResult } from "@binwise/engine";
import { pct, usd } from "@/lib/format";
import { controlsToQuery, LOAD_STEPS, toLiquidity, usePoolPayload, type Period } from "@/lib/pool-data";
import { EquityChart } from "./equity-chart";
import { BinHeatmap } from "./bin-heatmap";
import { PnlBreakdown } from "./pnl-breakdown";
import { LoadingState, PoolHeader } from "./pool-header";
import { Field, NumberInput, Segmented, Slider } from "./ui";

type RbOption = { key: string; label: string; rule: Rebalance };
const SHAPES: { value: Shape; label: string }[] = [
  { value: "spot", label: "Spot" },
  { value: "curve", label: "Curve" },
  { value: "bidask", label: "Bid-Ask" },
];
const RANGES = [1, 2, 3, 5, 8, 12, 20, 30];
const RB_OPTIONS: RbOption[] = [
  { key: "never", label: "Never", rule: { kind: "never" } },
  { key: "oor10", label: "Out of range 10m", rule: { kind: "outOfRange", afterMinutes: 10 } },
  { key: "oor60", label: "Out of range 1h", rule: { kind: "outOfRange", afterMinutes: 60 } },
  { key: "oor240", label: "Out of range 4h", rule: { kind: "outOfRange", afterMinutes: 240 } },
  { key: "int360", label: "Every 6h", rule: { kind: "interval", minutes: 360 } },
  { key: "int1440", label: "Every 24h", rule: { kind: "interval", minutes: 1440 } },
];

type Spec = {
  shapes: Shape[];
  ranges: number[];
  rbs: string[];
  depositUsd: number;
  rebalanceCostBps: number;
  txCostUsd: number;
  spreadBins: number;
  calibrate: boolean;
};
const DEFAULT_SPEC: Spec = {
  shapes: ["spot", "curve", "bidask"],
  ranges: [1, 2, 5, 8, 12, 20, 30],
  rbs: ["never", "oor10", "oor60", "int1440"],
  depositUsd: 10_000,
  rebalanceCostBps: 10,
  txCostUsd: 0.05,
  spreadBins: 50,
  calibrate: true,
};

type SortKey = "net" | "vsHodl" | "fees" | "dd" | "inRange" | "rebalances";
type Run = { rows: GridRow[]; ms: number; spec: Spec; days: Period };

const mins = (m: number) => (m % 60 === 0 ? `${m / 60}h` : `${m}m`);
const rbLabel = (r: Rebalance) => (r.kind === "never" ? "Never" : r.kind === "outOfRange" ? `${mins(r.afterMinutes)} out of range` : `Every ${mins(r.minutes)}`);
const rbPhrase = (r: Rebalance) =>
  r.kind === "never" ? "never rebalanced" : r.kind === "outOfRange" ? `recentred ${mins(r.afterMinutes)} after leaving range` : `recentred every ${mins(r.minutes)}`;
const shapeLabel = (s: Shape) => SHAPES.find((x) => x.value === s)!.label;
const rowKey = (r: GridRow) => `${r.strategy.shape}|${r.strategy.rangePct}|${JSON.stringify(r.strategy.rebalance)}`;

function toQuery(r: GridRow, spec: Spec, days: Period) {
  const rb = r.strategy.rebalance;
  return `days=${days}&` + controlsToQuery({
    shape: r.strategy.shape,
    rangePct: Math.round(r.strategy.rangePct * 1000) / 10,
    rebalanceKind: rb.kind,
    rebalanceMinutes: rb.kind === "outOfRange" ? rb.afterMinutes : rb.kind === "interval" ? rb.minutes : 30,
    rebalanceCostBps: spec.rebalanceCostBps,
    txCostUsd: spec.txCostUsd,
    depositUsd: spec.depositUsd,
    spreadBins: spec.spreadBins,
    calibrate: spec.calibrate,
  });
}

export function GridView({ params }: { params: Promise<{ address: string }> }) {
  const { address } = use(params);
  const [days, setDays] = useState<Period>("7");
  const { payload, error: loadError, loading, step } = usePoolPayload(address, days);
  const [spec, setSpec] = useState<Spec>(DEFAULT_SPEC);
  const [run, setRun] = useState<Run | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("net");
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);

  const strategies = useMemo(
    () =>
      expandGrid({
        shapes: spec.shapes,
        rangePcts: spec.ranges.map((r) => r / 100),
        rebalances: RB_OPTIONS.filter((o) => spec.rbs.includes(o.key)).map((o) => o.rule),
        rebalanceCostBps: spec.rebalanceCostBps,
        txCostUsd: spec.txCostUsd,
        depositUsd: spec.depositUsd,
      }),
    [spec],
  );

  useEffect(() => {
    if (!payload) return;
    const w = new Worker(new URL("../lib/sim.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    w.postMessage({ type: "init", id: 0, candles: payload.candles, pool: payload.pool, feeTargets: payload.feeTargets });
    return () => {
      w.terminate();
      worker.current = null;
    };
  }, [payload]);

  const start = useCallback(() => {
    const w = worker.current;
    if (!w || !payload || strategies.length === 0) return;
    const id = ++seq.current;
    const s = spec;
    setError(null);
    setProgress({ done: 0, total: strategies.length });
    const opts: Omit<SimOptions, "feeCalibration"> = { liquidity: toLiquidity({ liquidityKind: "tvl", spreadBins: s.spreadBins, activeSharePct: 5 }, payload.card.tvlUsd) };
    const onMsg = (e: MessageEvent) => {
      const d = e.data;
      if (d.id !== id) return;
      if (d.type === "progress") setProgress({ done: d.done, total: d.total });
      if (d.type === "grid") {
        setRun({ rows: d.rows as GridRow[], ms: d.ms, spec: s, days });
        setSelected(rowKey((d.rows as GridRow[])[0]!));
        setProgress(null);
        w.removeEventListener("message", onMsg);
      }
      if (d.type === "error") {
        setError(d.error);
        setProgress(null);
        w.removeEventListener("message", onMsg);
      }
    };
    w.addEventListener("message", onMsg);
    w.postMessage({ type: "grid", id, strategies, opts, calibrate: s.calibrate });
  }, [payload, spec, strategies, days]);

  // Run the default grid once the data is in, so the page opens with results.
  const autoRan = useRef<unknown>(null);
  useEffect(() => {
    if (payload && autoRan.current !== payload) {
      autoRan.current = payload;
      const t = setTimeout(start, 50);
      return () => clearTimeout(t);
    }
  }, [payload, start]);

  const rows = useMemo(() => {
    if (!run) return [];
    const v = (r: GridRow) =>
      sort === "net"
        ? r.pnl.netUsd
        : sort === "vsHodl"
          ? r.finalValueUsd - r.hodlValueUsd
          : sort === "fees"
            ? r.pnl.feesUsd
            : sort === "dd"
              ? -r.maxDrawdownPct
              : sort === "inRange"
                ? r.timeInRangePct
                : -r.rebalances;
    return [...run.rows].sort((a, b) => v(b) - v(a));
  }, [run, sort]);

  const stale = run && JSON.stringify(run.spec) !== JSON.stringify(spec);
  const sel = run?.rows.find((r) => rowKey(r) === selected) ?? null;

  // The selected strategy is replayed once more with its full time series, so its charts show right here.
  const [preview, setPreview] = useState<{ key: string; result: SimResult } | null>(null);
  useEffect(() => {
    const w = worker.current;
    if (!w || !sel || !run || !payload) return;
    const key = rowKey(sel);
    const id = ++seq.current;
    const onMsg = (e: MessageEvent) => {
      if (e.data.id !== id) return;
      if (e.data.type === "result") setPreview({ key, result: e.data.result as SimResult });
      if (e.data.type === "result" || e.data.type === "error") w.removeEventListener("message", onMsg);
    };
    w.addEventListener("message", onMsg);
    const opts: Omit<SimOptions, "feeCalibration"> = { liquidity: toLiquidity({ liquidityKind: "tvl", spreadBins: run.spec.spreadBins, activeSharePct: 5 }, payload.card.tvlUsd) };
    w.postMessage({ type: "run", id, strategy: sel.strategy, opts, calibrate: run.spec.calibrate });
    return () => w.removeEventListener("message", onMsg);
  }, [sel, run, payload]);
  const previewResult = preview && sel && preview.key === rowKey(sel) ? preview.result : null;

  return (
    <div className="mx-auto max-w-[1440px] px-4 pt-6 sm:px-5">
      <PoolHeader
        address={address}
        payload={payload}
        failed={Boolean(loadError)}
        days={days}
        setDays={(d) => {
          setRun(null);
          setDays(d);
        }}
        tab="grid"
        status={progress ? `Running ${progress.done}/${progress.total}` : run ? `${run.rows.length} replays in ${(run.ms / 1000).toFixed(1)} s` : null}
      />

      <div className="mt-5 grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <GridControls spec={spec} setSpec={setSpec} count={strategies.length} onRun={start} running={Boolean(progress)} ready={Boolean(payload)} stale={Boolean(stale)} />
        </aside>
        <div className="min-w-0 space-y-5">
          {loadError ? (
            <div className="rounded-md border border-loss/40 bg-loss/[0.06] p-5">
              <div className="text-[15px] font-semibold">Couldn&apos;t load this pool</div>
              <p className="mt-1 text-[13px] text-ink-2">{loadError}</p>
            </div>
          ) : loading || !payload ? (
            <LoadingState step={step} days={Number(days)} steps={LOAD_STEPS} />
          ) : error ? (
            <div className="rounded-md border border-loss/40 bg-loss/[0.06] p-5 text-[13px]">Grid error: {error}</div>
          ) : !run ? (
            <div className="rounded-md border border-line bg-surface-1 p-5">
              <div className="text-[15px] font-semibold">Replaying {strategies.length} strategies</div>
              <div className="mt-3 h-1.5 w-full bg-surface-3">
                <div className="h-full bg-accent-strong transition-[width]" style={{ width: `${progress ? (progress.done / progress.total) * 100 : 0}%` }} />
              </div>
              <p className="mt-2 text-[13px] text-ink-3">Each one is a full minute-by-minute replay, run in your browser.</p>
            </div>
          ) : (
            <div className={`space-y-5 transition-opacity ${progress ? "opacity-60" : ""}`}>
              <Finding run={run} />
              <FrontierChart run={run} selected={selected} onSelect={setSelected} />
              {sel ? <SelectedStrip row={sel} spec={run.spec} address={address} days={run.days} /> : null}
              {sel ? (
                previewResult && payload ? (
                  <div className="space-y-5">
                    <EquityChart result={previewResult} />
                    <BinHeatmap result={previewResult} pool={payload.pool} symbolY={payload.card.symbolY} />
                    <PnlBreakdown result={previewResult} />
                  </div>
                ) : (
                  <div className="skeleton h-[360px] w-full" />
                )
              ) : null}
              <GridTable days={run.days} rows={rows} spec={run.spec} sort={sort} setSort={setSort} selected={selected} onSelect={setSelected} address={address} />
              <p className="text-[13px] text-ink-3">
                Same data and assumptions as the backtest tab: other LPs&apos; liquidity is the pool&apos;s TVL spread over ±{run.spec.spreadBins} bins; fee level{" "}
                {run.spec.calibrate ? "calibrated to Meteora's daily pool fees" : "from the fee model alone"}; {run.spec.rebalanceCostBps} bps swap cost plus{" "}
                {usd(run.spec.txCostUsd)} per rebalance. Past results on {Number(days)} days of data; a strategy that topped this window can trail in the next.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`h-8 rounded-xs border px-2.5 text-[13px] transition-colors ${
        on ? "border-accent-strong bg-accent-strong/15 text-ink" : "border-line-strong text-ink-3 hover:border-ink-3 hover:text-ink-2"
      }`}
    >
      {children}
    </button>
  );
}

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function GridControls({
  spec,
  setSpec,
  count,
  onRun,
  running,
  ready,
  stale,
}: {
  spec: Spec;
  setSpec: (s: Spec) => void;
  count: number;
  onRun: () => void;
  running: boolean;
  ready: boolean;
  stale: boolean;
}) {
  const set = (p: Partial<Spec>) => setSpec({ ...spec, ...p });
  return (
    <div className="rounded-md border border-line bg-surface-1">
      <div className="space-y-5 p-4">
        <Field label="Shapes">
          <div className="flex flex-wrap gap-1.5">
            {SHAPES.map((s) => (
              <Chip key={s.value} on={spec.shapes.includes(s.value)} onClick={() => set({ shapes: toggle(spec.shapes, s.value) })}>
                {s.label}
              </Chip>
            ))}
          </div>
        </Field>
        <Field label="Range around entry (±%)">
          <div className="flex flex-wrap gap-1.5">
            {RANGES.map((r) => (
              <Chip key={r} on={spec.ranges.includes(r)} onClick={() => set({ ranges: toggle(spec.ranges, r).sort((a, b) => a - b) })}>
                <span className="num">{r}%</span>
              </Chip>
            ))}
          </div>
        </Field>
        <Field label="Rebalance rules">
          <div className="flex flex-wrap gap-1.5">
            {RB_OPTIONS.map((o) => (
              <Chip key={o.key} on={spec.rbs.includes(o.key)} onClick={() => set({ rbs: toggle(spec.rbs, o.key) })}>
                {o.label}
              </Chip>
            ))}
          </div>
        </Field>
      </div>
      <div className="space-y-4 border-t border-line p-4">
        <Field label="Deposit">
          <NumberInput ariaLabel="Deposit in USD" prefix="$" value={spec.depositUsd} min={1} step={100} onChange={(v) => set({ depositUsd: v })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Swap cost">
            <NumberInput ariaLabel="Swap cost in basis points" suffix="bps" value={spec.rebalanceCostBps} step={1} onChange={(v) => set({ rebalanceCostBps: v })} />
          </Field>
          <Field label="Tx cost">
            <NumberInput ariaLabel="Transaction cost in USD" prefix="$" value={spec.txCostUsd} step={0.01} onChange={(v) => set({ txCostUsd: v })} />
          </Field>
        </div>
        <Field label="Other LPs' liquidity" right={`±${spec.spreadBins} bins`} hint="Pool TVL spread evenly over this many bins on each side of the price.">
          <Slider ariaLabel="Other LPs liquidity spread in bins" min={5} max={300} step={5} value={spec.spreadBins} onChange={(v) => set({ spreadBins: v })} />
        </Field>
        <Field label="Fee level">
          <Segmented
            ariaLabel="Fee level"
            value={spec.calibrate ? "cal" : "model"}
            onChange={(v) => set({ calibrate: v === "cal" })}
            options={[
              { value: "cal", label: "Calibrated" },
              { value: "model", label: "Model only" },
            ]}
          />
        </Field>
      </div>
      <div className="border-t border-line p-4">
        <button
          type="button"
          onClick={onRun}
          disabled={!ready || running || count === 0}
          className="h-10 w-full rounded-xs bg-accent-strong text-[14px] font-semibold text-white transition-colors hover:bg-[#2a7bd6] disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-ink-3"
        >
          {running ? "Running…" : count === 0 ? "Pick at least one of each" : `Run ${count} strategies`}
        </button>
        <p className="mt-2 text-[12px] text-ink-3">{stale ? "Settings changed since the last run." : `${count} combinations, each a full replay.`}</p>
      </div>
    </div>
  );
}

function Finding({ run }: { run: Run }) {
  const best = run.rows[0]!;
  const dep = run.spec.depositUsd;
  const hodlPct = ((best.hodlValueUsd - dep) / dep) * 100;
  const beatHodl = run.rows.filter((r) => r.finalValueUsd > r.hodlValueUsd).length;
  const positive = run.rows.filter((r) => r.pnl.netUsd > 0).length;
  const frontier = run.rows.filter((r) => r.paretoOptimal).length;
  const s = best.strategy;
  return (
    <div className="rounded-md border border-line bg-surface-1 p-5">
      <h2 className="font-display text-[22px] font-semibold leading-tight text-ink">
        {shapeLabel(s.shape)} ±{(s.rangePct * 100).toFixed(0)}%, {rbPhrase(s.rebalance)}, returned the most:{" "}
        <span className="num">{usd(best.pnl.netUsd, { sign: true })}</span> ({pct((best.pnl.netUsd / dep) * 100, { sign: true, digits: 1 })}) with a{" "}
        <span className="num">{pct(best.maxDrawdownPct, { digits: 1 })}</span> max drawdown.
      </h2>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-[13px] sm:grid-cols-4">
        {[
          ["Made money", `${positive} of ${run.rows.length}`],
          ["Beat holding the tokens", `${beatHodl} of ${run.rows.length}`],
          ["HODL over the window", pct(hodlPct, { sign: true, digits: 1 })],
          ["On the frontier", `${frontier}`],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-ink-3">{k}</dt>
            <dd className="num mt-0.5 text-[17px] font-medium text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Return vs drawdown. Frontier strategies (no other run has both more return and less drawdown) lead. */
function FrontierChart({ run, selected, onSelect }: { run: Run; selected: string | null; onSelect: (k: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(800);
  const [hover, setHover] = useState<GridRow | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 360;
  const M = { l: 56, r: 20, t: 16, b: 40 };
  const dep = run.spec.depositUsd;
  const pts = run.rows.map((r) => ({ r, x: r.maxDrawdownPct, y: (r.pnl.netUsd / dep) * 100 }));
  const hodlY = ((run.rows[0]!.hodlValueUsd - dep) / dep) * 100;
  const xs = pts.map((p) => p.x);
  const ys = [...pts.map((p) => p.y), hodlY, 0];
  const nice = (v: number, up: boolean) => {
    const step = Math.abs(v) > 20 ? 5 : Math.abs(v) > 5 ? 2 : 1;
    return up ? Math.ceil(v / step) * step : Math.floor(v / step) * step;
  };
  const x0 = 0;
  const x1 = Math.max(1, nice(Math.max(...xs) * 1.05, true));
  const y0 = nice(Math.min(...ys) - 0.5, false);
  const y1 = nice(Math.max(...ys) + 0.5, true);
  const sx = (v: number) => M.l + ((v - x0) / (x1 - x0)) * (W - M.l - M.r);
  const sy = (v: number) => M.t + ((y1 - v) / (y1 - y0)) * (H - M.t - M.b);
  const ticks = (a: number, b: number, n: number) => {
    const raw = (b - a) / n;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw;
    const out: number[] = [];
    for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  };
  const front = pts.filter((p) => p.r.paretoOptimal).sort((a, b) => a.x - b.x);
  const frontPath = front.map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join("");
  const hv = hover ? pts.find((p) => p.r === hover) : null;

  return (
    <section className="rounded-md border border-line bg-surface-1">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-4 py-3">
        <div>
          <h3 className="text-[14px] font-semibold">Return against risk</h3>
          <p className="mt-0.5 text-[13px] text-ink-3">Each dot is one strategy. Up is more net return, left is a smaller worst drop along the way.</p>
        </div>
        <div className="ml-auto flex items-center gap-4 text-[13px] text-ink-2">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-accent-strong" aria-hidden /> Frontier
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full border border-ink-3" aria-hidden /> Other
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0 w-4 border-t border-dashed border-s2" aria-hidden /> HODL
          </span>
        </div>
      </header>
      <div ref={box} className="relative" style={{ height: H }}>
        <svg width={W} height={H} className="absolute inset-0" role="img" aria-label="Scatter of net return against max drawdown for every strategy">
          <style>{`.gl{stroke:var(--border)}.tk{fill:var(--text-tertiary);font-size:12px;font-variant-numeric:tabular-nums}`}</style>
          {ticks(y0, y1, 5).map((v) => (
            <g key={`y${v}`}>
              <line className="gl" x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} strokeDasharray={v === 0 ? undefined : "2 4"} style={v === 0 ? { stroke: "var(--border-strong)" } : undefined} />
              <text className="tk" x={M.l - 8} y={sy(v)} dy="0.32em" textAnchor="end">
                {v > 0 ? "+" : ""}
                {v}%
              </text>
            </g>
          ))}
          {ticks(x0, x1, 6).map((v) => (
            <text key={`x${v}`} className="tk" x={sx(v)} y={H - M.b + 18} textAnchor="middle">
              {v}%
            </text>
          ))}
          <text className="tk" x={W - M.r} y={H - 6} textAnchor="end">
            Max drawdown
          </text>
          <line x1={M.l} x2={W - M.r} y1={sy(hodlY)} y2={sy(hodlY)} stroke="var(--series-2)" strokeDasharray="5 4" strokeWidth={1.5} />
          <text x={W - M.r} y={sy(hodlY)} dy={sy(hodlY) < M.t + 16 ? "1.2em" : "-0.5em"} textAnchor="end" fill="var(--text-secondary)" fontSize={12} style={{ paintOrder: "stroke", stroke: "var(--surface-1)", strokeWidth: 4 }}>
            HODL {hodlY >= 0 ? "+" : ""}
            {hodlY.toFixed(1)}%
          </text>
          {frontPath ? <path d={frontPath} fill="none" stroke="var(--accent-strong)" strokeWidth={1.5} strokeOpacity={0.6} /> : null}
          {pts
            .filter((p) => !p.r.paretoOptimal)
            .map((p) => (
              <circle key={rowKey(p.r)} cx={sx(p.x)} cy={sy(p.y)} r={4} fill="var(--surface-1)" stroke="var(--text-tertiary)" strokeWidth={1.25} />
            ))}
          {front.map((p) => (
            <circle key={rowKey(p.r)} cx={sx(p.x)} cy={sy(p.y)} r={5} fill="var(--accent-strong)" stroke="var(--surface-1)" strokeWidth={2} />
          ))}
          {pts
            .filter((p) => rowKey(p.r) === selected)
            .map((p) => (
              <circle key="sel" cx={sx(p.x)} cy={sy(p.y)} r={9} fill="none" stroke="var(--text-primary)" strokeWidth={1.5} />
            ))}
          {pts.map((p) => (
            <circle
              key={`hit${rowKey(p.r)}`}
              cx={sx(p.x)}
              cy={sy(p.y)}
              r={10}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setHover(p.r)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onSelect(rowKey(p.r))}
            />
          ))}
        </svg>
        {hv ? (
          <div
            className="pointer-events-none absolute z-10 w-[230px] rounded-sm border border-line-strong bg-surface-2 px-3 py-2 text-[13px] shadow-[0_6px_18px_rgba(0,0,0,0.4)]"
            style={{ left: Math.min(W - 240, sx(hv.x) + 12), top: Math.max(4, sy(hv.y) - 70) }}
          >
            <div className="font-medium text-ink">
              {shapeLabel(hv.r.strategy.shape)} ±{(hv.r.strategy.rangePct * 100).toFixed(0)}%
            </div>
            <div className="text-ink-3">{rbLabel(hv.r.strategy.rebalance)}</div>
            <div className="num mt-1 flex justify-between">
              <span className="text-ink-2">Net</span>
              <span className={hv.y >= 0 ? "text-gain" : "text-loss"}>{usd(hv.r.pnl.netUsd, { sign: true })}</span>
            </div>
            <div className="num flex justify-between">
              <span className="text-ink-2">Max drawdown</span>
              <span>{pct(hv.x, { digits: 1 })}</span>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function SelectedStrip({ row, spec, address, days }: { row: GridRow; spec: Spec; address: string; days: Period }) {
  const s = row.strategy;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-md border border-line-strong bg-surface-2 px-4 py-3 text-[13px]">
      <div>
        <div className="text-ink-3">Selected</div>
        <div className="font-medium text-ink">
          {shapeLabel(s.shape)} ±{(s.rangePct * 100).toFixed(0)}%, {rbPhrase(s.rebalance)}
        </div>
      </div>
      {[
        ["Net", usd(row.pnl.netUsd, { sign: true })],
        ["Fees", usd(row.pnl.feesUsd)],
        ["Time in range", pct(row.timeInRangePct, { digits: 0 })],
        ["Rebalances", String(row.rebalances)],
      ].map(([k, v]) => (
        <div key={k}>
          <div className="text-ink-3">{k}</div>
          <div className="num text-ink">{v}</div>
        </div>
      ))}
      <Link
        href={`/pool/${address}?${toQuery(row, spec, days)}`}
        className="ml-auto inline-flex h-9 items-center rounded-xs bg-accent-strong px-4 text-[13px] font-semibold text-white hover:bg-[#2a7bd6]"
      >
        Open in backtest
      </Link>
    </div>
  );
}

function GridTable({
  rows,
  spec,
  sort,
  setSort,
  selected,
  onSelect,
  address,
  days,
}: {
  days: Period;
  rows: GridRow[];
  spec: Spec;
  sort: SortKey;
  setSort: (k: SortKey) => void;
  selected: string | null;
  onSelect: (k: string) => void;
  address: string;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 25);
  const dep = spec.depositUsd;
  const th = (children: React.ReactNode, k?: SortKey, className = "") => (
    <th className={`whitespace-nowrap px-3 py-2.5 text-right font-medium ${className}`} aria-sort={k && sort === k ? "descending" : undefined}>
      {k ? (
        <button type="button" onClick={() => setSort(k)} className={`inline-flex items-center gap-1 hover:text-ink ${sort === k ? "text-ink" : ""}`}>
          {children}
          {sort === k ? <span aria-hidden>↓</span> : null}
        </button>
      ) : (
        children
      )}
    </th>
  );
  return (
    <section className="rounded-md border border-line bg-surface-1">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <h3 className="text-[14px] font-semibold">All strategies</h3>
        <span className="text-[13px] text-ink-3">Click a row to select it; sort by any column.</span>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-line text-ink-3">
              <th className="w-10 py-2.5 pl-4 pr-2 text-left font-medium">#</th>
              <th className="whitespace-nowrap px-3 py-2.5 text-left font-medium">Strategy</th>
              <th className="px-3 py-2.5 text-left font-medium">Rebalance</th>
              {th("Net PnL", "net")}
              {th("vs HODL", "vsHodl")}
              {th("Fees", "fees")}
              {th("IL")}
              {th("Costs")}
              {th("In range", "inRange")}
              {th("Rebal.", "rebalances")}
              {th("Max DD", "dd")}
              <th className="w-[84px] py-2.5 pl-3 pr-4">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => {
              const k = rowKey(r);
              const vs = r.finalValueUsd - r.hodlValueUsd;
              return (
                <tr
                  key={k}
                  onClick={() => onSelect(k)}
                  className={`cursor-pointer border-b border-line last:border-0 ${selected === k ? "bg-surface-3" : "hover:bg-surface-2"}`}
                >
                  <td className="num py-2 pl-4 pr-2 text-ink-3">{i + 1}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className="flex items-center gap-2">
                      <span className={`size-2 shrink-0 rounded-full ${r.paretoOptimal ? "bg-accent-strong" : "border border-ink-3"}`} title={r.paretoOptimal ? "On the frontier" : undefined} />
                      <span className="text-ink">{shapeLabel(r.strategy.shape)}</span>
                      <span className="num text-ink-2">±{(r.strategy.rangePct * 100).toFixed(0)}%</span>
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-ink-2">{rbLabel(r.strategy.rebalance)}</td>
                  <td className={`num whitespace-nowrap px-3 py-2 text-right ${r.pnl.netUsd >= 0 ? "text-gain" : "text-loss"}`}>
                    {usd(r.pnl.netUsd, { sign: true })} <span className="text-ink-3">{pct((r.pnl.netUsd / dep) * 100, { sign: true, digits: 1 })}</span>
                  </td>
                  <td className={`num whitespace-nowrap px-3 py-2 text-right ${vs >= 0 ? "text-gain" : "text-loss"}`}>{usd(vs, { sign: true })}</td>
                  <td className="num whitespace-nowrap px-3 py-2 text-right text-ink">{usd(r.pnl.feesUsd)}</td>
                  <td className="num whitespace-nowrap px-3 py-2 text-right text-ink-2">{usd(r.pnl.ilUsd, { sign: true })}</td>
                  <td className="num whitespace-nowrap px-3 py-2 text-right text-ink-2">{usd(-r.pnl.rebalanceCostUsd, { sign: true })}</td>
                  <td className="num whitespace-nowrap px-3 py-2 text-right text-ink-2">{pct(r.timeInRangePct, { digits: 0 })}</td>
                  <td className="num whitespace-nowrap px-3 py-2 text-right text-ink-2">{r.rebalances}</td>
                  <td className="num whitespace-nowrap px-3 py-2 text-right text-ink-2">{pct(r.maxDrawdownPct, { digits: 1 })}</td>
                  <td className="py-1.5 pl-3 pr-4 text-right">
                    <Link
                      href={`/pool/${address}?${toQuery(r, spec, days)}`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex h-8 items-center rounded-xs border border-line-strong px-2.5 text-[13px] text-ink-2 hover:border-accent-strong hover:text-ink"
                    >
                      Open
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 25 ? (
        <div className="border-t border-line px-4 py-2.5">
          <button type="button" onClick={() => setAll(!all)} className="text-[13px] text-accent hover:underline">
            {all ? "Show top 25" : `Show all ${rows.length}`}
          </button>
        </div>
      ) : null}
    </section>
  );
}
