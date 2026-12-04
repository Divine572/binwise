"use client";

import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { shortAddress } from "@/lib/format";

/** Opens the wallet picker from anywhere (e.g. the open-position flow). */
export function openWalletPicker() {
  window.dispatchEvent(new Event("binwise:connect"));
}

export function WalletButton() {
  const { wallets, wallet, publicKey, connected, connecting, select, connect, disconnect } = useWallet();
  const [picker, setPicker] = useState(false);
  const [menu, setMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const open = () => setPicker(true);
    window.addEventListener("binwise:connect", open);
    return () => window.removeEventListener("binwise:connect", open);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);
  // select() then connect() once the adapter is set.
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (pending && wallet && !connected && !connecting) {
      setPending(false);
      connect().catch((e: Error) => setErr(e.message || "Connection was rejected"));
    }
  }, [pending, wallet, connected, connecting, connect]);
  useEffect(() => {
    if (connected) setPicker(false);
  }, [connected]);

  const installed = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);

  if (connected && publicKey) {
    const addr = publicKey.toBase58();
    return (
      <div ref={menuRef} className="relative">
        <button
          type="button"
          onClick={() => setMenu(!menu)}
          aria-expanded={menu}
          className="flex h-8 items-center gap-2 rounded-xs border border-line-strong bg-surface-2 px-3 text-[13px] font-medium text-ink hover:border-ink-3"
        >
          {wallet?.adapter.icon ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={wallet.adapter.icon} alt="" width={16} height={16} />
          ) : null}
          <span className="num">{shortAddress(addr)}</span>
        </button>
        {menu ? (
          <div className="absolute right-0 top-[calc(100%+6px)] z-50 w-[220px] rounded-sm border border-line-strong bg-surface-2 py-1 text-[13px] shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            <Link href={`/calibrate?wallet=${addr}`} onClick={() => setMenu(false)} className="block px-3 py-2 text-ink hover:bg-surface-3">
              Calibrate this wallet
            </Link>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(addr);
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
              }}
              className="block w-full px-3 py-2 text-left text-ink hover:bg-surface-3"
            >
              {copied ? "Copied" : "Copy address"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenu(false);
                disconnect();
              }}
              className="block w-full border-t border-line px-3 py-2 text-left text-ink-2 hover:bg-surface-3"
            >
              Disconnect
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setErr(null);
          setPicker(true);
        }}
        className="h-8 rounded-xs border border-line-strong bg-surface-2 px-3.5 text-[13px] font-medium text-ink hover:border-ink-3"
      >
        {connecting ? "Connecting…" : "Connect wallet"}
      </button>
      {/* Portalled to <body>: the sticky header is its own stacking context, so a modal inside it
          would sit under the open-position dialog that asks for a wallet. */}
      {picker ? createPortal(
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Connect a wallet" onClick={() => setPicker(false)}>
          <div className="w-full max-w-[380px] rounded-md border border-line-strong bg-surface-1" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center border-b border-line px-4 py-3">
              <h2 className="text-[15px] font-semibold">Connect a wallet</h2>
              <button type="button" onClick={() => setPicker(false)} className="ml-auto grid size-8 place-items-center rounded-xs text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Close">
                ✕
              </button>
            </div>
            <div className="p-2">
              {installed.length ? (
                installed.map((w) => (
                  <button
                    key={w.adapter.name}
                    type="button"
                    onClick={() => {
                      setErr(null);
                      select(w.adapter.name);
                      setPending(true);
                    }}
                    className="flex h-12 w-full items-center gap-3 rounded-xs px-3 text-left text-[14px] text-ink hover:bg-surface-2"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={w.adapter.icon} alt="" width={24} height={24} />
                    {w.adapter.name}
                    <span className="ml-auto text-[12px] text-ink-3">Detected</span>
                  </button>
                ))
              ) : (
                <div className="px-3 py-4 text-[13px] text-ink-2">
                  No Solana wallet found in this browser. Install{" "}
                  <a className="text-accent hover:underline" href="https://phantom.com" target="_blank" rel="noreferrer">
                    Phantom
                  </a>
                  ,{" "}
                  <a className="text-accent hover:underline" href="https://solflare.com" target="_blank" rel="noreferrer">
                    Solflare
                  </a>{" "}
                  or{" "}
                  <a className="text-accent hover:underline" href="https://backpack.app" target="_blank" rel="noreferrer">
                    Backpack
                  </a>
                  , then reload.
                </div>
              )}
              {err ? <p className="px-3 pb-2 text-[13px] text-loss">{err}</p> : null}
            </div>
            <p className="border-t border-line px-4 py-3 text-[12px] leading-snug text-ink-3">
              Binwise only reads your address, and asks for a signature when you open a position. You can also calibrate any wallet by pasting its address.
            </p>
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
