/**
 * Liquidity shapes, matching the on-chain strategy deposits built by @meteora-ag/dlmm 1.9.14
 * (src/dlmm/helpers/rebalance/liquidity_strategy/{spot,curve,bidAsk}.ts with favorXInActiveBin = false).
 *
 * The SDK deposits, per bin, a quote-denominated amount that is linear in the distance from the active bin:
 *   bid side (bins <= active, hold Y):  amountY(bin)          = y0 + deltaY * (active - bin)
 *   ask side (bins >  active, hold X):  amountX(bin) * P(bin) = x0 + deltaX * (bin - active)
 * so "liquidity" (quote value at the bin's own price, L = P*x + y) per bin follows these weights:
 *   spot:   delta = 0                                   -> flat
 *   curve:  deltaY = -y0 / (active - minBin + 1),
 *           deltaX = -x0 / (maxBin - active)            -> peaks at the active bin, falls to ~0 at the edges
 *   bidask: y0 = deltaY * (bidEnd - active + 1)... i.e.
 *           w = bidEnd - bin + 1 on the bid side, bin - askStart + 1 on the ask side
 *                                                       -> lowest near the active bin, highest at the edges
 * One liquidity scale is used across both sides (a balanced deposit).
 */

export type Shape = "spot" | "curve" | "bidask";

export type BinWeight = { binId: number; weight: number };

export function shapeWeights(shape: Shape, minBin: number, maxBin: number, activeBin: number): BinWeight[] {
  if (maxBin < minBin) throw new Error("maxBin < minBin");
  const out: BinWeight[] = [];
  const bidEnd = Math.min(maxBin, activeBin);
  const askStart = Math.max(minBin, activeBin + 1);
  for (let b = minBin; b <= maxBin; b++) {
    const bid = b <= activeBin;
    let w: number;
    switch (shape) {
      case "spot":
        w = 1;
        break;
      case "curve":
        if (bid) w = 1 - (activeBin - b) / (activeBin - minBin + 1);
        else w = maxBin > activeBin ? 1 - (b - activeBin) / (maxBin - activeBin) : 1;
        break;
      case "bidask":
        w = bid ? bidEnd - b + 1 : b - askStart + 1;
        break;
    }
    out.push({ binId: b, weight: Math.max(0, w) });
  }
  const total = out.reduce((a, x) => a + x.weight, 0);
  if (total <= 0) return out.map((x) => ({ ...x, weight: 1 }));
  return out;
}
