"use client";

import { useEffect, useRef, useState } from "react";
import type { SimOptions, SimResult, Strategy } from "@binwise/engine";
import type { BacktestPayload } from "./types";

type State = { result: SimResult | null; running: boolean; error: string | null; ms: number | null };

/**
 * Runs the engine in a Web Worker. The latest request wins; older results are dropped.
 * Re-runs are debounced so dragging a slider stays smooth.
 */
export function useSimulation(
  payload: BacktestPayload | null,
  strategy: Strategy,
  opts: Omit<SimOptions, "feeCalibration">,
  calibrate: boolean,
): State {
  const worker = useRef<Worker | null>(null);
  const ready = useRef<Promise<void> | null>(null);
  const seq = useRef(0);
  const [state, setState] = useState<State>({ result: null, running: false, error: null, ms: null });

  useEffect(() => {
    if (!payload) return;
    const w = new Worker(new URL("./sim.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    ready.current = new Promise((resolve) => {
      const onReady = (e: MessageEvent) => {
        if (e.data?.type === "ready") {
          w.removeEventListener("message", onReady);
          resolve();
        }
      };
      w.addEventListener("message", onReady);
    });
    w.postMessage({ type: "init", id: 0, candles: payload.candles, pool: payload.pool, feeTargets: payload.feeTargets });
    w.addEventListener("message", (e: MessageEvent) => {
      const d = e.data;
      if (d.id !== seq.current) return;
      if (d.type === "result") setState({ result: d.result, running: false, error: null, ms: d.ms });
      if (d.type === "error") setState((s) => ({ ...s, running: false, error: d.error }));
    });
    return () => {
      w.terminate();
      worker.current = null;
    };
  }, [payload]);

  const key = JSON.stringify([strategy, opts, calibrate]);
  useEffect(() => {
    if (!payload) return;
    const id = ++seq.current;
    setState((s) => ({ ...s, running: true }));
    const timer = setTimeout(async () => {
      await ready.current;
      worker.current?.postMessage({ type: "run", id, strategy, opts, calibrate });
    }, 60);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload, key]);

  return state;
}
