import type { NextRequest } from "next/server";
import { runCohort, type CohortEvent } from "@binwise/data";
import type { Strategy } from "@binwise/engine";
import { errorMessage, getClients } from "@/lib/server";

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function num(sp: URLSearchParams, k: string, def: number, lo: number, hi: number): number {
  const v = Number(sp.get(k));
  return sp.has(k) && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
}

/** Strategy from the same URL keys the backtest page uses (shape, range, rb, rbm, bps, tx, dep). */
function strategyFrom(sp: URLSearchParams): Strategy {
  const shape = sp.get("shape");
  const rb = sp.get("rb");
  const rbm = num(sp, "rbm", 30, 1, 10_080);
  return {
    shape: shape === "curve" || shape === "bidask" ? shape : "spot",
    rangePct: num(sp, "range", 10, 0.5, 90) / 100,
    rebalance: rb === "outOfRange" ? { kind: "outOfRange", afterMinutes: rbm } : rb === "interval" ? { kind: "interval", minutes: rbm } : { kind: "never" },
    rebalanceCostBps: num(sp, "bps", 10, 0, 500),
    txCostUsd: num(sp, "tx", 0.05, 0, 10),
    depositUsd: num(sp, "dep", 10_000, 1, 1e8),
  };
}

/**
 * Survivorship-free cohort run, streamed as NDJSON: stage messages, the fixed cohort (chosen by
 * creation date, dead pools included), one row per pool replay, then the summary.
 */
/** First loads page through minute history; give serverless hosts room (Vercel caps by plan). */
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const quote = (sp.get("quote") ?? "").trim();
  if (!ADDRESS.test(quote)) return Response.json({ error: "Pass the quote token mint as ?quote=." }, { status: 400 });
  const { coingecko, meteora, offline } = getClients();
  if (offline) {
    return Response.json({ error: "The cohort test lists and replays pools that aren't in the demo snapshot, so it needs COINGECKO_API_KEY." }, { status: 503 });
  }
  const minAgeDays = num(sp, "min", 14, 8, 180);
  const maxAgeDays = Math.max(minAgeDays + 3, num(sp, "max", 45, 11, 365));
  const opts = {
    quoteMint: quote,
    strategy: strategyFrom(sp),
    activeShare: num(sp, "share", 5, 0.1, 100) / 100,
    minAgeDays,
    maxAgeDays,
    limit: Math.round(num(sp, "limit", 16, 4, 30)),
    windowDays: 7,
  };
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: CohortEvent | { type: "error"; message: string }) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        await runCohort(coingecko, meteora, opts, send);
      } catch (e) {
        send({ type: "error", message: errorMessage(e) });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
