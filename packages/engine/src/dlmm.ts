/**
 * Core Meteora DLMM bin math.
 *
 * Source of truth: @meteora-ag/dlmm 1.9.14
 *   - getPriceOfBinByBinId(binId, binStep) = (1 + binStep / BASIS_POINT_MAX) ^ binId   (price per lamport)
 *   - price per token = price per lamport * 10^(decimalsX - decimalsY)                  (see getC / fromPricePerLamport)
 * Price is always "token Y per token X" (X = base, Y = quote in Meteora's pair naming, e.g. SOL-USDC).
 */

export const BASIS_POINT_MAX = 10_000;

/** Price of one lamport of X in lamports of Y at a bin. */
export function binPricePerLamport(binId: number, binStep: number): number {
  return Math.pow(1 + binStep / BASIS_POINT_MAX, binId);
}

/** Price of one whole X token in whole Y tokens at a bin. */
export function binPrice(binId: number, binStep: number, decimalsX: number, decimalsY: number): number {
  return binPricePerLamport(binId, binStep) * Math.pow(10, decimalsX - decimalsY);
}

export type Rounding = "floor" | "ceil" | "nearest";

/**
 * Bin id for a per-token price. "floor" returns the bin whose price is the greatest bin price <= price,
 * so a market price inside [P(b), P(b+1)) maps to bin b. A small epsilon absorbs float error at exact bin prices.
 */
export function binIdFromPrice(
  price: number,
  binStep: number,
  decimalsX: number,
  decimalsY: number,
  rounding: Rounding = "floor",
): number {
  if (!(price > 0) || !Number.isFinite(price)) throw new Error(`invalid price ${price}`);
  const perLamport = price / Math.pow(10, decimalsX - decimalsY);
  const raw = Math.log(perLamport) / Math.log(1 + binStep / BASIS_POINT_MAX);
  const eps = 1e-9;
  if (rounding === "floor") return Math.floor(raw + eps);
  if (rounding === "ceil") return Math.ceil(raw - eps);
  return Math.round(raw);
}

/** Where a price sits inside its bin, in log space: 0 at P(b), approaching 1 at P(b+1). */
export function fractionWithinBin(
  price: number,
  binId: number,
  binStep: number,
  decimalsX: number,
  decimalsY: number,
): number {
  const lo = binPrice(binId, binStep, decimalsX, decimalsY);
  const f = Math.log(price / lo) / Math.log(1 + binStep / BASIS_POINT_MAX);
  return Math.min(1, Math.max(0, f));
}

/**
 * Bin range for a +/- rangePct band around a center bin. Upper edge covers center * (1 + r),
 * lower edge covers center * (1 - r). Returns inclusive bin ids.
 */
export function rangeToBins(centerBin: number, rangePct: number, binStep: number): { minBin: number; maxBin: number } {
  if (!(rangePct > 0) || rangePct >= 1) throw new Error(`rangePct must be in (0, 1), got ${rangePct}`);
  const step = Math.log(1 + binStep / BASIS_POINT_MAX);
  const up = Math.max(0, Math.round(Math.log(1 + rangePct) / step));
  const down = Math.max(0, Math.round(-Math.log(1 - rangePct) / step));
  return { minBin: centerBin - down, maxBin: centerBin + up };
}
