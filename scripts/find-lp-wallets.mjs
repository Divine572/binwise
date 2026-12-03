// Find public wallets to calibrate against: signers of DLMM liquidity instructions (add, remove, close)
// in recent transactions of busy pools, kept only if Meteora shows closed positions spanning several bins
// held for an hour or more (real LPs rather than single-bin range orders).
//   node scripts/find-lp-wallets.mjs > wallets.json
// Uses the public mainnet RPC (getSignaturesForAddress + getTransaction, rate-limited) and Meteora's API.
const RPC = "https://api.mainnet-beta.solana.com";
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const rpc = async (method, params) => {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (r.status === 429) { await sleep(2000 * (i + 1)); continue; }
    const j = await r.json(); if (j.error) throw new Error(JSON.stringify(j.error)); return j.result;
  }
  throw new Error("429");
};
const pools = (await fetch("https://dlmm.datapi.meteora.ag/pools?page=1&page_size=30&sort_by=volume_24h:desc&filter_by=tvl>=300000%20%26%26%20is_blacklisted=false").then((r) => r.json())).data.map((p) => p.address);
const signers = new Set();
for (const pool of pools.slice(0, 14)) {
  const sigs = (await rpc("getSignaturesForAddress", [pool, { limit: 300 }]).catch(() => [])).filter((s) => !s.err);
  let n = 0;
  for (const s of sigs) {
    if (n >= 70) break; n++;
    const tx = await rpc("getTransaction", [s.signature, { maxSupportedTransactionVersion: 0, encoding: "json" }]).catch(() => null);
    await sleep(150);
    if (!tx) continue;
    const logs = (tx.meta?.logMessages ?? []).join("\n");
    if (/Instruction: (AddLiquidityByStrategy|AddLiquidityByStrategy2|RemoveLiquidityByRange|RemoveLiquidityByRange2|ClosePosition|ClosePosition2|RemoveLiquidity)\b/.test(logs)) {
      const k = tx.transaction.message.accountKeys[0];
      signers.add(typeof k === "string" ? k : k.pubkey);
    }
  }
  console.error(`pool ${pool.slice(0, 6)} scanned, signers so far ${signers.size}`);
}
const good = [];
for (const w of signers) {
  const pf = await fetch(`https://dlmm.datapi.meteora.ag/portfolio?user=${w}&page=1&page_size=50&days_back=14`).then((r) => r.json()).catch(() => null);
  if (!pf?.pools?.length) continue;
  let wide = 0, total = 0;
  for (const p of pf.pools.slice(0, 4)) {
    const r = await fetch(`https://dlmm.datapi.meteora.ag/positions/${p.poolAddress}/pnl?user=${w}&status=closed&page=1&page_size=50`).then((r) => r.json()).catch(() => null);
    for (const x of r?.positions ?? []) { total++; if (x.upperBinId - x.lowerBinId >= 4 && (x.closedAt - x.createdAt) >= 3600) wide++; }
    await sleep(60);
  }
  console.error(w, "positions", pf.totalPositions, "wide&long", wide, "/", total);
  if (wide >= 3) good.push({ wallet: w, wide, total, pools: pf.pools.length });
}
console.log(JSON.stringify(good, null, 1));
