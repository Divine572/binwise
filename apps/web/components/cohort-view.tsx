"use client";

import type { CohortEvent, CohortPool, CohortRow, CohortSummary } from "@binwise/data";
import type { Shape } from "@binwise/engine";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pct, shortDate, usd } from "@/lib/format";
import { controlsFromQuery, controlsToQuery, usePoolPayload } from "@/lib/pool-data";
import { PoolHeader } from "./pool-header";
import { Field, NumberInput, Segmented, Slider } from "./ui";

type Rb = "never" | "outOfRange" | "interval";
type Spec = { shape: Shape; rangePct: number; rb: Rb; rbm: number; sharePct: number; window: "2-6w" | "1-3m" | "3-6m"; limit: number; depositUsd: number };
const WINDOWS = { "2-6w": [14, 45], "1-3m": [30, 90], "3-6m": [90, 180] } as const;
const WINDOW_LABEL = { "2-6w": "2–6 weeks ago", "1-3m": "1–3 months ago", "3-6m": "3–6 months ago" } as const;

type State = {
  stages: string[];
  cohort: { pools: CohortPool[]; candidates: number; notDlmm: number } | null;
  rows: CohortRow[];
  summary: CohortSummary | null;
};

/** JSON turns NaN into null; bring it back so the formatting code has one case. */
const n = (v: number | null | undefined) => (typeof v === "number" ? v : NaN);
const plural = (k: number) => `${k} pool${k === 1 ? "" : "s"}`;
/** Rounds tiny values to zero so the table never shows −0.0%. */
const z = (v: number) => (Math.abs(v) < 0.05 ? 0 : v);
const ok = (r: CohortRow) => !r.error && Number.isFinite(n(r.netPct));

export function CohortView({ params }: { params: Promise<{ address: string }> }) {
  const { address } = use(params);
  const sp = useSearchParams();
  const { payload, error: loadError } = usePoolPayload(address, "7");
  const specFromQuery = (q: URLSearchParams, base?: Spec): Spec => {
    const c = controlsFromQuery(q);
    return {
      shape: c.shape,
      rangePct: q.has("range") ? c.rangePct : 10,
      rb: q.has("rb") ? c.rebalanceKind : "never",
      rbm: c.rebalanceMinutes,
      sharePct: base?.sharePct ?? 5,
      window: base?.window ?? "2-6w",
      limit: base?.limit ?? 16,
      depositUsd: c.depositUsd,
    };
  };
  const [spec, setSpec] = useState<Spec>(() => specFromQuery(new URLSearchParams(sp.toString())));
  // A revisited page keeps its state; take the strategy from the address when it changes.
  const qs = sp.toString();
  const [appliedQs, setAppliedQs] = useState(qs);
  if (qs !== appliedQs) {
    setAppliedQs(qs);
    if (qs) setSpec((prev) => specFromQuery(new URLSearchParams(qs), prev));
  }
  const [state, setState] = useState<State | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ran, setRan] = useState<Spec | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  const card = payload?.card;

  const run = useCallback(async () => {
    if (!card) return;
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    const s = spec;
    const [min, max] = WINDOWS[s.window];
    const q = new URLSearchParams(
      controlsToQuery({ shape: s.shape, rangePct: s.rangePct, rebalanceKind: s.rb, rebalanceMinutes: s.rbm, depositUsd: s.depositUsd }),
    );
    q.set("quote", card.mintY);
    q.set("share", String(s.sharePct));
    q.set("min", String(min));
    q.set("max", String(max));
    q.set("limit", String(s.limit));
    setRunning(true);
    setError(null);
    setRan(s);
    setState({ stages: [], cohort: null, rows: [], summary: null });
    try {
      const r = await fetch(`/api/cohort?${q}`, { signal: c.signal });
      if (!r.ok || !r.body) {
        const j = await r.json().catch(() => ({}));
        throw new Error(j.error ?? `HTTP ${r.status}`);
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const e = JSON.parse(line) as CohortEvent | { type: "error"; message: string };
          if (e.type === "error") throw new Error(e.message);
          setState((st) => {
            if (!st) return st;
            if (e.type === "stage") return { ...st, stages: [...st.stages, e.message] };
            if (e.type === "cohort") return { ...st, cohort: { pools: e.pools, candidates: e.candidates, notDlmm: e.notDlmm } };
            if (e.type === "row") return { ...st, rows: [...st.rows, e.row] };
            return { ...st, summary: e.summary };
          });
        }
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      if (ctrl.current === c) setRunning(false);
    }
  }, [card, spec]);

  useEffect(() => () => ctrl.current?.abort(), []);

  const stale = ran && JSON.stringify(ran) !== JSON.stringify(spec);
  const total = state?.cohort?.pools.length ?? 0;
  const done = state?.rows.length ?? 0;

  return (
    <div className="mx-auto max-w-[1440px] px-4 pt-6 sm:px-5">
      <PoolHeader
        address={address}
        payload={payload}
        failed={Boolean(loadError)}
        days="7"
        setDays={() => {}}
        tab="cohort"
        query={controlsToQuery({ shape: spec.shape, rangePct: spec.rangePct, rebalanceKind: spec.rb, rebalanceMinutes: spec.rbm, depositUsd: spec.depositUsd })}
        status={running ? (total ? `Replaying ${done}/${total}` : "Building the cohort") : state?.summary ? `${state.summary.n} pools replayed` : null}
      />
      <div className="mt-5 grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <Controls spec={spec} setSpec={setSpec} onRun={run} running={running} ready={Boolean(card)} stale={Boolean(stale)} quote={card?.symbolY} />
        </aside>
        <div className="min-w-0 space-y-5">
          {loadError ? (
            <ErrorBox title="Couldn't load this pool" message={loadError} />
          ) : error ? (
            <ErrorBox title="The cohort run stopped" message={error} />
          ) : !state ? (
            <Intro quote={card?.symbolY} />
          ) : (
            <>
              {state.summary && ran ? <Finding s={state.summary} spec={ran} quote={card?.symbolY ?? "the quote token"} cohort={state.cohort} /> : <Progress state={state} />}
              {state.rows.length ? <StripChart rows={state.rows} /> : null}
              {state.rows.length ? <CohortTable rows={state.rows} spec={ran!} /> : null}
              {state.summary ? <Notes spec={ran!} cohort={state.cohort} /> : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ErrorBox({ title, message }: { title: string; message: string }) {
  return (
    <div className="rounded-md border border-loss/40 bg-loss/[0.06] p-5">
      <div className="text-[15px] font-semibold">{title}</div>
      <p className="mt-1 text-[13px] text-ink-2">{message}</p>
    </div>
  );
}

function Intro({ quote }: { quote?: string }) {
  return (
    <div className="rounded-md border border-line bg-surface-1 p-5">
      <h2 className="font-display text-[22px] font-semibold leading-tight">Would this strategy have worked on pools picked before you knew which ones survived?</h2>
      <p className="mt-2 max-w-[75ch] text-[14px] leading-relaxed text-ink-2">
        Backtesting only on pools that are still listed today flatters every strategy: the pools that rugged or went quiet are gone from the list. This check takes
        Meteora DLMM pools paired with {quote ?? "this pool's quote token"} by <em>when they were created</em>, dead ones included, replays your strategy over each
        pool&apos;s first week, and only then looks at which are still alive.
      </p>
      <ol className="mt-4 grid gap-3 text-[13px] sm:grid-cols-3">
        {[
          ["1", "Coingecko lists every Meteora pool created in the window, alive or not"],
          ["2", "Each pool's launch week is replayed minute by minute with the same strategy"],
          ["3", "Survivors (TVL ≥ $10k and volume ≥ $1k today) are compared with the rest"],
        ].map(([k, v]) => (
          <li key={k} className="flex gap-3 rounded-sm border border-line bg-surface-2 p-3">
            <span className="num grid size-5 shrink-0 place-items-center rounded-full border border-line-strong text-[12px] text-ink-2">{k}</span>
            <span className="text-ink-2">{v}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[13px] text-ink-3">Takes 20–60 seconds: each pool needs its own minute history.</p>
    </div>
  );
}

function Progress({ state }: { state: State }) {
  const total = state.cohort?.pools.length ?? 0;
  const done = state.rows.length;
  return (
    <div className="rounded-md border border-line bg-surface-1 p-5">
      <div className="text-[15px] font-semibold">{state.cohort ? `Replaying the launch week of ${total} pools` : "Building the cohort"}</div>
      <p className="mt-1 text-[13px] text-ink-3">
        {state.cohort
          ? `${state.cohort.candidates} pools were created in the window; ${total} sampled evenly across it${state.cohort.notDlmm ? `, ${state.cohort.notDlmm} skipped as not DLMM` : ""}.`
          : (state.stages.at(-1) ?? "Starting")}
      </p>
      <div className="mt-3 h-1.5 w-full bg-surface-3">
        <div className="h-full bg-accent-strong transition-[width]" style={{ width: `${total ? (done / total) * 100 : 4}%` }} />
      </div>
    </div>
  );
}

function Finding({ s, spec, quote, cohort }: { s: CohortSummary; spec: Spec; quote: string; cohort: State["cohort"] }) {
  const all = n(s.medianNetPctAll);
  const surv = n(s.medianNetPctSurvivors);
  const died = n(s.medianNetPctDied);
  const gap = surv - all;
  const shape = spec.shape === "bidask" ? "Bid-Ask" : spec.shape[0]!.toUpperCase() + spec.shape.slice(1);
  const f = (v: number) => (Number.isFinite(v) ? pct(z(v), { sign: true, digits: 1 }) : "–");
  const headline =
    s.n === 0
      ? `None of the sampled pools had enough price history to replay.`
      : s.survivors === 0
        ? `None of the ${s.n} ${quote} pools launched ${WINDOW_LABEL[spec.window]} is still alive. ${shape} ±${spec.rangePct}% made a median ${f(all)} in their first week.`
        : `${s.survivors} of ${s.n} ${quote} pools launched ${WINDOW_LABEL[spec.window]} survived. ${shape} ±${spec.rangePct}% made a median ${f(all)} across all of them, against ${f(surv)} on the survivors alone.`;
  const tiles: [string, string, string, number][] = [
    ["Median, every pool", f(all), plural(s.n), all],
    ["Median, survivors only", f(surv), plural(s.survivors), surv],
    ["Median, pools that died", f(died), plural(s.died), died],
    [
      "Made money",
      Number.isFinite(n(s.shareProfitableAll)) ? pct(n(s.shareProfitableAll) * 100, { digits: 0 }) : "–",
      Number.isFinite(n(s.shareProfitableSurvivors)) ? `${pct(n(s.shareProfitableSurvivors) * 100, { digits: 0 })} of survivors` : "no survivors",
      NaN,
    ],
  ];
  return (
    <div className="rounded-md border border-line bg-surface-1">
      <div className="p-5">
        <h2 className="font-display text-[22px] font-semibold leading-tight text-ink">{headline}</h2>
        {s.survivors > 0 && Number.isFinite(gap) ? (
          <p className="mt-2 max-w-[80ch] text-[14px] text-ink-2">
            {Math.abs(gap) < 2
              ? "Survivors and the full cohort look alike here, so a backtest on today's pool list would not have misled you much for this strategy."
              : gap > 0
                ? `A backtest run only on pools still listed today would overstate this strategy by about ${Math.abs(gap).toFixed(1)} points of return.`
                : `Survivors did worse than the cohort here (${Math.abs(gap).toFixed(1)} points), so today's list would understate this strategy.`}
          </p>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-4">
        {tiles.map(([k, v, sub, x]) => (
          <div key={k} className="flex flex-col gap-1.5 bg-surface-1 px-4 py-3.5">
            <span className="text-[13px] text-ink-3">{k}</span>
            <span className={`num font-display text-[21px] font-semibold leading-none ${x > 0 ? "text-gain" : x < 0 ? "text-loss" : "text-ink"}`}>{v}</span>
            <span className="num text-[13px] text-ink-2">{sub}</span>
          </div>
        ))}
      </div>
      {s.failed || cohort?.notDlmm ? (
        <p className="border-t border-line px-5 py-3 text-[12px] text-ink-3">
          {s.failed ? `${s.failed} pool${s.failed > 1 ? "s" : ""} had too little price history to replay and ${s.failed > 1 ? "are" : "is"} left out. ` : ""}
          {cohort?.notDlmm ? `${cohort.notDlmm} listed pool${cohort.notDlmm > 1 ? "s were" : " was"} not DLMM and skipped.` : ""}
        </p>
      ) : null}
    </div>
  );
}

/** One dot per pool on a shared return axis, survivors and dead pools on separate rows. */
function StripChart({ rows }: { rows: CohortRow[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(800);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pts = rows.filter(ok);
  if (!pts.length) return null;
  const vals = pts.map((r) => n(r.netPct));
  const step = (v: number) => (v > 200 ? 100 : v > 60 ? 25 : v > 20 ? 10 : 5);
  const span = Math.max(...vals.map(Math.abs), 5);
  const s = step(span);
  const x0 = Math.min(0, Math.floor(Math.min(...vals) / s) * s);
  const x1 = Math.max(0, Math.ceil(Math.max(...vals) / s) * s);
  const M = { l: 92, r: 24, t: 12, b: 34 };
  const laneH = 56;
  const H = M.t + laneH * 2 + M.b;
  const sx = (v: number) => M.l + ((v - x0) / (x1 - x0 || 1)) * (W - M.l - M.r);
  const ticks: number[] = [];
  const ts = (x1 - x0) / s > 8 ? s * 2 : s;
  for (let v = Math.ceil(x0 / ts) * ts; v <= x1 + 1e-9; v += ts) ticks.push(v);
  const lanes = [
    { key: "alive", label: "Still alive", rows: pts.filter((r) => r.alive), color: "#338ced" },
    { key: "died", label: "Died", rows: pts.filter((r) => !r.alive), color: "#78808b" },
  ];
  const medians = lanes.map((l) => {
    const v = l.rows.map((r) => n(r.netPct)).sort((a, b) => a - b);
    return v.length ? (v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2) : NaN;
  });
  const h = pts.find((r) => r.address === hover);
  return (
    <div className="rounded-md border border-line bg-surface-1">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4">
        <div>
          <h3 className="text-[15px] font-semibold">Net return in each pool&apos;s first week</h3>
          <p className="mt-0.5 text-[13px] text-ink-3">One dot per pool. The tick marks the median of each row.</p>
        </div>
        <div className="flex items-center gap-4 text-[13px] text-ink-2">
          {lanes.map((l) => (
            <span key={l.key} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ background: l.color }} aria-hidden />
              {l.label}
            </span>
          ))}
        </div>
      </div>
      <div ref={box} className="relative px-1 pb-2">
        <svg width={W} height={H} role="img" aria-label="Net return per pool, survivors and dead pools">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={sx(t)} x2={sx(t)} y1={M.t} y2={H - M.b} stroke={t === 0 ? "#4a525c" : "#22272e"} strokeDasharray={t === 0 ? undefined : "2 3"} />
              <text x={sx(t)} y={H - M.b + 18} textAnchor="middle" className="num fill-ink-3 text-[12px]">
                {t > 0 ? "+" : ""}
                {t}%
              </text>
            </g>
          ))}
          {lanes.map((l, i) => {
            const cy = M.t + laneH * i + laneH / 2;
            const med = medians[i]!;
            return (
              <g key={l.key}>
                <text x={M.l - 14} y={cy + 4} textAnchor="end" className="fill-ink-2 text-[13px]">
                  {l.label}
                </text>
                {Number.isFinite(med) ? <line x1={sx(med)} x2={sx(med)} y1={cy - 16} y2={cy + 16} stroke="#eceef1" strokeWidth={2} /> : null}
                {l.rows.map((r, j) => {
                  const jitter = ((j * 7) % 5) - 2;
                  const on = hover === r.address;
                  return (
                    <circle
                      key={r.address}
                      cx={sx(n(r.netPct))}
                      cy={cy + jitter * 4}
                      r={on ? 7 : 5}
                      fill={l.color}
                      fillOpacity={on ? 1 : 0.8}
                      stroke="#121519"
                      strokeWidth={2}
                      onMouseEnter={() => setHover(r.address)}
                      onMouseLeave={() => setHover(null)}
                      style={{ cursor: "pointer" }}
                    />
                  );
                })}
              </g>
            );
          })}
        </svg>
        {h ? (
          <div
            className="pointer-events-none absolute z-10 w-56 rounded-sm border border-line-strong bg-surface-3 px-3 py-2 text-[12px] shadow-lg"
            style={{ left: Math.min(W - 230, Math.max(8, sx(n(h.netPct)) - 112)), top: h.alive ? M.t + laneH / 2 + 18 : M.t + laneH * 1.5 - 132 }}
          >
            <div className="font-semibold text-ink">{h.name}</div>
            <div className="text-ink-3">created {shortDate(h.createdAt)} · bin step {h.binStep}</div>
            <div className="num mt-1 grid grid-cols-2 gap-x-3 text-ink-2">
              <span>Net</span>
              <span className="text-right text-ink">{pct(n(h.netPct), { sign: true, digits: 1 })}</span>
              <span>Fees</span>
              <span className="text-right">{pct(n(h.feesPct), { sign: true, digits: 1 })}</span>
              <span>HODL</span>
              <span className="text-right">{pct(n(h.hodlPct), { sign: true, digits: 1 })}</span>
              <span>TVL today</span>
              <span className="text-right">{usd(h.tvlNowUsd, { compact: true })}</span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

type SortKey = "net" | "fees" | "hodl" | "created" | "tvl";

function CohortTable({ rows, spec }: { rows: CohortRow[]; spec: Spec }) {
  const [sort, setSort] = useState<SortKey>("net");
  const sorted = useMemo(() => {
    const v = (r: CohortRow) =>
      !ok(r) ? -Infinity : sort === "net" ? n(r.netPct) : sort === "fees" ? n(r.feesPct) : sort === "hodl" ? n(r.hodlPct) : sort === "created" ? r.createdAt : r.tvlNowUsd;
    return [...rows].sort((a, b) => v(b) - v(a));
  }, [rows, sort]);
  const q = controlsToQuery({ shape: spec.shape, rangePct: spec.rangePct, rebalanceKind: spec.rb, rebalanceMinutes: spec.rbm, depositUsd: spec.depositUsd });
  const th = (children: React.ReactNode, k?: SortKey, className = "") => (
    <th className={`whitespace-nowrap px-3 py-2.5 font-medium ${className}`}>
      {k ? (
        <button type="button" onClick={() => setSort(k)} className={`hover:text-ink ${sort === k ? "text-ink" : ""}`}>
          {children}
          {sort === k ? " ↓" : ""}
        </button>
      ) : (
        children
      )}
    </th>
  );
  const cell = (raw: number, sign = true) => {
    const v = z(raw);
    return (
    <span className={sign ? (v > 0 ? "text-gain" : v < 0 ? "text-loss" : "") : ""}>{Number.isFinite(v) ? pct(v, { sign, digits: 1 }) : "–"}</span>
    );
  };
  return (
    <div className="overflow-hidden rounded-md border border-line bg-surface-1">
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="border-b border-line text-left text-ink-3">
            <tr>
              {th("Pool")}
              {th("Created", "created")}
              {th("Today")}
              {th("TVL today", "tvl", "text-right")}
              {th("Net", "net", "text-right")}
              {th("Fees", "fees", "text-right")}
              {th("HODL", "hodl", "text-right")}
              {th("In range", undefined, "text-right")}
              {th("Max drawdown", undefined, "text-right")}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.address} className="border-b border-line/60 last:border-0 hover:bg-surface-2">
                <td className="px-3 py-2.5">
                  <Link href={`/pool/${r.address}?${q}`} className="font-medium text-ink hover:text-accent">
                    {r.name}
                  </Link>
                  <span className="num ml-2 text-ink-3">bin step {r.binStep}</span>
                </td>
                <td className="num whitespace-nowrap px-3 py-2.5 text-ink-2">{shortDate(r.createdAt)}</td>
                <td className="px-3 py-2.5">
                  {r.alive ? (
                    <span className="inline-flex items-center gap-1.5 text-ink">
                      <span className="size-2 rounded-full bg-accent-strong" aria-hidden />
                      Alive
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-ink-3">
                      <span className="size-2 rounded-full bg-ink-3" aria-hidden />
                      Died
                    </span>
                  )}
                </td>
                <td className="num px-3 py-2.5 text-right text-ink-2">{usd(r.tvlNowUsd, { compact: true })}</td>
                {ok(r) ? (
                  <>
                    <td className="num px-3 py-2.5 text-right font-medium">{cell(n(r.netPct))}</td>
                    <td className="num px-3 py-2.5 text-right">{cell(n(r.feesPct))}</td>
                    <td className="num px-3 py-2.5 text-right">{cell(n(r.hodlPct))}</td>
                    <td className="num px-3 py-2.5 text-right text-ink-2">{cell(n(r.timeInRangePct), false)}</td>
                    <td className="num px-3 py-2.5 text-right text-ink-2">{cell(n(r.maxDrawdownPct), false)}</td>
                  </>
                ) : (
                  <td colSpan={5} className="px-3 py-2.5 text-right text-ink-3">
                    Not replayed: {r.error}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Notes({ spec, cohort }: { spec: Spec; cohort: State["cohort"] }) {
  return (
    <p className="text-[13px] leading-relaxed text-ink-3">
      Cohort: Meteora DLMM pools quoted in this pool&apos;s quote token and created {WINDOW_LABEL[spec.window]}, listed by Coingecko&apos;s onchain pool filter
      {cohort ? ` (${cohort.candidates} in the window, ${cohort.pools.length} sampled evenly by creation time)` : ""}. Each replay starts an hour after the pool was
      created and runs 7 days. Today&apos;s TVL says nothing about launch-week liquidity, so every pool uses the same assumption: your liquidity is {spec.sharePct}% of
      the active bin. Fee level is calibrated to Meteora&apos;s daily fees where available. &quot;Alive&quot; means TVL ≥ $10k and 24h volume ≥ $1k today, decided after
      the cohort was fixed.
    </p>
  );
}

function Controls({
  spec,
  setSpec,
  onRun,
  running,
  ready,
  stale,
  quote,
}: {
  spec: Spec;
  setSpec: (s: Spec) => void;
  onRun: () => void;
  running: boolean;
  ready: boolean;
  stale: boolean;
  quote?: string;
}) {
  const set = (p: Partial<Spec>) => setSpec({ ...spec, ...p });
  return (
    <div className="rounded-md border border-line bg-surface-1">
      <div className="space-y-5 p-4">
        <Field label="Shape">
          <Segmented
            ariaLabel="Shape"
            value={spec.shape}
            onChange={(v) => set({ shape: v })}
            options={[
              { value: "spot", label: "Spot" },
              { value: "curve", label: "Curve" },
              { value: "bidask", label: "Bid-Ask" },
            ]}
          />
        </Field>
        <Field label="Range around entry" right={`±${spec.rangePct}%`}>
          <Slider ariaLabel="Range around entry in percent" min={1} max={50} step={1} value={spec.rangePct} onChange={(v) => set({ rangePct: v })} />
        </Field>
        <Field label="Rebalance">
          <Segmented
            ariaLabel="Rebalance rule"
            value={spec.rb}
            onChange={(v) => set({ rb: v })}
            options={[
              { value: "never", label: "Never" },
              { value: "outOfRange", label: "Out of range" },
              { value: "interval", label: "Interval" },
            ]}
          />
        </Field>
        {spec.rb !== "never" ? (
          <Field label={spec.rb === "outOfRange" ? "Minutes out of range before recentring" : "Minutes between recentres"}>
            <NumberInput ariaLabel="Rebalance minutes" suffix="min" value={spec.rbm} min={1} step={10} onChange={(v) => set({ rbm: v })} />
          </Field>
        ) : null}
      </div>
      <div className="space-y-4 border-t border-line p-4">
        <Field label={`Pools created`} hint={`Meteora DLMM pools quoted in ${quote ?? "the same token"}.`}>
          <Segmented
            ariaLabel="Creation window"
            value={spec.window}
            onChange={(v) => set({ window: v })}
            options={[
              { value: "2-6w", label: "2–6 wk" },
              { value: "1-3m", label: "1–3 mo" },
              { value: "3-6m", label: "3–6 mo" },
            ]}
          />
        </Field>
        <Field label="Sample size">
          <Segmented
            ariaLabel="Sample size"
            value={String(spec.limit)}
            onChange={(v) => set({ limit: Number(v) })}
            options={["8", "16", "24"].map((v) => ({ value: v, label: `${v} pools` }))}
          />
        </Field>
        <Field label="Your share of the active bin" right={`${spec.sharePct}%`} hint="Launch-week liquidity is unknown, so every pool gets the same share.">
          <Slider ariaLabel="Share of active bin liquidity in percent" min={1} max={50} step={1} value={spec.sharePct} onChange={(v) => set({ sharePct: v })} />
        </Field>
        <Field label="Deposit">
          <NumberInput ariaLabel="Deposit in USD" prefix="$" value={spec.depositUsd} min={1} step={100} onChange={(v) => set({ depositUsd: v })} />
        </Field>
      </div>
      <div className="border-t border-line p-4">
        <button
          type="button"
          onClick={onRun}
          disabled={!ready || running}
          className="h-10 w-full rounded-xs bg-accent-strong text-[14px] font-semibold text-white transition-colors hover:bg-[#2a7bd6] disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-ink-3"
        >
          {running ? "Running…" : `Run on ${spec.limit} pools`}
        </button>
        <p className="mt-2 text-[12px] text-ink-3">{stale ? "Settings changed since the last run." : "Replays each pool's first week on the server."}</p>
      </div>
    </div>
  );
}
