/**
 * Builds the add-liquidity transaction for a backtested strategy with Meteora's SDK
 * (@meteora-ag/dlmm 1.9.14): a new position over the strategy's bin range around the pool's live
 * active bin, filled with the strategy's shape. Shared by the open-position dialog and the devnet
 * end-to-end script, so what the script proves on-chain is what the button sends.
 *
 * RPC use is kept to what the SDK needs: the pool account, its bin array bitmap and reserves (one
 * DLMM.create), plus the blockhash. No program scans.
 */
import DLMM, { DEFAULT_BIN_PER_POSITION, StrategyType } from "@meteora-ag/dlmm";
import { Keypair, PublicKey, type Connection, type Transaction } from "@solana/web3.js";
import BN from "bn.js";
import { rangeToBins, type Shape } from "@binwise/engine";

export const SHAPE_TO_STRATEGY: Record<Shape, StrategyType> = {
  spot: StrategyType.Spot,
  curve: StrategyType.Curve,
  bidask: StrategyType.BidAsk,
};

/** The SDK's default position width; wider ranges need several positions. */
export const MAX_BINS = Number(DEFAULT_BIN_PER_POSITION.toString()) || 70;

export type PoolSnapshot = {
  dlmm: DLMM;
  activeBin: number;
  /** Human price, quote per base, at the active bin. */
  price: number;
  binStep: number;
  decimalsX: number;
  decimalsY: number;
  mintX: string;
  mintY: string;
};

export async function loadPool(connection: Connection, pool: string, cluster: "mainnet-beta" | "devnet"): Promise<PoolSnapshot> {
  const dlmm = await DLMM.create(connection, new PublicKey(pool), { cluster });
  const active = await dlmm.getActiveBin();
  return {
    dlmm,
    activeBin: active.binId,
    price: Number(active.pricePerToken),
    binStep: dlmm.lbPair.binStep,
    decimalsX: dlmm.tokenX.mint.decimals,
    decimalsY: dlmm.tokenY.mint.decimals,
    mintX: dlmm.tokenX.publicKey.toBase58(),
    mintY: dlmm.tokenY.publicKey.toBase58(),
  };
}

/** Bin range for a ±rangePct strategy around the live active bin, using the same rounding as the engine. */
export function planRange(snap: Pick<PoolSnapshot, "activeBin" | "binStep">, rangePct: number) {
  const { minBin, maxBin } = rangeToBins(snap.activeBin, rangePct, snap.binStep);
  return { minBin, maxBin, bins: maxBin - minBin + 1 };
}

export function toBaseUnits(amount: number, decimals: number): BN {
  if (!(amount > 0)) return new BN(0);
  // Avoid float drift: format to the token's decimals and parse as an integer string.
  const [w, f = ""] = amount.toFixed(decimals).split(".");
  return new BN((w ?? "0") + f.padEnd(decimals, "0"));
}

export async function buildOpenPositionTx(args: {
  snap: PoolSnapshot;
  user: PublicKey;
  shape: Shape;
  minBin: number;
  maxBin: number;
  amountX: number;
  amountY: number;
  slippagePct?: number;
}): Promise<{ tx: Transaction; position: Keypair }> {
  const { snap } = args;
  if (args.maxBin - args.minBin + 1 > MAX_BINS) throw new Error(`A single position holds at most ${MAX_BINS} bins; narrow the range.`);
  if (!(args.amountX > 0) && !(args.amountY > 0)) throw new Error("Enter an amount of at least one token.");
  const position = Keypair.generate();
  const tx = await snap.dlmm.initializePositionAndAddLiquidityByStrategy({
    positionPubKey: position.publicKey,
    user: args.user,
    totalXAmount: toBaseUnits(args.amountX, snap.decimalsX),
    totalYAmount: toBaseUnits(args.amountY, snap.decimalsY),
    strategy: { minBinId: args.minBin, maxBinId: args.maxBin, strategyType: SHAPE_TO_STRATEGY[args.shape] },
    slippage: args.slippagePct ?? 1,
  });
  return { tx, position };
}
