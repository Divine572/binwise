/**
 * One-off research: read real LbPair accounts for the top DLMM pools (by 24h volume) and tabulate their
 * variable-fee parameters by bin step. Uses ceil(N/100) getMultipleAccounts calls on the public RPC.
 *   pnpm tsx scripts/research-fee-params.ts [count=300]
 * Layout from the @meteora-ag/dlmm 1.9.14 IDL (LbPair = 8-byte discriminator, StaticParameters, VariableParameters, ...).
 */
const count = Number(process.argv[2] ?? 300);
const RPC = process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.includes("mainnet") ? process.env.NEXT_PUBLIC_SOLANA_RPC_URL : "https://api.mainnet-beta.solana.com";
const DISC = Buffer.from([33, 11, 49, 98, 181, 101, 177, 13]);

type ApiPool = { address: string; name: string; pool_config: { bin_step: number; base_fee_pct: number; protocol_fee_pct: number }; volume: { "24h": number } };
const url = `https://dlmm.datapi.meteora.ag/pools?page=1&page_size=${count}&sort_by=${encodeURIComponent("volume_24h:desc")}`;
const pools = ((await (await fetch(url)).json()) as { data: ApiPool[] }).data;

export type Decoded = {
  baseFactor: number; filterPeriod: number; decayPeriod: number; reductionFactor: number;
  variableFeeControl: number; maxVolatilityAccumulator: number; protocolShare: number; baseFeePowerFactor: number;
  activeId: number; binStep: number;
};
function decode(b: Buffer): Decoded {
  if (!b.subarray(0, 8).equals(DISC)) throw new Error("not an LbPair account");
  return {
    baseFactor: b.readUInt16LE(8), filterPeriod: b.readUInt16LE(10), decayPeriod: b.readUInt16LE(12), reductionFactor: b.readUInt16LE(14),
    variableFeeControl: b.readUInt32LE(16), maxVolatilityAccumulator: b.readUInt32LE(20),
    protocolShare: b.readUInt16LE(32), baseFeePowerFactor: b.readUInt8(34),
    activeId: b.readInt32LE(76), binStep: b.readUInt16LE(80),
  };
}

const rows: (Decoded & { name: string; address: string; apiBaseFeePct: number; apiProtocolPct: number })[] = [];
for (let i = 0; i < pools.length; i += 100) {
  const chunk = pools.slice(i, i + 100);
  const res = await fetch(RPC!, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getMultipleAccounts", params: [chunk.map((p) => p.address), { encoding: "base64" }] }),
  });
  const j = (await res.json()) as { result: { value: ({ data: [string, string] } | null)[] } };
  j.result.value.forEach((acc, k) => {
    const p = chunk[k]!;
    if (!acc) return;
    try {
      const d = decode(Buffer.from(acc.data[0], "base64"));
      if (d.binStep !== p.pool_config.bin_step) throw new Error(`bin step mismatch ${d.binStep} vs ${p.pool_config.bin_step}`);
      rows.push({ ...d, name: p.name, address: p.address, apiBaseFeePct: p.pool_config.base_fee_pct, apiProtocolPct: p.pool_config.protocol_fee_pct });
    } catch (e) {
      console.error(p.name, (e as Error).message);
    }
  });
}

// Check our base-fee reading against the API's base_fee_pct.
const baseMismatch = rows.filter((r) => Math.abs((r.baseFactor * r.binStep * 10 * 10 ** r.baseFeePowerFactor) / 1e7 - r.apiBaseFeePct) > 1e-9);
console.log(`decoded ${rows.length}/${pools.length} pools; base-fee mismatches vs API: ${baseMismatch.length}`);

const byStep = new Map<number, Map<string, number>>();
for (const r of rows) {
  const key = JSON.stringify({ vfc: r.variableFeeControl, maxVA: r.maxVolatilityAccumulator, filter: r.filterPeriod, decay: r.decayPeriod, red: r.reductionFactor });
  const m = byStep.get(r.binStep) ?? new Map();
  m.set(key, (m.get(key) ?? 0) + 1);
  byStep.set(r.binStep, m);
}
for (const [step, m] of [...byStep].sort((a, b) => a[0] - b[0])) {
  console.log(`binStep ${step}:`);
  for (const [k, n] of [...m].sort((a, b) => b[1] - a[1])) console.log(`   ${n}x ${k}`);
}
const shares = new Map<string, number>();
for (const r of rows) shares.set(`onchain ${r.protocolShare}bps / api ${r.apiProtocolPct}%`, (shares.get(`onchain ${r.protocolShare}bps / api ${r.apiProtocolPct}%`) ?? 0) + 1);
console.log("protocol share:", Object.fromEntries(shares));
for (const n of ["SOL-USDC", "STONK-SOL"]) {
  const r = rows.find((x) => x.name === n);
  if (r) console.log(n, JSON.stringify(r));
}
