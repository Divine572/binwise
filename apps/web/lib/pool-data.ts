"use client";

import { useEffect, useState } from "react";
import type { LiquidityAssumption, Strategy } from "@binwise/engine";
import type { Controls } from "@/components/strategy-panel";
import { DEFAULT_CONTROLS } from "@/components/strategy-panel";
import type { BacktestPayload } from "./types";

export const PERIODS = ["7", "14", "30"] as const;
export type Period = (typeof PERIODS)[number];
export const LOAD_STEPS = [
  "Reading pool parameters from Meteora",
  "Fetching minute candles from Coingecko",
  "Matching volume to Meteora's daily totals",
  "Preparing the replay",
];

/** Loads a pool's backtest payload (candles, fee params, calibration targets) from our API. */
export function usePoolPayload(address: string, days: Period) {
  const [payload, setPayload] = useState<BacktestPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    setStep(0);
    const ticker = setInterval(() => setStep((s) => Math.min(LOAD_STEPS.length - 1, s + 1)), 4500);
    fetch(`/api/backtest?address=${address}&days=${days}`, { signal: ctrl.signal })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
        setPayload(j as BacktestPayload);
      })
      .catch((e) => {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      })
      .finally(() => {
        clearInterval(ticker);
        setLoading(false);
      });
    return () => {
      ctrl.abort();
      clearInterval(ticker);
    };
  }, [address, days]);

  return { payload, error, loading, step };
}

export function toStrategy(c: Pick<Controls, "shape" | "rangePct" | "rebalanceKind" | "rebalanceMinutes" | "rebalanceCostBps" | "txCostUsd" | "depositUsd">): Strategy {
  return {
    shape: c.shape,
    rangePct: c.rangePct / 100,
    rebalance:
      c.rebalanceKind === "never"
        ? { kind: "never" }
        : c.rebalanceKind === "outOfRange"
          ? { kind: "outOfRange", afterMinutes: c.rebalanceMinutes }
          : { kind: "interval", minutes: c.rebalanceMinutes },
    rebalanceCostBps: c.rebalanceCostBps,
    txCostUsd: c.txCostUsd,
    depositUsd: c.depositUsd,
  };
}

export function toLiquidity(c: Pick<Controls, "liquidityKind" | "spreadBins" | "activeSharePct">, tvlUsd: number): LiquidityAssumption {
  return c.liquidityKind === "tvl" ? { kind: "tvl", tvlUsd, spreadBins: c.spreadBins } : { kind: "activeShare", share: c.activeSharePct / 100 };
}

/** Strategy fields carried in the URL, so a grid row opens in the backtest and results can be shared. */
const Q: Record<string, keyof Controls> = {
  shape: "shape",
  range: "rangePct",
  rb: "rebalanceKind",
  rbm: "rebalanceMinutes",
  bps: "rebalanceCostBps",
  tx: "txCostUsd",
  dep: "depositUsd",
  spread: "spreadBins",
};

export function controlsToQuery(c: Partial<Controls>): string {
  const q = new URLSearchParams();
  for (const [k, f] of Object.entries(Q)) if (c[f] !== undefined) q.set(k, String(c[f]));
  if (c.calibrate === false) q.set("cal", "0");
  return q.toString();
}

export function controlsFromQuery(sp: URLSearchParams): Controls {
  const c: Controls = { ...DEFAULT_CONTROLS };
  const num = (k: string) => {
    const v = Number(sp.get(k));
    return sp.has(k) && Number.isFinite(v) && v >= 0 ? v : undefined;
  };
  const shape = sp.get("shape");
  if (shape === "spot" || shape === "curve" || shape === "bidask") c.shape = shape;
  const rb = sp.get("rb");
  if (rb === "never" || rb === "outOfRange" || rb === "interval") c.rebalanceKind = rb;
  const range = num("range");
  if (range !== undefined && range > 0 && range <= 90) c.rangePct = range;
  c.rebalanceMinutes = num("rbm") ?? c.rebalanceMinutes;
  c.rebalanceCostBps = num("bps") ?? c.rebalanceCostBps;
  c.txCostUsd = num("tx") ?? c.txCostUsd;
  c.depositUsd = num("dep") || c.depositUsd;
  c.spreadBins = num("spread") || c.spreadBins;
  if (sp.get("cal") === "0") c.calibrate = false;
  return c;
}

/** Backtest window from the URL (?days=), so a grid run opens in the backtest on the same data. */
export function periodFromQuery(sp: URLSearchParams): Period {
  const d = sp.get("days");
  return (PERIODS as readonly string[]).includes(d ?? "") ? (d as Period) : "7";
}
