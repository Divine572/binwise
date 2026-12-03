/**
 * Infers the bin path a candle took. Only open/high/low/close are known, so the order of the high and
 * low is an assumption:
 *   "byDirection" (default): up candle (close >= open) goes O -> L -> H -> C, down candle goes O -> H -> L -> C
 *   "OLHC" / "OHLC": force one order for every candle
 * The path visits every bin between the waypoints, one step at a time.
 */

export type PathAssumption = "byDirection" | "OLHC" | "OHLC";

export type BinVisit = { binId: number; dir: -1 | 0 | 1 };

export function waypointOrder(
  o: number,
  h: number,
  l: number,
  c: number,
  assumption: PathAssumption,
): [number, number, number, number] {
  const lowFirst = assumption === "OLHC" || (assumption === "byDirection" && c >= o);
  return lowFirst ? [o, l, h, c] : [o, h, l, c];
}

/** Bin path through waypoint bins, consecutive duplicates removed. dir is the move into that bin (0 for the first). */
export function binPath(waypoints: readonly number[]): BinVisit[] {
  const out: BinVisit[] = [];
  if (waypoints.length === 0) return out;
  let cur = waypoints[0]!;
  out.push({ binId: cur, dir: 0 });
  for (let i = 1; i < waypoints.length; i++) {
    const target = waypoints[i]!;
    while (cur !== target) {
      const d = target > cur ? 1 : -1;
      cur += d;
      out.push({ binId: cur, dir: d });
    }
  }
  return out;
}
