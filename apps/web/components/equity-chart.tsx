"use client";

import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { SimResult } from "@binwise/engine";
import { dateTime, shortDate, usd } from "@/lib/format";
import { Card, Segmented } from "./ui";

const SERIES = [
  { key: "equityUsd", name: "Strategy", color: "var(--series-1)" },
  { key: "hodlUsd", name: "HODL", color: "var(--series-2)" },
  { key: "quoteOnlyUsd", name: "100% quote", color: "var(--series-3)" },
] as const;

type Row = { t: number; equityUsd: number; hodlUsd: number; quoteOnlyUsd: number };

function TooltipCard({ active, payload }: { active?: boolean; payload?: { payload: Row }[] }) {
  if (!active || !payload?.length) return null;
  const r = payload[0]!.payload;
  return (
    <div className="min-w-[200px] rounded-sm border border-line-strong bg-surface-2/95 px-3 py-2.5 text-[12px] shadow-xl backdrop-blur">
      <div className="mb-1.5 text-ink-3">{dateTime(r.t)}</div>
      {SERIES.map((s) => (
        <div key={s.key} className="flex items-center gap-2 py-0.5">
          <span className="size-2 rounded-full" style={{ background: s.color }} aria-hidden />
          <span className="text-ink-2">{s.name}</span>
          <span className="num ml-auto font-medium text-ink">{usd(r[s.key])}</span>
        </div>
      ))}
      <div className="mt-1.5 flex border-t border-line pt-1.5 text-ink-3">
        <span>Strategy vs HODL</span>
        <span className="num ml-auto text-ink">{usd(r.equityUsd - r.hodlUsd, { sign: true })}</span>
      </div>
    </div>
  );
}

export function EquityChart({ result }: { result: SimResult }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const data: Row[] = useMemo(
    () => result.series.map((p) => ({ t: p.t, equityUsd: p.equityUsd, hodlUsd: p.hodlUsd, quoteOnlyUsd: p.quoteOnlyUsd })),
    [result.series],
  );
  const last = data.length - 1;
  const [lo, hi] = useMemo(() => {
    let a = Infinity;
    let b = -Infinity;
    for (const r of data) for (const s of SERIES) {
      a = Math.min(a, r[s.key]);
      b = Math.max(b, r[s.key]);
    }
    const pad = (b - a) * 0.08 || b * 0.01;
    return [a - pad, b + pad];
  }, [data]);
  const daily = useMemo(() => {
    const seen = new Map<number, Row>();
    for (const r of data) seen.set(Math.floor(r.t / 86400), r);
    return [...seen.values()];
  }, [data]);

  return (
    <Card
      title="Position value over time"
      subtitle="Strategy value including earned fees, against holding the initial tokens and holding the deposit in the quote token"
      right={
        <>
          <div className="hidden items-center gap-3 text-[12px] text-ink-2 md:flex" aria-label="Legend">
            {SERIES.map((s) => (
              <span key={s.key} className="flex items-center gap-1.5">
                <span className="h-0.5 w-3 rounded-full" style={{ background: s.color }} aria-hidden />
                {s.name}
              </span>
            ))}
          </div>
          <Segmented
            ariaLabel="Chart or table"
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "chart", label: "Chart" },
              { value: "table", label: "Table" },
            ]}
          />
        </>
      }
      bodyClassName="px-2 pb-3 pt-4"
    >
      {view === "chart" ? (
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 84, bottom: 0, left: 8 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="t"
                type="number"
                domain={["dataMin", "dataMax"]}
                tickFormatter={shortDate}
                stroke="var(--text-tertiary)"
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: "var(--border)" }}
                minTickGap={48}
              />
              <YAxis
                domain={[lo, hi]}
                tickFormatter={(v: number) => usd(v, { compact: true, digits: 0 })}
                stroke="var(--text-tertiary)"
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={64}
              />
              <Tooltip content={<TooltipCard />} cursor={{ stroke: "var(--text-tertiary)", strokeWidth: 1 }} isAnimationActive={false} />
              {SERIES.map((s) => (
                <Line
                  key={s.key}
                  dataKey={s.key}
                  name={s.name}
                  stroke={s.color}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, stroke: "var(--surface-1)", strokeWidth: 2 }}
                  isAnimationActive={false}
                  label={(props: { index?: number; x?: number | string; y?: number | string }) =>
                    props.index === last ? (
                      <text key={`${s.key}-end`} x={Number(props.x) + 8} y={Number(props.y)} dy={4} fontSize={11} fill="var(--text-secondary)">
                        {s.name}
                      </text>
                    ) : (
                      <g key={`${s.key}-${props.index}`} />
                    )
                  }
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="max-h-[300px] overflow-auto px-3">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-surface-1 text-left text-[12px] text-ink-3">
              <tr>
                <th className="py-2 font-medium">Day (UTC close)</th>
                {SERIES.map((s) => (
                  <th key={s.key} className="py-2 text-right font-medium">
                    {s.name}
                  </th>
                ))}
                <th className="py-2 text-right font-medium">vs HODL</th>
              </tr>
            </thead>
            <tbody>
              {daily.map((r) => (
                <tr key={r.t} className="border-t border-line">
                  <td className="py-1.5 text-ink-2">{dateTime(r.t)}</td>
                  {SERIES.map((s) => (
                    <td key={s.key} className="num py-1.5 text-right">
                      {usd(r[s.key])}
                    </td>
                  ))}
                  <td className="num py-1.5 text-right text-ink-2">{usd(r.equityUsd - r.hodlUsd, { sign: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
