import type { NextRequest } from "next/server";
import { loadBacktestInput, readFixtureManifest } from "@binwise/data";
import { errorMessage, getClients, toCard, withLogos } from "@/lib/server";
import type { BacktestPayload, CandleRow } from "@/lib/types";

const DAY = 86400;

/**
 * Backtest input for one pool: minute candles (price of X in Y, USD volume, quote USD price), pool fee
 * config and Meteora's real daily fee rates. The browser runs the simulation itself.
 * Without an API key only the committed fixture pools are available, over their fixed ranges.
 */
export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address") ?? "";
  const days = Math.min(30, Math.max(1, Number(req.nextUrl.searchParams.get("days") ?? 7) || 7));
  const { coingecko, meteora, offline } = getClients();

  let from: number;
  let to: number;
  let snapshotAt: string | undefined;
  const fixture = (await readFixtureManifest()).find((m) => m.address === address);
  if (offline) {
    if (!fixture) {
      return Response.json(
        { error: "Live data needs a COINGECKO_API_KEY. Without one, only the demo pools can be backtested." },
        { status: 400 },
      );
    }
    ({ from, to, snapshotAt } = fixture);
  } else {
    to = Math.floor(Date.now() / 1000 / 3600) * 3600;
    from = to - days * DAY;
  }

  const cg0 = { ...coingecko.stats };
  const m0 = { ...meteora.stats };
  try {
    const input = await loadBacktestInput(coingecko, meteora, address, from, to);
    const mPool = await meteora.getPool(address);
    const candles: CandleRow[] = input.candles.map((c) => [c.t, c.o, c.h, c.l, c.c, c.volumeUsd, c.quoteUsd ?? 1]);
    const payload: BacktestPayload = {
      mode: offline ? "demo" : "live",
      pool: input.pool,
      feeTargets: input.feeTargets,
      candles,
      card: (await withLogos([toCard(mPool, Boolean(fixture))]))[0]!,
      meta: {
        from,
        to,
        coverage: input.meta.coverage,
        volumeSource: input.meta.volumeSource,
        volumeScaleMedian: input.meta.volumeScaleMedian,
        protocolShare: input.meta.protocolShare,
        feeParamDefaults: input.meta.feeParamDefaults,
        warnings: input.meta.warnings,
        ...(snapshotAt ? { snapshotAt } : {}),
        apiCalls: {
          coingecko: coingecko.stats.network - cg0.network,
          coingeckoCached: coingecko.stats.cacheHits - cg0.cacheHits,
          meteora: meteora.stats.network - m0.network,
          meteoraCached: meteora.stats.cacheHits - m0.cacheHits,
        },
      },
    };
    return Response.json(payload);
  } catch (e) {
    return Response.json({ error: errorMessage(e) }, { status: 502 });
  }
}
