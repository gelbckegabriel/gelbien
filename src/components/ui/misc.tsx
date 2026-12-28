"use client";

import { animate } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { BudgetStatus } from "@/lib/finance";
import { clamp, cn, sum } from "@/lib/utils";
import { counting, isSliding } from "../slide-over";
import { Sweep } from "./sweep";

/** Counts up/down to `value` whenever it changes. */
/**
 * A formatted amount with its cents drawn smaller — "$2,578" then a small ".76" — so exact amounts fit
 * where whole ones did. Anything without cents (a whole amount, a percentage) is left as it is.
 */
export function MoneyText({ text }: { text: string }) {
  // the last separator with exactly two digits after it, then only symbols ("$2,578.76", "2 578,76 $")
  const m = /^(.*?)([.,]\d{2})(\D*)$/.exec(text);
  if (!m) return <>{text}</>;
  return (
    <>
      {m[1]}
      <span className="text-[0.7em]">{m[2]}</span>
      {m[3]}
    </>
  );
}

// widths in em of the app font's semibold tabular figures: digits 0.6, separators 0.2, spaces ~0.25, anything else ~0.65
const charEm = (c: string) => (/\d/.test(c) ? 0.6 : c === "." || c === "," ? 0.2 : /\s/.test(c) ? 0.25 : 0.65);
const em = (s: string) => sum([...s], charEm);

/** How wide `text` is, in em, drawn by MoneyText (smaller cents) — to size a number to its box */
export function moneyTextWidth(text: string): number {
  const m = /^(.*?)([.,]\d{2})(\D*)$/.exec(text);
  return m ? em(m[1]) + em(m[3]) + em(m[2]) * 0.7 : em(text);
}

/**
 * A font size that fits `text` across its container (the nearest `@container`), up to `max`:
 * exact amounts get smaller in a narrow box instead of being cut off.
 */
export function fitFont(text: string, max: string, /** how much of the box it may take */ share = 1): string {
  return `min(${max}, ${((100 * share) / (Math.max(2, moneyTextWidth(text)) * 1.04)).toFixed(2)}cqw)`;
}

export function AnimatedNumber({
  value,
  format,
  className,
  style,
  smallCents,
}: {
  value: number;
  format: (n: number) => string;
  className?: string;
  style?: React.CSSProperties;
  /** draw the cents smaller (MoneyText) */
  smallCents?: boolean;
}) {
  // counts up as the page arrives; on the other side of a coin it's there already
  const [shown, setShown] = useState(() => (isSliding() ? value : 0));
  const from = useRef(shown);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    // the sand gathers into the number itself: it's there at once, to be copied
    if (isSliding(box.current)) {
      from.current = value;
      setShown(value);
      return;
    }
    // counting up to a whole amount, every step is whole too — no cents flickering in and out
    const whole = Math.round(value * 100) % 100 === 0;
    const mine = {
      of: box.current,
      finish: () => {
        controls.stop();
        from.current = value;
        setShown(value);
      },
    };
    counting.add(mine);
    const controls = animate(from.current, value, {
      duration: 0.9,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        from.current = v;
        setShown(whole ? Math.round(v) : v);
      },
      onComplete: () => counting.delete(mine),
    });
    return () => {
      counting.delete(mine);
      controls.stop();
    };
  }, [value]);
  // digits of equal width, so the number doesn't jiggle or re-flow every frame while it counts
  return (
    <span ref={box} className={cn("tabular-nums", className)} style={style}>
      {smallCents ? <MoneyText text={format(shown)} /> : format(shown)}
    </span>
  );
}

/** `children` go over the colour and are uncovered with it */
export function Progress({
  value,
  tone = "gold",
  className,
  delay = 0,
  children,
}: {
  value: number;
  tone?: "gold" | "good" | "warn" | "bad";
  className?: string;
  delay?: number;
  children?: React.ReactNode;
}) {
  const pct = clamp(value, 0, 1);
  const fill = { gold: "bg-gold", good: "bg-good", warn: "bg-warn", bad: "bg-bad" }[tone];
  const track = { gold: "bg-gold/15", good: "bg-good/15", warn: "bg-warn/15", bad: "bg-bad/15" }[tone];
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full", track, className)}>
      <Sweep delay={delay} className="h-full rounded-full transition-[width] duration-500 ease-out" contentClassName={cn("relative", fill)} style={{ width: `${pct * 100}%` }}>
        {children}
      </Sweep>
    </div>
  );
}

export const STATUS_TONE: Record<BudgetStatus, "good" | "warn" | "bad" | "gold"> = {
  within: "good",
  attention: "warn",
  exact: "gold",
  over: "bad",
  none: "gold",
};

export function Badge({ tone = "neutral", children, className }: { tone?: "neutral" | "good" | "extra" | "warn" | "bad" | "gold"; children: React.ReactNode; className?: string }) {
  const tones = {
    neutral: "bg-white/5 text-ink-2 border-line",
    good: "bg-good-soft text-good border-good/25",
    extra: "bg-extra-soft text-extra border-extra/25",
    warn: "bg-warn-soft text-warn border-warn/25",
    bad: "bg-bad-soft text-bad border-bad/25",
    gold: "bg-gold-soft text-gold-bright border-gold/25",
  };
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", tones[tone], className)}>
      {children}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("shimmer rounded-xl", className)} />;
}

export function EmptyState({ icon, title, body, action }: { icon?: React.ReactNode; title: React.ReactNode; body?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon && <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-gold/20 bg-gold-soft text-gold">{icon}</div>}
      <p className="text-base font-medium text-ink">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-ink-3">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Delta({ value, goodWhenUp, format }: { value: number; goodWhenUp: boolean; format: (n: number) => string }) {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) return <span className="text-xs text-ink-3">—</span>;
  const up = value > 0;
  const good = up === goodWhenUp;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", good ? "text-good" : "text-bad")}>
      {up ? "▲" : "▼"} {format(Math.abs(value))}
    </span>
  );
}

export function ColorDot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", className)} style={{ background: color }} />;
}
