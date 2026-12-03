"use client";

import { useState } from "react";

/** Token logo from Coingecko, falling back to a two-letter monogram when there is none or it fails. */
export function TokenIcon({ symbol, src, size = 22, className = "" }: { symbol: string; src?: string | null; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };
  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        style={style}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`shrink-0 rounded-full bg-surface-3 object-cover ${className}`}
      />
    );
  }
  return (
    <span
      style={{ ...style, fontSize: Math.max(8, Math.round(size * 0.38)) }}
      className={`grid shrink-0 place-items-center rounded-full bg-surface-3 font-semibold text-ink-2 ${className}`}
      aria-hidden
    >
      {symbol.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?"}
    </span>
  );
}

export function TokenPair({
  x,
  y,
  logoX,
  logoY,
  size = "md",
}: {
  x: string;
  y: string;
  logoX?: string | null | undefined;
  logoY?: string | null | undefined;
  size?: "sm" | "md" | "lg";
}) {
  const px = size === "lg" ? 30 : size === "sm" ? 18 : 22;
  return (
    <span className="flex shrink-0 items-center" aria-hidden>
      <TokenIcon symbol={x} src={logoX ?? null} size={px} />
      <TokenIcon symbol={y} src={logoY ?? null} size={px} className="-ml-[0.3em] ring-2 ring-bg" />
    </span>
  );
}
