/**
 * Binwise mark: a DLMM liquidity distribution of seven bins, curve-shaped. Bins left of the active
 * bin hold the quote token, bins right of it hold the base token, and the active bin holds both,
 * so it is drawn split in two. Square tops, no tile: it should read like a chart, not an app icon.
 */
export function Logo({ size = 22 }: { size?: number }) {
  const bars = [3, 6, 10, 15, 10, 6, 3];
  const w = 2.6;
  const gap = 0.7;
  const base = 20;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      {bars.map((h, i) => {
        const x = 0.75 + i * (w + gap);
        if (i === 3) {
          return (
            <g key={i}>
              <rect x={x} y={base - h} width={w} height={h * 0.45} fill="var(--accent-strong)" />
              <rect x={x} y={base - h * 0.55} width={w} height={h * 0.55} fill="var(--text-primary)" />
            </g>
          );
        }
        return <rect key={i} x={x} y={base - h} width={w} height={h} fill={i < 3 ? "var(--text-primary)" : "var(--accent-strong)"} />;
      })}
      <rect x="0.75" y="21.4" width="22.5" height="1.1" fill="var(--text-tertiary)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <Logo />
      <span className="font-display text-[17px] font-semibold leading-none text-ink">binwise</span>
    </span>
  );
}

/** Solana network mark, used only to say which chain the data comes from. */
export function SolanaMark({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.78} viewBox="0 0 398 311" aria-hidden>
      <defs>
        <linearGradient id="sol-g" x1="360" y1="-37" x2="141" y2="383" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#00FFA3" />
          <stop offset="1" stopColor="#DC1FFF" />
        </linearGradient>
      </defs>
      <path fill="url(#sol-g)" d="M64.6 237.9a13 13 0 0 1 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7a13 13 0 0 1-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1z" />
      <path fill="url(#sol-g)" d="M64.6 3.8A13.4 13.4 0 0 1 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7a13 13 0 0 1-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1z" />
      <path fill="url(#sol-g)" d="M333.1 120.1a13 13 0 0 0-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7a13 13 0 0 0 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1z" />
    </svg>
  );
}
