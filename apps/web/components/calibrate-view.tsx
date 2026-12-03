"use client";

import type { CalibrationEvent, CalibrationPoolResult, CalibrationReport } from "@binwise/data";
import { useWallet } from "@solana/wallet-adapter-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { shortAddress } from "@/lib/format";
import { CalibrationReportView } from "./calibration/report";
import { Segmented } from "./ui";

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Public wallets found on-chain by sampling DLMM liquidity transactions (see scripts/find-lp-wallets). */
export const EXAMPLE_WALLETS = [
  { address: "6GhV21gqm7aCZ9GotZzfLAXhP3oKQjdRpxjkp9NjFf1m", note: "SOL-USDC bin 10, many short positions" },
  { address: "Ctdv9n6ZsaBmC2UEo8geXJJeRjhDm3kabiJoZBPncFro", note: "SOL-USDC, 51-bin ranges" },
  { address: "7MaMT2v8Y7XLhbgd1CvEMWve5cearmZe9TcXD6JHXdsS", note: "memecoin pools, wide bin steps" },
  { address: "4Jiduy9iFWpP9PivB4Fc7oHJb6HH182bd4w5X1HEw2aZ", note: "single-bin range orders" },
];

type Status = { stages: string[]; episodes: { total: number; pools: number } | null; pools: CalibrationPoolResult[] };

export function CalibrateView() {
  const sp = useSearchParams();
  const router = useRouter();
  const { publicKey } = useWallet();
  const [input, setInput] = useState(sp.get("wallet") ?? "");
  const [days, setDays] = useState<"7" | "14" | "30">(() => {
    const d = sp.get("days");
    return d === "7" || d === "30" ? d : "14";
  });
  // The wallet of the report on screen (or running), so changing the window re-runs it.
  const [ranWallet, setRanWallet] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [report, setReport] = useState<CalibrationReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  const run = useCallback(
    async (wallet: string, d: string) => {
      if (!ADDRESS.test(wallet)) {
        setError("That doesn't look like a Solana address.");
        return;
      }
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      setRunning(true);
      setError(null);
      setReport(null);
      setStatus({ stages: [], episodes: null, pools: [] });
      setRanWallet(wallet);
      router.replace(`/calibrate?wallet=${wallet}&days=${d}`, { scroll: false });
      try {
        const r = await fetch(`/api/calibrate?wallet=${wallet}&days=${d}`, { signal: c.signal });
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
            const e = JSON.parse(line) as CalibrationEvent | { type: "error"; message: string };
            if (e.type === "stage") setStatus((s) => s && { ...s, stages: [...s.stages, e.message] });
            if (e.type === "episodes") setStatus((s) => s && { ...s, episodes: { total: e.total, pools: e.pools } });
            if (e.type === "pool") setStatus((s) => s && { ...s, pools: [...s.pools, e.result] });
            if (e.type === "done") setReport(e.report);
            if (e.type === "error") throw new Error(e.message);
          }
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      } finally {
        setRunning(false);
      }
    },
    [router],
  );

  // A wallet in the URL (from the wallet menu or a shared link) runs straight away.
  const started = useRef(false);
  useEffect(() => {
    const w = sp.get("wallet");
    if (!started.current && w && ADDRESS.test(w)) {
      started.current = true;
      run(w, days);
    }
  }, [sp, run, days]);

  const rows = report ? report.pools.flatMap((p) => p.rows) : [];
  const failed = report ? report.pools.filter((p) => p.error) : [];

  return (
    <div className="mx-auto max-w-[1440px] px-4 pt-8 sm:px-5">
      <div className="max-w-[760px]">
        <h1 className="font-display text-[32px] font-semibold leading-[1.05] text-ink">Calibration report</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
          Replays a wallet&apos;s real, closed Meteora DLMM liquidity bin by bin, over the same minutes and bins it actually held, and compares the fees the model credits
          with the fees the wallet actually claimed. This is how far to trust the backtests.
        </p>
      </div>

      <form
        className="mt-6 flex flex-wrap items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(input.trim(), days);
        }}
      >
        <label className="flex h-11 min-w-[280px] flex-1 items-center gap-3 rounded-sm border border-line-strong bg-surface-1 px-3.5 focus-within:border-accent-strong">
          <span className="text-[13px] text-ink-3">Wallet</span>
          <input
            id="calibrate-wallet"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Paste any Solana address"
            spellCheck={false}
            className="num h-full min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-3 sm:text-[14px]"
          />
        </label>
        {publicKey ? (
          <button
            type="button"
            onClick={() => {
              const a = publicKey.toBase58();
              setInput(a);
              run(a, days);
            }}
            className="h-11 rounded-sm border border-line-strong px-3.5 text-[13px] text-ink-2 hover:border-ink-3 hover:text-ink"
          >
            Use my wallet ({shortAddress(publicKey.toBase58())})
          </button>
        ) : null}
        <div className="w-[250px]">
          <Segmented ariaLabel="Look-back window" value={days} onChange={(d) => {
              setDays(d);
              if (ranWallet) run(ranWallet, d);
            }} options={["7", "14", "30"].map((d) => ({ value: d as "7" | "14" | "30", label: `${d} days` }))} />
        </div>
        <button
          type="submit"
          disabled={running}
          className="h-11 rounded-sm bg-accent-strong px-5 text-[14px] font-semibold text-white hover:bg-[#2a7bd6] disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-ink-3"
        >
          {running ? "Replaying…" : "Run report"}
        </button>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
        <span>Public LP wallets to try:</span>
        {EXAMPLE_WALLETS.map((w) => (
          <button
            key={w.address}
            type="button"
            onClick={() => {
              setInput(w.address);
              run(w.address, days);
            }}
            className="h-8 rounded-xs border border-line px-2.5 text-ink-2 hover:border-ink-3 hover:text-ink"
          >
            <span className="num">{shortAddress(w.address)}</span> <span className="text-ink-3">· {w.note}</span>
          </button>
        ))}
      </div>

      <div className="mt-6">
        {error ? (
          <div className="rounded-md border border-loss/40 bg-loss/[0.06] p-5 text-[13px] text-ink-2">
            <div className="text-[15px] font-semibold text-ink">Couldn&apos;t build the report</div>
            <p className="mt-1">{error}</p>
          </div>
        ) : null}
        {running && status ? <Progress status={status} /> : null}
        {report && !running ? (
          rows.length ? (
            <>
              <CalibrationReportView
                rows={rows}
                skipped={report.skipped}
                spreadBins={report.assumptions.spreadBins}
                impliedSpreadBins={report.stats.impliedSpreadBins}
              />
              <Assumptions report={report} failed={failed} />
            </>
          ) : (
            <div className="rounded-md border border-line bg-surface-1 p-5 text-[13px] text-ink-2">
              <div className="text-[15px] font-semibold text-ink">No closed liquidity to replay in the last {report.daysBack} days</div>
              <p className="mt-1">
                Meteora shows no closed DLMM positions for this wallet in that window
                {Object.keys(report.skipped).length ? ", or every one was skipped (see the reasons below)" : ""}. Try a longer window or another wallet.
              </p>
              {failed.map((f) => (
                <p key={f.pool} className="mt-2 text-loss">
                  {shortAddress(f.pool)}: {f.error}
                </p>
              ))}
            </div>
          )
        ) : null}
        {!report && !running && !error ? <EmptyState /> : null}
      </div>
    </div>
  );
}

function Progress({ status }: { status: Status }) {
  const done = status.pools.length;
  const total = status.episodes?.pools ?? 0;
  return (
    <div className="rounded-md border border-line bg-surface-1 p-5">
      <div className="text-[15px] font-semibold">
        {status.episodes ? `Replaying ${status.episodes.total} episodes across ${status.episodes.pools} pools` : "Reading the wallet's positions"}
      </div>
      <div className="mt-3 h-1.5 w-full bg-surface-3">
        <div className="h-full bg-accent-strong transition-[width]" style={{ width: `${total ? (done / total) * 100 : 8}%` }} />
      </div>
      <ul className="mt-3 space-y-1 text-[13px]">
        {status.pools.map((p) => (
          <li key={p.pool} className="text-ink-2">
            {p.error ? (
              <span className="text-loss">
                {shortAddress(p.pool)} skipped: {p.error}
              </span>
            ) : (
              <>
                {p.name} <span className="text-ink-3">bin {p.binStep}</span>: {p.rows.length} replayed
              </>
            )}
          </li>
        ))}
        {status.stages.length ? <li className="text-ink-3">{status.stages[status.stages.length - 1]}…</li> : null}
      </ul>
      <p className="mt-3 text-[12px] text-ink-3">Pools whose minute history isn&apos;t cached yet take up to half a minute each.</p>
    </div>
  );
}

function Assumptions({ report, failed }: { report: CalibrationReport; failed: CalibrationPoolResult[] }) {
  return (
    <div className="mt-5 rounded-md border border-line bg-surface-1 p-5 text-[13px] leading-relaxed text-ink-2">
      <h3 className="text-[14px] font-semibold text-ink">How each episode is replayed</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>The exact bin ids of the position and the exact add and withdraw times, from Meteora&apos;s position history.</li>
        <li>The deposited token amounts, laid out as Meteora&apos;s spot shape. The real shape isn&apos;t recorded by the API.</li>
        <li>Other LPs&apos; liquidity: the pool&apos;s TVL today spread over ±{report.assumptions.spreadBins} bins. Historical per-bin liquidity isn&apos;t available.</li>
        <li>Actual fees are the claim_fee events Meteora recorded for that episode, in USD at claim time.</li>
        <li>Episodes held under {report.assumptions.minSeconds / 60} minutes, topped up or partly withdrawn are left out; at most {report.assumptions.maxEpisodes} of the newest are replayed.</li>
      </ul>
      {failed.length ? <p className="mt-3 text-loss">{failed.length} pool(s) couldn&apos;t be replayed: {failed.map((f) => `${shortAddress(f.pool)} (${f.error})`).join("; ")}</p> : null}
      <p className="mt-3 text-ink-3">Generated {new Date(report.generatedAt).toUTCString()}.</p>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="grid gap-5 rounded-md border border-dashed border-line-strong p-6 text-[13px] text-ink-2 md:grid-cols-3">
      {[
        ["1. Find the liquidity", "Every closed DLMM position the wallet held in the window, split into episodes: one deposit through the withdrawal that emptied it."],
        ["2. Replay it", "The same pool, bins, minutes and deposit, through the same engine as the backtests."],
        ["3. Compare", "Simulated fees against the fees the wallet actually claimed, with the median error and bias."],
      ].map(([k, v]) => (
        <div key={k}>
          <div className="font-medium text-ink">{k}</div>
          <p className="mt-1 leading-relaxed">{v}</p>
        </div>
      ))}
    </div>
  );
}
