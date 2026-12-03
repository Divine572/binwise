import "server-only";
import { createClients, readFixtureManifest, type MeteoraPool } from "@binwise/data";
import type { PairGroup, PoolCard } from "./types";

type Clients = ReturnType<typeof createClients>;
let clients: Clients | undefined;

/** One set of clients per server process, so the rate limiters are shared across requests. */
export function getClients(): Clients {
  clients ??= createClients(process.env);
  return clients;
}

export function toCard(p: MeteoraPool, demo = false): PoolCard {
  return {
    address: p.address,
    name: p.name,
    symbolX: p.token_x.symbol,
    symbolY: p.token_y.symbol,
    mintX: p.token_x.address,
    mintY: p.token_y.address,
    binStep: p.pool_config.bin_step,
    baseFeePct: p.pool_config.base_fee_pct,
    tvlUsd: p.tvl,
    volume24hUsd: p.volume?.["24h"] ?? 0,
    fees24hUsd: p.fees?.["24h"] ?? 0,
    priceNow: p.current_price,
    ...(demo ? { demo } : {}),
  };
}

/** Attach Coingecko token logos. Never throws: a card without a logo falls back to a monogram. */
export async function withLogos(cards: PoolCard[]): Promise<PoolCard[]> {
  try {
    const imgs = await getClients().coingecko.tokenImages(cards.flatMap((c) => [c.mintX, c.mintY]));
    return cards.map((c) => ({ ...c, logoX: imgs[c.mintX] ?? null, logoY: imgs[c.mintY] ?? null }));
  } catch {
    return cards;
  }
}

export const pairKey = (a: string, b: string) => [a, b].sort().join(":");

/** Group cards by unordered token pair, keeping the orientation of the pair's largest pool. */
export function groupByPair(cards: PoolCard[]): PairGroup[] {
  const map = new Map<string, PairGroup>();
  for (const c of cards) {
    const key = pairKey(c.mintX, c.mintY);
    let g = map.get(key);
    if (!g) {
      g = {
        key,
        name: c.name,
        symbolX: c.symbolX,
        symbolY: c.symbolY,
        mintX: c.mintX,
        mintY: c.mintY,
        logoX: c.logoX ?? null,
        logoY: c.logoY ?? null,
        tvlUsd: 0,
        volume24hUsd: 0,
        fees24hUsd: 0,
        pools: [],
      };
      map.set(key, g);
    }
    g.tvlUsd += c.tvlUsd;
    g.volume24hUsd += c.volume24hUsd;
    g.fees24hUsd += c.fees24hUsd;
    g.pools.push(c);
    if (c.demo) g.demo = true;
  }
  for (const g of map.values()) g.pools.sort((a, b) => b.tvlUsd - a.tvlUsd);
  return [...map.values()];
}

export async function demoPools(): Promise<PoolCard[]> {
  const { meteora } = getClients();
  const manifest = await readFixtureManifest();
  const out: PoolCard[] = [];
  for (const m of manifest) {
    try {
      out.push(toCard(await meteora.getPool(m.address), true));
    } catch {
      // fixture without pool snapshot: skip
    }
  }
  return out;
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
