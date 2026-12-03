import { shapeWeights, type Shape } from "@binwise/engine";

/** Tiny bar preview of a liquidity shape across 13 bins. Bid side (left of active) and ask side share one hue. */
export function ShapePreview({ shape, active }: { shape: Shape; active: boolean }) {
  const w = shapeWeights(shape, -6, 6, 0).map((b) => b.weight);
  const max = Math.max(...w);
  return (
    <svg viewBox="0 0 52 20" className="h-5 w-[52px]" aria-hidden>
      {w.map((v, i) => {
        const h = Math.max(1.5, (v / max) * 18);
        return (
          <rect
            key={i}
            x={i * 4}
            y={20 - h}
            width={3}
            height={h}
            rx={0.8}
            fill={active ? (i === 6 ? "var(--text-primary)" : "var(--series-1)") : "var(--text-tertiary)"}
          />
        );
      })}
    </svg>
  );
}
