import type { NextRequest } from "next/server";
import { HttpError } from "@binwise/data";
import { errorMessage, getClients, toCard, withLogos } from "@/lib/server";

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Search DLMM pools by pair name or token, or resolve a pasted pool address. */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < 2) return Response.json({ pools: [] });
  const { meteora } = getClients();
  try {
    if (ADDRESS.test(q)) {
      try {
        return Response.json({ pools: await withLogos([toCard(await meteora.getPool(q))]) });
      } catch (e) {
        if (e instanceof HttpError && e.status === 404) {
          // Not a pool address: maybe a token mint, fall through to search.
        } else throw e;
      }
    }
    const pools = await meteora.searchPools(q, 12);
    pools.sort((a, b) => (b.volume?.["24h"] ?? 0) - (a.volume?.["24h"] ?? 0));
    return Response.json({ pools: await withLogos(pools.filter((p) => !p.is_blacklisted).map((p) => toCard(p))) });
  } catch (e) {
    return Response.json({ error: errorMessage(e) }, { status: 502 });
  }
}
