"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { defaultNetwork, rpcUrl, type Network } from "@/lib/solana";

const NetworkCtx = createContext<{ network: Network; setNetwork: (n: Network) => void }>({ network: "mainnet-beta", setNetwork: () => {} });
export const useNetwork = () => useContext(NetworkCtx);

/**
 * Wallets are discovered through the Wallet Standard (Phantom, Solflare, Backpack and others register
 * themselves), so no adapter list is needed. The network only matters for opening a position.
 */
export function Providers({ children }: { children: ReactNode }) {
  const [network, setNetworkState] = useState<Network>(defaultNetwork());
  useEffect(() => {
    const saved = localStorage.getItem("binwise:network");
    if (saved === "devnet" || saved === "mainnet-beta") setNetworkState(saved);
  }, []);
  const setNetwork = (n: Network) => {
    setNetworkState(n);
    localStorage.setItem("binwise:network", n);
  };
  const [origin, setOrigin] = useState<string | undefined>(undefined);
  useEffect(() => setOrigin(window.location.origin), []);
  const endpoint = useMemo(() => rpcUrl(network, origin), [network, origin]);
  return (
    <NetworkCtx.Provider value={{ network, setNetwork }}>
      <ConnectionProvider endpoint={endpoint} config={{ commitment: "confirmed" }}>
        <WalletProvider wallets={[]} autoConnect>
          {children}
        </WalletProvider>
      </ConnectionProvider>
    </NetworkCtx.Provider>
  );
}
