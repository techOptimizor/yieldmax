"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { useMemo } from "react";

export function Providers({ children }: { children: React.ReactNode }) {
  // All browser RPC traffic goes through our server (/api/rpc), which uses SOLANA_RPC_URL.
  // Public endpoints answer browser requests with 403, and a keyed URL must not reach the page.
  const endpoint = useMemo(() => (typeof window === "undefined" ? "http://localhost/api/rpc" : `${window.location.origin}/api/rpc`), []);
  // Empty list: Phantom, Solflare, Backpack etc. register themselves via Wallet Standard.
  const wallets = useMemo(() => [], []);
  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
