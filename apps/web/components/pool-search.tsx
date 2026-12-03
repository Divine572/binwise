"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { usd } from "@/lib/format";
import type { PoolCard } from "@/lib/types";
import { TokenPair } from "./token-pair";

export function PoolSearch({ autoFocus = false }: { autoFocus?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PoolCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [searched, setSearched] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setResults([]);
      setError(null);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/pools/search?q=${encodeURIComponent(query)}`, { signal: ctrl.signal });
        const j = await r.json();
        if (j.error) throw new Error(j.error);
        setResults(j.pools);
        setSearched(query);
        setError(null);
        setActive(0);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const go = (p: PoolCard) => router.push(`/pool/${p.address}`);

  return (
    <div ref={box} className="relative w-full">
      <div className="flex h-11 items-center gap-3 rounded-sm border border-line-strong bg-surface-1 px-3.5 focus-within:border-accent-strong">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="shrink-0 text-ink-3" aria-hidden>
          <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
          <path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") setActive((a) => Math.min(results.length - 1, a + 1));
            if (e.key === "ArrowUp") setActive((a) => Math.max(0, a - 1));
            if (e.key === "Enter" && results[active]) go(results[active]!);
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder="Find any pool: pair, token or pool address"
          className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-3 sm:text-[14px]"
          aria-label="Search DLMM pools"
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls="pool-search-results"
          aria-autocomplete="list"
        />
        {loading ? <span className="size-3.5 animate-spin rounded-full border-2 border-ink-3 border-t-transparent" aria-label="Searching" /> : null}
      </div>
      {open && !loading && !error && results.length === 0 && searched && searched === q.trim() ? (
        <div className="absolute inset-x-0 top-[calc(100%+6px)] z-30 rounded-sm border border-line-strong bg-surface-1 px-4 py-3 text-[13px] text-ink-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
          No Meteora DLMM pools match &ldquo;{searched}&rdquo;. Try a token symbol, a pair such as SOL-USDC, or paste a pool address.
        </div>
      ) : null}
      {open && (results.length > 0 || error) ? (
        <div className="absolute inset-x-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-sm border border-line-strong bg-surface-1 shadow-[0_8px_24px_rgba(0,0,0,0.45)]" role="listbox" id="pool-search-results">
          {error ? <div className="px-4 py-3 text-[13px] text-loss">{error}</div> : null}
          {results.map((p, i) => (
            <button
              key={p.address}
              type="button"
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(p)}
              className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-[13px] ${i === active ? "bg-surface-2" : ""}`}
            >
              <TokenPair x={p.symbolX} y={p.symbolY} logoX={p.logoX} logoY={p.logoY} />
              <span className="font-medium">{p.name}</span>
              <span className="num text-[12px] text-ink-2">Bin step {p.binStep}</span>
              <span className="text-[12px] text-ink-3">{p.baseFeePct}% fee</span>
              <span className="num ml-auto text-ink-2">{usd(p.tvlUsd, { compact: true })} TVL</span>
              <span className="num hidden w-28 text-right text-ink-3 sm:inline">{usd(p.volume24hUsd, { compact: true })} 24h</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
