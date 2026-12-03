import type { NextRequest } from "next/server";
import { errorMessage, getClients, toCard, withLogos } from "@/lib/server";

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Every pool of one token pair: each bin step and base-fee tier, largest TVL first. */
export async function GET(req: NextRequest) {
  const a = req.nextUrl.searchParams.get("a") ?? "";
  const b = req.nextUrl.searchParams.get("b") ?? "";
  if (!ADDRESS.test(a) || !ADDRESS.test(b)) return Response.json({ error: "Expected two token mints" }, { status: 400 });
  const { meteora, offline } = getClients();
  if (offline) return Response.json({ pools: [], offline: true });
  try {
    const pools = await meteora.pairPools(a, b, 500, 100);
    return Response.json({ pools: await withLogos(pools.map((p) => toCard(p))) });
  } catch (e) {
    return Response.json({ error: errorMessage(e) }, { status: 502 });
  }
}
