"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The user guide is a separate static site (apps/docs). */
export const DOCS_URL = process.env.NEXT_PUBLIC_DOCS_URL ?? "http://localhost:4321";

export const NAV: { href: string; label: string; match: (p: string) => boolean; soon?: boolean }[] = [
  { href: "/", label: "Pools", match: (p: string) => p === "/" || p.startsWith("/pool") },
  { href: "/calibrate", label: "Calibration", match: (p: string) => p.startsWith("/calibrate") },
  { href: "/methodology", label: "Methodology", match: (p: string) => p.startsWith("/methodology") },
];

/** Static nav, used as the Suspense fallback and on prerender. */
export function NavLinks({ path }: { path?: string }) {
  return (
    <nav className="flex h-full items-stretch text-[14px]" aria-label="Main">
      {NAV.map((n) =>
        n.soon ? (
          <span key={n.href} className="flex cursor-default items-center gap-1.5 px-3 text-ink-3" title="Arrives with wallet connection">
            {n.label}
            <span className="rounded-xs border border-line-strong px-1 text-[12px] leading-[18px] text-ink-3">Soon</span>
          </span>
        ) : (
          <Link
            key={n.href}
            href={n.href}
            aria-current={path && n.match(path) ? "page" : undefined}
            className={`flex items-center border-b-2 px-3 transition-colors ${
              path && n.match(path) ? "border-accent-strong text-ink" : "border-transparent text-ink-2 hover:text-ink"
            }`}
          >
            {n.label}
          </Link>
        ),
      )}
      <a href={DOCS_URL} target="_blank" rel="noreferrer" className="flex items-center border-b-2 border-transparent px-3 text-ink-2 transition-colors hover:text-ink">
        Docs ↗
      </a>
    </nav>
  );
}

export function ActiveNav() {
  return <NavLinks path={usePathname()} />;
}
