"use client";

import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { growX } from "@/lib/motion";
import { cn, round2 } from "@/lib/utils";
import { OVER_STRIPES } from "./charts/kit";

interface Segment {
  name: string;
  color: string;
  value: number;
}

/**
 * How an amount is split (the net income between categories, the savings between goals): a colour for
 * each, then what's left. What's planned past the total is hatched in red. Pointing at a colour says
 * what it is — or touching it and sliding along, or the arrow keys.
 */
export function AllocationBar({
  label,
  segments,
  total,
  rest,
}: {
  label: string;
  segments: Segment[];
  /** null: not known yet, so the colours just fill the bar */
  total: number | null;
  /** what's left is called: gold when it's put to use (saved), else the empty end of the bar */
  rest: { name: string; gold?: boolean };
}) {
  const { t, f } = useI18n();
  const bar = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const planned = segments.reduce((a, s) => a + s.value, 0);
  const room = Math.max(0, total ?? 0);
  const base = Math.max(room, planned, 1);
  const left = total === null ? 0 : round2(room - planned);
  const parts = left > 0 ? [...segments, { name: rest.name, color: rest.gold ? "var(--color-gold)" : "#ffffff24", value: left, rest: true }] : segments;
  const current = active === null ? undefined : parts[active];
  const open = current !== undefined;

  // opened by a finger: touching anywhere else closes it
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setActive(null);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  if (!parts.length) return <div className="h-3 rounded-full bg-white/5" />;

  const pick = (x: number) => {
    const pieces = [...(bar.current?.querySelectorAll<HTMLElement>("[data-part]") ?? [])];
    const i = pieces.findIndex((p) => x <= p.getBoundingClientRect().right + 1);
    setActive(i < 0 ? pieces.length - 1 : i);
  };
  const start = parts.slice(0, active ?? 0).reduce((a, p) => a + p.value, 0);
  const middle = current ? ((start + current.value / 2) / base) * 100 : 0;
  // how much of this one is past the total (hatched in red)
  const past = current && total !== null ? round2(Math.min(current.value, start + current.value - room)) : 0;

  return (
    <div
      ref={root}
      role="group"
      tabIndex={0}
      aria-label={label}
      onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons > 0) && pick(e.clientX)}
      onPointerDown={(e) => pick(e.clientX)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
      onFocus={(e) => e.currentTarget.matches(":focus-visible") && setActive((i) => i ?? 0)}
      onBlur={() => setActive(null)}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (step) {
          e.preventDefault();
          setActive((i) => Math.min(parts.length - 1, Math.max(0, (i ?? -step) + step)));
        } else if (e.key === "Escape") setActive(null);
      }}
      // taller than it looks, so a thin bar is easy to hit; sideways slides are its own, the page still scrolls
      className="relative -my-3 cursor-help touch-pan-y rounded-full py-3 outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      <div ref={bar} className="relative flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-white/5">
        {parts.map((p, i) => (
          <motion.div
            key={p.name}
            data-part
            className={cn("h-full origin-left transition-[width] duration-500 ease-out first:rounded-l-full", "rest" in p && (rest.gold ? "gold-fill rounded-r-full" : "rounded-r-full"))}
            style={{ background: "rest" in p ? undefined : p.color, width: `${(p.value / base) * 100}%` }}
            {...growX(i * 0.03, 90, 20)}
          >
            {/* the others step back behind a veil of the card's colour */}
            <span className={cn("block h-full bg-surface transition-opacity duration-150", open && i !== active ? "opacity-65" : "opacity-0")} />
          </motion.div>
        ))}
        {/* planned past the total: money that isn't there, hatched in red */}
        {left < 0 && (
          <>
            <div aria-hidden className="pointer-events-none absolute inset-y-0 rounded-r-full" style={{ left: `${(room / base) * 100}%`, width: `${(-left / base) * 100}%`, background: OVER_STRIPES }} />
            <div aria-hidden className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `calc(${(room / base) * 100}% - 1px)` }} />
          </>
        )}
      </div>

      <div role="status" className="pointer-events-none absolute inset-x-0 bottom-full z-20">
        {current && (
          // shifted by as much as it's along: centred in the middle of the bar, never past its ends
          <div className="absolute bottom-0 w-max max-w-full" style={{ left: `${middle}%`, transform: `translateX(-${middle}%)` }}>
            <div className="animate-pop-in-up rounded-xl border border-line-strong bg-[#16161b] px-3 py-2.5 shadow-xl shadow-black/60 motion-reduce:animate-none">
              <p className="flex items-center gap-2 text-[13px] font-medium text-ink">
                <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: current.color }} />
                <span className="truncate">{current.name}</span>
              </p>
              <p className="tabular mt-1 text-xs text-ink-3">
                <span className="text-[13px] font-semibold text-ink">{f.amount(current.value)}</span>
                {room > 0 && ` · ${t("dash.kpi.rateOf", { pct: f.pct1(current.value / room), amount: f.amount(room) })}`}
              </p>
              {past > 0 && (
                <p className="tabular mt-1 text-xs text-bad">
                  {t("budget.plan.overAllocated")}: {f.amount(past)}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
