/**
 * End-to-end check of the open-position flow, through the same builder the app uses.
 *
 *   pnpm open-test                      devnet SOL/USDC pool
 *   pnpm open-test --mainnet [pool]     mainnet pool (simulation only, never sends)
 *
 * Devnet: if the throwaway wallet in .cache/devnet-test-keypair.json holds at least 0.1 SOL (fund it at
 * https://faucet.solana.com, the RPC faucet is closed), the script opens a real position, reads it back
 * from chain, then withdraws and closes it. Otherwise, and always on mainnet, it builds the same
 * transaction for an address that already holds SOL and has the cluster execute it with signature
 * checks off (simulateTransaction), which runs the Meteora program against live pool state.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, sendAndConfirmTransaction, VersionedTransaction } from "@solana/web3.js";
import BN from "bn.js";
import { buildOpenPositionTx, loadPool, MAX_BINS, planRange } from "../apps/web/lib/open-position";

const args = process.argv.slice(2);
const mainnet = args.includes("--mainnet");
const cluster = mainnet ? "mainnet-beta" : "devnet";
const POOL = args.find((a) => !a.startsWith("--")) ?? (mainnet ? "5rCf1DM8LjKTw4YqhnoLcngyZYeNnQqztScTogYHAS6" : "HjpPxUVfHe7GWtj1LkQaH3Dyj8Xbi548pQBNzq1v7ADd");
const conn = new Connection(mainnet ? "https://api.mainnet-beta.solana.com" : (process.env.DEVNET_RPC ?? "https://api.devnet.solana.com"), "confirmed");
const KEY = ".cache/devnet-test-keypair.json";

const snap = await loadPool(conn, POOL, cluster);
console.log(`${cluster} pool ${POOL}: active bin ${snap.activeBin}, price ${snap.price.toFixed(4)}, bin step ${snap.binStep}, max bins per position ${MAX_BINS}`);
// SOL only: bins at and above the active bin hold the base token, so a one-sided SOL deposit fits there.
const minBin = snap.activeBin;
const maxBin = planRange(snap, 0.02).maxBin;
const amountX = 0.05;

await mkdir(".cache", { recursive: true });
const wallet = existsSync(KEY) ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(KEY, "utf8")))) : Keypair.generate();
if (!existsSync(KEY)) await writeFile(KEY, JSON.stringify([...wallet.secretKey]));
const funded = !mainnet && (await conn.getBalance(wallet.publicKey)) >= 0.1 * LAMPORTS_PER_SOL;

if (funded) {
  const { tx, position } = await buildOpenPositionTx({ snap, user: wallet.publicKey, shape: "spot", minBin, maxBin, amountX, amountY: 0 });
  const sig = await sendAndConfirmTransaction(conn, tx, [wallet, position], { commitment: "confirmed" });
  console.log(`opened ${position.publicKey.toBase58()} over bins ${minBin}..${maxBin}: https://solscan.io/tx/${sig}?cluster=devnet`);
  const { userPositions } = await snap.dlmm.getPositionsByUserAndLbPair(wallet.publicKey);
  const mine = userPositions.find((p) => p.publicKey.equals(position.publicKey));
  if (!mine) throw new Error("position not found after opening");
  const d = mine.positionData;
  console.log(`on chain: bins ${d.lowerBinId}..${d.upperBinId}, X ${Number(d.totalXAmount) / 10 ** snap.decimalsX}`);
  if (d.lowerBinId !== minBin || d.upperBinId !== maxBin) throw new Error("bin range on chain does not match the plan");
  const closeTxs = await snap.dlmm.removeLiquidity({ position: position.publicKey, user: wallet.publicKey, fromBinId: d.lowerBinId, toBinId: d.upperBinId, bps: new BN(10_000), shouldClaimAndClose: true });
  for (const t of Array.isArray(closeTxs) ? closeTxs : [closeTxs]) {
    const s = await sendAndConfirmTransaction(conn, t, [wallet], { commitment: "confirmed" });
    console.log(`withdrew and closed: https://solscan.io/tx/${s}?cluster=devnet`);
  }
  console.log("open-position flow (real send): OK");
} else {
  if (!mainnet) console.log(`test wallet ${wallet.publicKey.toBase58()} is unfunded (fund it at https://faucet.solana.com for a real send); simulating instead`);
  // Someone who already holds SOL on this cluster: the fee payer of a recent transaction on the pool.
  const sigs = await conn.getSignaturesForAddress(new PublicKey(POOL), { limit: 40 });
  let payer: PublicKey | null = null;
  for (const s of sigs) {
    // Newer transaction versions can't be decoded by web3.js 1.x; skip them.
    const t = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 }).catch(() => null);
    const k = t?.transaction.message.staticAccountKeys[0];
    if (k && (await conn.getBalance(k)) > 0.2 * LAMPORTS_PER_SOL) {
      payer = k;
      break;
    }
  }
  if (!payer) throw new Error("no funded address found to simulate as");
  const { tx } = await buildOpenPositionTx({ snap, user: payer, shape: "spot", minBin, maxBin, amountX, amountY: 0 });
  tx.feePayer = payer;
  tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  const vtx = new VersionedTransaction(tx.compileMessage());
  const sim = await conn.simulateTransaction(vtx, { sigVerify: false, replaceRecentBlockhash: true });
  const logs = sim.value.logs ?? [];
  const ok = !sim.value.err && logs.some((l) => /Instruction: (InitializePosition|AddLiquidityByStrategy)/.test(l));
  console.log(`simulated as ${payer.toBase58()}: ${sim.value.err ? `error ${JSON.stringify(sim.value.err)}` : "no error"}, ${sim.value.unitsConsumed} compute units`);
  for (const l of logs.filter((x) => /Instruction:|failed|error/i.test(x)).slice(0, 12)) console.log("  " + l);
  if (!ok) throw new Error("simulation failed");
  console.log(`open-position flow (${cluster} simulation): OK`);
}
