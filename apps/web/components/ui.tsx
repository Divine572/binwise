"use client";

import { useId, type ReactNode } from "react";

export function Card({
  title,
  subtitle,
  right,
  children,
  className = "",
  bodyClassName = "p-5",
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`rounded-md border border-line bg-surface-1 ${className}`}>
      {title ? (
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold text-ink">{title}</h3>
            {subtitle ? <p className="mt-0.5 text-[13px] text-ink-3">{subtitle}</p> : null}
          </div>
          {right ? <div className="ml-auto flex shrink-0 items-center gap-2">{right}</div> : null}
        </header>
      ) : null}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
  ariaLabel,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
  ariaLabel: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex rounded-sm border border-line-strong bg-bg p-[3px]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`flex-1 whitespace-nowrap rounded-xs font-medium transition-colors ${size === "sm" ? "h-7 px-2.5 text-[12px]" : "h-[30px] px-3 text-[13px]"} ${
            value === o.value ? "bg-surface-3 text-ink" : "text-ink-3 hover:bg-surface-2 hover:text-ink-2"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children, right }: { label: ReactNode; hint?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline gap-2">
        <span className="text-[13px] text-ink-2">{label}</span>
        {right ? <span className="num ml-auto text-[13px] font-medium text-ink">{right}</span> : null}
      </div>
      {children}
      {hint ? <p className="text-[12px] leading-snug text-ink-3">{hint}</p> : null}
    </div>
  );
}

export function Slider({
  value,
  min,
  max,
  step,
  onChange,
  ariaLabel,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  ariaLabel: string;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      className="slider w-full"
      aria-label={ariaLabel}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ ["--fill" as string]: `${fill}%` }}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

export function NumberInput({
  value,
  onChange,
  prefix,
  suffix,
  min = 0,
  step = 1,
  ariaLabel,
}: {
  value: number;
  onChange: (v: number) => void;
  prefix?: string;
  suffix?: string;
  min?: number;
  step?: number;
  ariaLabel: string;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className="flex h-9 items-center gap-1.5 rounded-xs border border-line-strong bg-bg px-3 text-[14px] focus-within:border-accent-strong"
    >
      {prefix ? <span className="text-ink-3">{prefix}</span> : null}
      <input
        id={id}
        type="number"
        aria-label={ariaLabel}
        className="num w-full bg-transparent text-ink outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        value={Number.isFinite(value) ? value : ""}
        min={min}
        step={step}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v) && v >= min) onChange(v);
        }}
      />
      {suffix ? <span className="shrink-0 text-ink-3">{suffix}</span> : null}
    </label>
  );
}

export function StatTile({
  label,
  value,
  sub,
  tone = "neutral",
  hero = false,
  help,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "neutral" | "gain" | "loss";
  hero?: boolean;
  help?: string;
}) {
  const color = tone === "gain" ? "text-gain" : tone === "loss" ? "text-loss" : "text-ink";
  return (
    <div className="flex min-w-0 flex-col gap-1.5 bg-surface-1 px-4 py-3.5" title={help}>
      <span className="truncate text-[13px] text-ink-3">{label}</span>
      <span className={`num font-display truncate font-semibold leading-none ${hero ? "text-[28px]" : "text-[21px]"} ${color}`}>{value}</span>
      {sub ? <span className="num truncate text-[13px] text-ink-2">{sub}</span> : null}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" | "warning" }) {
  const cls =
    tone === "accent"
      ? "border-accent-strong/40 bg-accent-strong/10 text-accent"
      : tone === "warning"
        ? "border-warning/30 bg-warning/10 text-warning"
        : "border-line-strong text-ink-2";
  return <span className={`inline-flex items-center gap-1 rounded-xs border px-1.5 text-[12px] font-medium leading-[20px] ${cls}`}>{children}</span>;
}
