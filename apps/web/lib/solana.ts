export type Network = "mainnet-beta" | "devnet";

const PUBLIC_RPC: Record<Network, string> = {
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
  devnet: "https://api.devnet.solana.com",
};

/**
 * NEXT_PUBLIC_SOLANA_RPC_URL overrides the endpoint for the network named in NEXT_PUBLIC_SOLANA_NETWORK.
 * Otherwise mainnet goes through our same-origin relay (/api/rpc), because the public mainnet endpoint
 * refuses many browser requests; devnet's public endpoint is called directly.
 */
export function rpcUrl(network: Network, origin?: string): string {
  const envNet = (process.env.NEXT_PUBLIC_SOLANA_NETWORK as Network | undefined) ?? "mainnet-beta";
  const custom = process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
  if (custom && envNet === network) return custom;
  if (network === "mainnet-beta" && origin) return `${origin}/api/rpc?cluster=mainnet-beta`;
  return PUBLIC_RPC[network];
}

/** Poll for confirmation instead of a websocket subscription (the relay is HTTP only). */
export async function confirmSignature(
  connection: { getSignatureStatuses: (s: string[]) => Promise<{ value: ({ err: unknown; confirmationStatus?: string } | null)[] }>; getBlockHeight: () => Promise<number> },
  signature: string,
  lastValidBlockHeight: number,
): Promise<void> {
  for (;;) {
    const { value } = await connection.getSignatureStatuses([signature]);
    const st = value[0];
    if (st?.err) throw new Error(`Transaction failed on chain: ${JSON.stringify(st.err)}`);
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return;
    if ((await connection.getBlockHeight()) > lastValidBlockHeight) throw new Error("The transaction expired before it confirmed. Nothing was spent; try again.");
    await new Promise((r) => setTimeout(r, 1500));
  }
}

export function defaultNetwork(): Network {
  return process.env.NEXT_PUBLIC_SOLANA_NETWORK === "devnet" ? "devnet" : "mainnet-beta";
}

export function explorerTx(sig: string, network: Network): string {
  return `https://solscan.io/tx/${sig}${network === "devnet" ? "?cluster=devnet" : ""}`;
}

export function explorerAccount(addr: string, network: Network): string {
  return `https://solscan.io/account/${addr}${network === "devnet" ? "?cluster=devnet" : ""}`;
}
