/**
 * Find devnet DLMM pools a user can actually deposit into: wrapped SOL against Circle's devnet USDC
 * (faucet.circle.com). One getProgramAccounts call filtered by both mints. Dev script only.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import DLMM from "@meteora-ag/dlmm";
import bs58 from "bs58";

const conn = new Connection(process.env.DEVNET_RPC ?? "https://api.devnet.solana.com", "confirmed");
const PROGRAM = new PublicKey("LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo");
const WSOL = new PublicKey("So11111111111111111111111111111111111111112");
const USDC_DEV = new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
const disc = bs58.encode(Buffer.from([33, 11, 49, 98, 181, 101, 177, 13]));

for (const [x, y] of [[WSOL, USDC_DEV], [USDC_DEV, WSOL]] as const) {
  const accs = await conn.getProgramAccounts(PROGRAM, {
    filters: [{ memcmp: { offset: 0, bytes: disc } }, { memcmp: { offset: 88, bytes: x.toBase58() } }, { memcmp: { offset: 120, bytes: y.toBase58() } }],
    dataSlice: { offset: 76, length: 6 },
  });
  console.log(`${x.toBase58().slice(0, 4)}/${y.toBase58().slice(0, 4)}: ${accs.length} pools`);
  for (const a of accs.slice(0, 25)) {
    try {
      const d = await DLMM.create(conn, a.pubkey, { cluster: "devnet" });
      const active = await d.getActiveBin();
      const rx = Number(d.tokenX.amount) / 10 ** d.tokenX.mint.decimals;
      const ry = Number(d.tokenY.amount) / 10 ** d.tokenY.mint.decimals;
      console.log(a.pubkey.toBase58(), "binStep", d.lbPair.binStep, "price", Number(active.pricePerToken).toFixed(4), "reserves", rx.toFixed(3), ry.toFixed(2), "status", d.lbPair.status);
    } catch (e) {
      console.log(a.pubkey.toBase58(), "unreadable", (e as Error).message.slice(0, 60));
    }
  }
}
