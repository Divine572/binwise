import type { NextRequest } from "next/server";

/**
 * Same-origin JSON-RPC relay for the open-position flow. The public mainnet endpoint refuses many
 * browser requests (403), so the browser talks to us and we forward to the configured endpoint.
 * Only the read and send methods the Meteora SDK and the wallet flow need are allowed; no scans.
 * Setting NEXT_PUBLIC_SOLANA_RPC_URL makes the browser call that endpoint directly instead.
 */
const UPSTREAM: Record<string, string> = {
  "mainnet-beta": process.env.SOLANA_RPC_URL_MAINNET ?? "https://api.mainnet-beta.solana.com",
  devnet: process.env.SOLANA_RPC_URL_DEVNET ?? "https://api.devnet.solana.com",
};

const ALLOWED = new Set([
  "getAccountInfo",
  "getMultipleAccounts",
  "getBalance",
  "getLatestBlockhash",
  "getRecentBlockhash",
  "getSlot",
  "getEpochInfo",
  "getClockSysvar",
  "getMinimumBalanceForRentExemption",
  "getTokenAccountBalance",
  "getTokenAccountsByOwner",
  "getParsedTokenAccountsByOwner",
  "getSignatureStatuses",
  "getFeeForMessage",
  "getRecentPrioritizationFees",
  "simulateTransaction",
  "sendTransaction",
  "isBlockhashValid",
  "getBlockHeight",
  "getGenesisHash",
  "getVersion",
]);

type RpcCall = { method?: string };

export async function POST(req: NextRequest) {
  const cluster = req.nextUrl.searchParams.get("cluster") ?? "mainnet-beta";
  const upstream = UPSTREAM[cluster];
  if (!upstream) return Response.json({ error: "unknown cluster" }, { status: 400 });
  const text = await req.text();
  if (text.length > 1_500_000) return Response.json({ error: "request too large" }, { status: 413 });
  let body: RpcCall | RpcCall[];
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const calls = Array.isArray(body) ? body : [body];
  if (calls.length > 20 || calls.some((c) => !c.method || !ALLOWED.has(c.method))) {
    return Response.json({ jsonrpc: "2.0", error: { code: -32601, message: "Method not allowed through this relay" }, id: null }, { status: 403 });
  }
  const r = await fetch(upstream, { method: "POST", headers: { "content-type": "application/json" }, body: text });
  return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
