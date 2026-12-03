import { connection } from "next/server";
import { demoPools, errorMessage, getClients, groupByPair, toCard, withLogos } from "@/lib/server";
import type { PoolCard } from "@/lib/types";

/**
 * Landing-page pairs: top DLMM pools by 24h volume grouped by token pair, plus the offline demo set.
 * Each group lists the pools that made the cut; /api/pools/pair fills in the rest on expand.
 */
export async function GET() {
  await connection();
  const { meteora, offline } = getClients();
  const demo = await demoPools();
  if (offline) return Response.json({ mode: "demo", groups: groupByPair(await withLogos(demo)) });
  try {
    const top = await meteora.listPools("volume_24h:desc", "tvl>=20000 && is_blacklisted=false", 150);
    const seen = new Set(demo.map((d) => d.address));
    const cards: PoolCard[] = await withLogos([...demo, ...top.filter((p) => !seen.has(p.address)).map((p) => toCard(p))]);
    const groups = groupByPair(cards).sort((a, b) => Number(Boolean(b.demo)) - Number(Boolean(a.demo)) || b.volume24hUsd - a.volume24hUsd);
    return Response.json({ mode: "live", groups: groups.slice(0, 40) });
  } catch (e) {
    return Response.json({ mode: "demo", groups: groupByPair(demo), warning: errorMessage(e) });
  }
}
