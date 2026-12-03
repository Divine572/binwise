import Link from "next/link";
import { Suspense } from "react";
import { SolanaMark, Wordmark } from "./logo";
import { ActiveNav, NavLinks } from "./site-nav";
import { WalletButton } from "./wallet-button";

/**
 * The user guide is a separate site (apps/docs). Its URL is read here on the server, so the variable needs
 * no public prefix: NEXT_DOCS_URL (or NEXT_PUBLIC_DOCS_URL, also accepted). Read at build time, so a change
 * needs a redeploy.
 */
const DOCS_URL = process.env.NEXT_DOCS_URL || process.env.NEXT_PUBLIC_DOCS_URL || "http://localhost:4321";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1440px] items-stretch gap-6 px-4 sm:px-5">
        <Link href="/" className="flex items-center" aria-label="Binwise home">
          <Wordmark />
        </Link>
        <div className="hidden sm:flex">
          <Suspense fallback={<NavLinks docsUrl={DOCS_URL} />}>
            <ActiveNav docsUrl={DOCS_URL} />
          </Suspense>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden h-8 items-center gap-2 rounded-xs border border-line px-2.5 text-[13px] text-ink-2 md:flex" title="All pool data is read from Solana mainnet">
            <SolanaMark />
            Mainnet
          </span>
          <WalletButton />
        </div>
      </div>
    </header>
  );
}
