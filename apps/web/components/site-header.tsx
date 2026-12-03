import Link from "next/link";
import { Suspense } from "react";
import { SolanaMark, Wordmark } from "./logo";
import { ActiveNav, NavLinks } from "./site-nav";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1440px] items-stretch gap-6 px-4 sm:px-5">
        <Link href="/" className="flex items-center" aria-label="Binwise home">
          <Wordmark />
        </Link>
        <div className="hidden sm:flex">
          <Suspense fallback={<NavLinks />}>
            <ActiveNav />
          </Suspense>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden h-8 items-center gap-2 rounded-xs border border-line px-2.5 text-[13px] text-ink-2 md:flex" title="All pool data is read from Solana mainnet">
            <SolanaMark />
            Mainnet
          </span>
          <button
            type="button"
            disabled
            title="Wallet connection arrives with the calibration and open-position features"
            className="h-8 cursor-not-allowed rounded-xs border border-line-strong bg-surface-2 px-3.5 text-[13px] font-medium text-ink-2"
          >
            Connect wallet
          </button>
        </div>
      </div>
    </header>
  );
}
