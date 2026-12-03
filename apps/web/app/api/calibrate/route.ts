import type { NextRequest } from "next/server";
import { runCalibration, type CalibrationEvent } from "@binwise/data";
import { errorMessage, getClients } from "@/lib/server";

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Calibration report for one wallet, streamed as NDJSON: stage messages, the episode count, one line
 * per pool as its replays finish, then the full report. Needs a Coingecko key (minute history).
 */
/** First loads page through minute history; give serverless hosts room (Vercel caps by plan). */
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const wallet = (req.nextUrl.searchParams.get("wallet") ?? "").trim();
  const days = Math.min(30, Math.max(3, Number(req.nextUrl.searchParams.get("days") ?? 14) || 14));
  if (!ADDRESS.test(wallet)) return Response.json({ error: "That doesn't look like a Solana address." }, { status: 400 });
  const { coingecko, meteora, offline } = getClients();
  if (offline) {
    return Response.json(
      { error: "Calibration replays live pool history, so it needs COINGECKO_API_KEY. The saved results on the methodology page work without one." },
      { status: 503 },
    );
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: CalibrationEvent | { type: "error"; message: string }) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        await runCalibration(coingecko, meteora, wallet, { daysBack: days }, send);
      } catch (e) {
        send({ type: "error", message: errorMessage(e) });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
