"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { binPrice, type PoolConfig, type SimResult } from "@binwise/engine";
import { dateTime, price as fmtPrice, shortDate, usd } from "@/lib/format";
import { Card } from "./ui";

const H = 300;
const PAD_BASE = { r: 12, t: 8, b: 26 };

type Hover = { x: number; y: number; i: number; bin: number } | null;

/**
 * Time x bin view. Cells: your liquidity per bin (one-hue sequential ramp, opacity = share of the epoch's max).
 * Light band: the minute's low-high bins; white line: the close bin. Tinted columns: price outside your range.
 */
export function BinHeatmap({ result, pool, symbolY }: { result: SimResult; pool: PoolConfig; symbolY: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(800);
  const [hover, setHover] = useState<Hover>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const path = result.path;
  const epochs = result.epochs;
  const geo = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of path) {
      lo = Math.min(lo, p.lowBin);
      hi = Math.max(hi, p.highBin);
    }
    for (const e of epochs) {
      lo = Math.min(lo, e.minBin);
      hi = Math.max(hi, e.maxBin);
    }
    const pad = Math.max(2, Math.round((hi - lo) * 0.06));
    lo -= pad;
    hi += pad;
    const t0 = result.startTime;
    const t1 = result.endTime;
    const epochAt = (t: number) => {
      for (let k = epochs.length - 1; k >= 0; k--) if (t >= epochs[k]!.start) return epochs[k]!;
      return epochs[0]!;
    };
    return { lo, hi, t0, t1, epochAt };
  }, [path, epochs, result.startTime, result.endTime]);

  // Left margin fits the longest price label (12px Inter is ~7px per character, plus the gap).
  const labelChars = Math.max(
    fmtPrice(binPrice(geo.lo, pool.fee.binStep, pool.decimalsX, pool.decimalsY)).length,
    fmtPrice(binPrice(geo.hi, pool.fee.binStep, pool.decimalsX, pool.decimalsY)).length,
  );
  const PAD = { ...PAD_BASE, l: Math.max(48, labelChars * 7 + 16) };
  const plotW = w - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const xOf = (t: number) => PAD.l + ((t - geo.t0) / (geo.t1 - geo.t0)) * plotW;
  const yOf = (bin: number) => PAD.t + ((geo.hi - bin) / (geo.hi - geo.lo + 1)) * plotH;
  const binH = plotH / (geo.hi - geo.lo + 1);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = w * dpr;
    c.height = H * dpr;
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, H);
    const css = getComputedStyle(c);
    const col = (v: string) => css.getPropertyValue(v).trim();

    // Liquidity per epoch.
    for (const e of epochs) {
      const max = Math.max(...e.bins.map((b) => b.liquidityUsd), 1e-12);
      const x0 = xOf(Math.max(e.start, geo.t0));
      const x1 = xOf(Math.min(e.end, geo.t1));
      for (const b of e.bins) {
        if (b.liquidityUsd <= 0) continue;
        g.fillStyle = col("--series-1");
        g.globalAlpha = 0.18 + 0.62 * (b.liquidityUsd / max);
        g.fillRect(x0, yOf(b.binId), Math.max(1, x1 - x0), Math.max(1, binH - (binH > 4 ? 1 : 0)));
      }
    }
    g.globalAlpha = 1;

    // Out-of-range tint.
    const colW = plotW / Math.max(1, path.length);
    g.fillStyle = col("--loss");
    for (const p of path) {
      const e = geo.epochAt(p.t);
      if (p.closeBin < e.minBin || p.closeBin > e.maxBin) {
        g.globalAlpha = 0.1;
        g.fillRect(xOf(p.t), PAD.t, Math.max(1, colW), plotH);
      }
    }
    g.globalAlpha = 1;

    // Price band and close line.
    g.fillStyle = col("--price-path");
    g.globalAlpha = 0.28;
    for (const p of path) g.fillRect(xOf(p.t), yOf(p.highBin), Math.max(1, colW), Math.max(1, yOf(p.lowBin) - yOf(p.highBin) + binH));
    g.globalAlpha = 1;
    g.strokeStyle = col("--price-path");
    g.lineWidth = 1.5;
    g.beginPath();
    path.forEach((p, i) => {
      const x = xOf(p.t) + colW / 2;
      const y = yOf(p.closeBin) + binH / 2;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.stroke();

    // Rebalance markers.
    g.strokeStyle = col("--text-secondary");
    g.fillStyle = col("--text-primary");
    g.lineWidth = 1;
    for (const e of epochs.slice(1)) {
      const x = Math.round(xOf(e.start)) + 0.5;
      g.globalAlpha = 0.5;
      g.beginPath();
      g.moveTo(x, PAD.t);
      g.lineTo(x, PAD.t + plotH);
      g.stroke();
      g.globalAlpha = 1;
      g.beginPath();
      g.moveTo(x, PAD.t);
      g.lineTo(x + 4, PAD.t + 5);
      g.lineTo(x, PAD.t + 10);
      g.lineTo(x - 4, PAD.t + 5);
      g.closePath();
      g.fill();
    }

    // Axes.
    g.fillStyle = col("--text-tertiary");
    g.font = `12px ${getComputedStyle(c).fontFamily}`;
    g.textAlign = "right";
    g.textBaseline = "middle";
    const ticks = 5;
    for (let k = 0; k <= ticks; k++) {
      const bin = Math.round(geo.lo + ((geo.hi - geo.lo) * k) / ticks);
      g.fillText(fmtPrice(binPrice(bin, pool.fee.binStep, pool.decimalsX, pool.decimalsY)), PAD.l - 8, yOf(bin) + binH / 2);
    }
    g.textAlign = "center";
    g.textBaseline = "top";
    const days = Math.max(1, Math.round((geo.t1 - geo.t0) / 86400));
    const step = Math.max(1, Math.ceil(days / Math.max(2, Math.floor(plotW / 90)))) * 86400;
    for (let t = Math.ceil(geo.t0 / 86400) * 86400; t <= geo.t1; t += step) g.fillText(shortDate(t), xOf(t), H - PAD.b + 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, path, epochs, geo, pool]);

  const onMove = (e: React.MouseEvent) => {
    const rect = canvas.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < PAD.l || x > w - PAD.r || y < PAD.t || y > PAD.t + plotH) return setHover(null);
    const t = geo.t0 + ((x - PAD.l) / plotW) * (geo.t1 - geo.t0);
    let i = path.findIndex((p) => p.t > t) - 1;
    if (i < 0) i = path.length - 1;
    const bin = Math.floor(geo.hi - ((y - PAD.t) / plotH) * (geo.hi - geo.lo + 1)) + 1;
    setHover({ x, y, i, bin });
  };

  const hp = hover ? path[hover.i] : null;
  const he = hp ? geo.epochAt(hp.t) : null;
  const myLiq = he && hover ? (he.bins.find((b) => b.binId === hover.bin)?.liquidityUsd ?? 0) : 0;
  const inRange = hp && he ? hp.closeBin >= he.minBin && hp.closeBin <= he.maxBin : false;

  return (
    <Card
      title="Price path vs your liquidity"
      subtitle="Each column is a slice of time; each row a price bin. Blue is where your liquidity sat, the white line is the price."
      right={
        <div className="hidden items-center gap-3 text-[12px] text-ink-2 lg:flex" aria-label="Legend">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-3 rounded-sm" style={{ background: "var(--series-1)" }} aria-hidden />
            Your liquidity
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full bg-[var(--price-path)]" aria-hidden />
            Price
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-3 rounded-sm" style={{ background: "color-mix(in oklab, var(--loss) 35%, transparent)" }} aria-hidden />
            Out of range
          </span>
          <span className="flex items-center gap-1.5">
            <span className="text-ink" aria-hidden>◆</span>
            Rebalance
          </span>
        </div>
      }
      bodyClassName="px-3 pb-3 pt-3"
    >
      <div ref={wrap} className="relative w-full">
        <canvas
          ref={canvas}
          style={{ width: w, height: H }}
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
          role="img"
          aria-label={`Heatmap of price bins over time with ${epochs.length} liquidity placements`}
        />
        {hover && hp && he ? (
          <>
            <div className="pointer-events-none absolute w-px bg-ink-3/60" style={{ left: hover.x, top: PAD.t, height: plotH }} />
            <div
              className="pointer-events-none absolute z-10 min-w-[220px] rounded-sm border border-line-strong bg-surface-2/95 px-3 py-2.5 text-[12px] shadow-xl backdrop-blur"
              style={{ left: Math.min(hover.x + 14, w - 240), top: Math.max(4, hover.y - 70) }}
            >
              <div className="mb-1.5 text-ink-3">{dateTime(hp.t)}</div>
              <Row k="Close price" v={`${fmtPrice(binPrice(hp.closeBin, pool.fee.binStep, pool.decimalsX, pool.decimalsY))} ${symbolY}`} />
              <Row k="Active bin" v={String(hp.closeBin)} />
              <Row k="Your range" v={`${he.minBin} → ${he.maxBin}`} />
              <Row k="Status" v={inRange ? "In range" : "Out of range"} />
              <div className="my-1.5 border-t border-line" />
              <Row k={`Bin ${hover.bin}`} v={`${fmtPrice(binPrice(hover.bin, pool.fee.binStep, pool.decimalsX, pool.decimalsY))} ${symbolY}`} />
              <Row k="Your liquidity here" v={myLiq > 0 ? usd(myLiq) : "none"} />
            </div>
          </>
        ) : null}
      </div>
    </Card>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-3 py-0.5">
      <span className="text-ink-2">{k}</span>
      <span className="num ml-auto text-ink">{v}</span>
    </div>
  );
}
