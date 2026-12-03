"use client";

import type { Strategy } from "@binwise/engine";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { useEffect, useState } from "react";
import { price as fmtPrice, shortAddress, usd } from "@/lib/format";
import type { PoolSnapshot } from "@/lib/open-position";
import { confirmSignature, explorerAccount, explorerTx, type Network } from "@/lib/solana";
import type { PoolCard } from "@/lib/types";
import { useNetwork } from "./providers";
import { Segmented } from "./ui";
import { openWalletPicker } from "./wallet-button";

/** Devnet SOL/USDC (Circle devnet USDC) DLMM pool anyone can deposit into with faucet tokens. */
const DEVNET_POOL = process.env.NEXT_PUBLIC_DEVNET_POOL ?? "HjpPxUVfHe7GWtj1LkQaH3Dyj8Xbi548pQBNzq1v7ADd";
const WSOL = "So11111111111111111111111111111111111111112";

type Live = { snap: PoolSnapshot; minBin: number; maxBin: number; bins: number; symX: string; symY: string };
type Phase = { kind: "idle" } | { kind: "building" } | { kind: "signing" } | { kind: "confirming"; sig: string } | { kind: "done"; sig: string; position: string } | { kind: "error"; message: string };

export function OpenPositionDialog({
  open,
  onClose,
  strategy,
  card,
  quoteUsd,
  feesPerDayUsd,
}: {
  open: boolean;
  onClose: () => void;
  strategy: Strategy;
  card: PoolCard;
  quoteUsd: number;
  feesPerDayUsd: number | null;
}) {
  const { network, setNetwork } = useNetwork();
  const { connection } = useConnection();
  const { publicKey, connected, sendTransaction } = useWallet();
  const [live, setLive] = useState<Live | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [amountX, setAmountX] = useState("");
  const [amountY, setAmountY] = useState("");
  const [bal, setBal] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const pool = network === "devnet" ? DEVNET_POOL : card.address;

  // Load the live pool (active bin, decimals) with the SDK, then plan the range around it.
  useEffect(() => {
    if (!open) return;
    let off = false;
    setLive(null);
    setLoadErr(null);
    setPhase({ kind: "idle" });
    (async () => {
      try {
        const mod = await import("@/lib/open-position");
        const snap = await mod.loadPool(connection, pool, network);
        const r = mod.planRange(snap, strategy.rangePct);
        const devnet = network === "devnet";
        const symX = devnet ? (snap.mintX === WSOL ? "SOL" : "X") : card.symbolX;
        const symY = devnet ? (snap.mintY === WSOL ? "SOL" : "USDC") : card.symbolY;
        if (!off) setLive({ snap, ...r, symX, symY });
      } catch (e) {
        if (!off) setLoadErr((e as Error).message || "Couldn't read the pool");
      }
    })();
    return () => {
      off = true;
    };
  }, [open, pool, network, connection, strategy.rangePct, card.symbolX, card.symbolY]);

  // Prefill amounts from the backtest deposit: spot splits value by bins on each side of the price.
  useEffect(() => {
    if (!live) return;
    const depositQuote = (network === "devnet" ? Math.min(strategy.depositUsd, 20) : strategy.depositUsd) / Math.max(quoteUsd, 1e-9);
    const yShare = Math.min(1, Math.max(0, (live.snap.activeBin - live.minBin + 0.5) / live.bins));
    const y = depositQuote * yShare;
    const x = (depositQuote * (1 - yShare)) / live.snap.price;
    setAmountY(y > 0 ? y.toPrecision(6) : "0");
    setAmountX(x > 0 ? x.toPrecision(6) : "0");
  }, [live, network, strategy.depositUsd, quoteUsd]);

  // Wallet balances of both tokens (one call per token).
  useEffect(() => {
    if (!live || !publicKey) return setBal({ x: null, y: null });
    let off = false;
    const read = async (mint: string, decimals: number) => {
      if (mint === WSOL) return (await connection.getBalance(publicKey)) / 1e9;
      const r = await connection.getParsedTokenAccountsByOwner(publicKey, { mint: new PublicKey(mint) });
      return r.value.reduce((a, acc) => a + Number(acc.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0) || (decimals ? 0 : 0);
    };
    Promise.all([read(live.snap.mintX, live.snap.decimalsX), read(live.snap.mintY, live.snap.decimalsY)])
      .then(([x, y]) => !off && setBal({ x, y }))
      .catch(() => !off && setBal({ x: null, y: null }));
    return () => {
      off = true;
    };
  }, [live, publicKey, connection, phase.kind]);

  const x = Number(amountX) || 0;
  const y = Number(amountY) || 0;
  const valueQuote = live ? x * live.snap.price + y : 0;
  const tooWide = live ? live.bins > 70 : false;
  const short = (bal.x !== null && x > bal.x) || (bal.y !== null && y > bal.y);
  const busy = phase.kind === "building" || phase.kind === "signing" || phase.kind === "confirming";
  const binPriceOf = (b: number) => (live ? live.snap.price * (1 + live.snap.binStep / 10_000) ** (b - live.snap.activeBin) : 0);

  async function submit() {
    if (!live || !publicKey) return;
    try {
      setPhase({ kind: "building" });
      const mod = await import("@/lib/open-position");
      const { tx, position } = await mod.buildOpenPositionTx({ snap: live.snap, user: publicKey, shape: strategy.shape, minBin: live.minBin, maxBin: live.maxBin, amountX: x, amountY: y });
      setPhase({ kind: "signing" });
      const latest = await connection.getLatestBlockhash("confirmed");
      tx.feePayer = publicKey;
      tx.recentBlockhash = latest.blockhash;
      // The wallet adapter uses the wallet's signAndSendTransaction where it exists, else signs and sends through our RPC.
      const sig = await sendTransaction(tx, connection, { signers: [position], preflightCommitment: "confirmed" });
      setPhase({ kind: "confirming", sig });
      await confirmSignature(connection, sig, latest.lastValidBlockHeight);
      setPhase({ kind: "done", sig, position: position.publicKey.toBase58() });
    } catch (e) {
      const m = (e as Error).message || String(e);
      setPhase({ kind: "error", message: /reject|denied|cancel/i.test(m) ? "You declined the transaction in your wallet." : m });
    }
  }

  if (!open) return null;
  const shapeName = strategy.shape === "bidask" ? "Bid-Ask" : strategy.shape[0]!.toUpperCase() + strategy.shape.slice(1);

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Open position" onClick={() => !busy && onClose()}>
      <div className="w-full max-w-[520px] rounded-md border border-line-strong bg-surface-1" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <h2 className="text-[16px] font-semibold">Open position</h2>
          <div className="ml-auto w-[190px]">
            <Segmented<Network>
              ariaLabel="Network"
              size="sm"
              value={network}
              onChange={(n) => !busy && setNetwork(n)}
              options={[
                { value: "mainnet-beta", label: "Mainnet" },
                { value: "devnet", label: "Devnet" },
              ]}
            />
          </div>
          <button type="button" onClick={() => !busy && onClose()} className="grid size-8 place-items-center rounded-xs text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Close">
            ✕
          </button>
        </div>

        {phase.kind === "done" ? (
          <div className="space-y-4 p-5 text-[14px]">
            <div className="text-[18px] font-semibold text-ink">Position opened</div>
            <p className="text-ink-2">
              {shapeName} liquidity over bins {live?.minBin} to {live?.maxBin} on {network === "devnet" ? "devnet" : "mainnet"}.
            </p>
            <dl className="space-y-1.5 text-[13px]">
              <div className="flex gap-3">
                <dt className="w-24 text-ink-3">Transaction</dt>
                <dd>
                  <a className="num text-accent hover:underline" href={explorerTx(phase.sig, network)} target="_blank" rel="noreferrer">
                    {shortAddress(phase.sig)} on Solscan ↗
                  </a>
                </dd>
              </div>
              <div className="flex gap-3">
                <dt className="w-24 text-ink-3">Position</dt>
                <dd>
                  <a className="num text-accent hover:underline" href={explorerAccount(phase.position, network)} target="_blank" rel="noreferrer">
                    {shortAddress(phase.position)} ↗
                  </a>
                </dd>
              </div>
            </dl>
            <div className="flex gap-3">
              {network === "mainnet-beta" ? (
                <a href={`https://app.meteora.ag/dlmm/${pool}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-xs border border-line-strong px-4 text-[13px] font-medium text-ink hover:border-ink-3">
                  Manage on Meteora ↗
                </a>
              ) : null}
              <button type="button" onClick={onClose} className="inline-flex h-10 items-center rounded-xs bg-accent-strong px-4 text-[13px] font-semibold text-white">
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 p-5">
            {network === "devnet" ? (
              <p className="rounded-sm border border-line bg-surface-2 px-3 py-2 text-[13px] leading-snug text-ink-2">
                Devnet places this strategy on a test SOL/USDC pool ({shortAddress(DEVNET_POOL)}). Get test SOL at{" "}
                <a className="text-accent hover:underline" href="https://faucet.solana.com" target="_blank" rel="noreferrer">
                  faucet.solana.com
                </a>{" "}
                and devnet USDC at{" "}
                <a className="text-accent hover:underline" href="https://faucet.circle.com" target="_blank" rel="noreferrer">
                  faucet.circle.com
                </a>
                , or deposit SOL only.
              </p>
            ) : null}

            {loadErr ? (
              <p className="text-[13px] text-loss">Couldn&apos;t read the pool: {loadErr}</p>
            ) : !live ? (
              <div className="space-y-2">
                <div className="skeleton h-5 w-2/3" />
                <div className="skeleton h-5 w-1/2" />
                <div className="skeleton h-20 w-full" />
              </div>
            ) : (
              <>
                <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-y-1.5 text-[13px]">
                  <dt className="text-ink-3">Pool</dt>
                  <dd className="text-ink">
                    {network === "devnet" ? "SOL-USDC (devnet)" : card.name} · bin step {live.snap.binStep}
                  </dd>
                  <dt className="text-ink-3">Shape</dt>
                  <dd className="text-ink">{shapeName}, ±{(strategy.rangePct * 100).toFixed(1)}%</dd>
                  <dt className="text-ink-3">Live price</dt>
                  <dd className="num text-ink">
                    {fmtPrice(live.snap.price)} {live.symY} (bin {live.snap.activeBin})
                  </dd>
                  <dt className="text-ink-3">Range</dt>
                  <dd className="num text-ink">
                    bins {live.minBin} to {live.maxBin} ({live.bins}), {fmtPrice(binPriceOf(live.minBin))} – {fmtPrice(binPriceOf(live.maxBin + 1))}
                  </dd>
                </dl>
                {tooWide ? (
                  <p className="rounded-sm border border-warning/30 bg-warning/[0.06] px-3 py-2 text-[13px] text-ink-2">
                    This range spans {live.bins} bins; one position holds at most 70. Narrow the range on the backtest, or open it in pieces on Meteora.
                  </p>
                ) : null}
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ["x", live.symX, amountX, setAmountX, bal.x],
                      ["y", live.symY, amountY, setAmountY, bal.y],
                    ] as const
                  ).map(([k, sym, val, set, b]) => (
                    <label key={k} className="block">
                      <span className="flex items-baseline text-[13px] text-ink-2">
                        {sym}
                        {b !== null ? (
                          <button type="button" onClick={() => set(String(k === "x" && sym === "SOL" ? Math.max(0, b - 0.08) : b))} className="num ml-auto text-[12px] text-ink-3 hover:text-ink">
                            Balance {b.toLocaleString("en-US", { maximumFractionDigits: 4 })}
                          </button>
                        ) : null}
                      </span>
                      <input
                        id={`open-amount-${k}`}
                        inputMode="decimal"
                        value={val}
                        onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))}
                        className="num mt-1.5 h-10 w-full rounded-xs border border-line-strong bg-bg px-3 text-[16px] text-ink outline-none focus:border-accent-strong"
                      />
                    </label>
                  ))}
                </div>
                <div className="space-y-1 rounded-sm bg-surface-2 px-3 py-2.5 text-[13px]">
                  <div className="flex justify-between">
                    <span className="text-ink-3">Deposit value</span>
                    <span className="num text-ink">
                      {network === "devnet" ? `${valueQuote.toFixed(2)} ${live.symY}` : usd(valueQuote * quoteUsd)}
                    </span>
                  </div>
                  {feesPerDayUsd !== null && network === "mainnet-beta" ? (
                    <div className="flex justify-between">
                      <span className="text-ink-3">Fees in the backtest at this size</span>
                      <span className="num text-ink">≈ {usd((feesPerDayUsd * valueQuote * quoteUsd) / Math.max(1, strategy.depositUsd))}/day</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between">
                    <span className="text-ink-3">Rent deposit</span>
                    <span className="text-ink">about 0.06 SOL, refunded when you close</span>
                  </div>
                </div>
                {short ? <p className="text-[13px] text-loss">That&apos;s more than your wallet holds.</p> : null}
              </>
            )}

            {phase.kind === "error" ? <p className="text-[13px] text-loss">{phase.message}</p> : null}

            {!connected ? (
              <button type="button" onClick={openWalletPicker} className="h-11 w-full rounded-xs bg-accent-strong text-[14px] font-semibold text-white hover:bg-[#2a7bd6]">
                Connect wallet to continue
              </button>
            ) : (
              <button
                type="button"
                onClick={submit}
                disabled={!live || busy || tooWide || short || (x <= 0 && y <= 0)}
                className="h-11 w-full rounded-xs bg-accent-strong text-[14px] font-semibold text-white hover:bg-[#2a7bd6] disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-ink-3"
              >
                {phase.kind === "building"
                  ? "Building transaction…"
                  : phase.kind === "signing"
                    ? "Approve in your wallet…"
                    : phase.kind === "confirming"
                      ? "Confirming on chain…"
                      : `Sign and open on ${network === "devnet" ? "devnet" : "mainnet"}`}
              </button>
            )}
            <p className="text-[12px] leading-snug text-ink-3">
              Built with Meteora&apos;s SDK: one new position with your shape over exactly these bins. Your wallet shows the full transaction before you sign. Backtest
              results are not a forecast.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
