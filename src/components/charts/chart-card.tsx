"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { clamp, cn } from "@/lib/utils";

/** from the edges of the screen */
const EDGE = 12;
/** from what it points at */
const GAP = 13;

/**
 * What's pointed at on a chart, in the same card as a category's icon opens. It floats over the point with an arrow to
 * it, outside of the chart's own box: the chart stays in sight, and so it does under a finger. Under the point only when
 * there's no room above. `at` is in the chart's `box`.
 */
export function ChartCard({ box, at: spot, children, className }: { box: RefObject<HTMLElement | null>; at: { x: number; y: number }; children: React.ReactNode; className?: string }) {
  const card = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number; x: number; y: number } | null>(null);
  // its height goes with what it says, and the chart is where the page left it
  useLayoutEffect(() => {
    const el = card.current;
    const chart = box.current?.getBoundingClientRect();
    if (!el || !chart) return;
    const next = { w: el.offsetWidth, h: el.offsetHeight, x: chart.left, y: chart.top };
    setSize((s) => (s && s.w === next.w && s.h === next.h && s.x === next.x && s.y === next.y ? s : next));
  }, [box, children, spot.x, spot.y]);
  const { w, h, x, y } = size ?? { w: 0, h: 0, x: 0, y: 0 };
  const at = { x: x + spot.x, y: y + spot.y };
  const left = clamp(at.x - w / 2, EDGE, Math.max(EDGE, window.innerWidth - w - EDGE));
  const above = at.y - h - GAP >= EDGE;
  return createPortal(
    <div
      ref={card}
      aria-hidden
      className={cn("pointer-events-none fixed left-0 top-0 z-[80] w-[min(16rem,calc(100vw-1.5rem))] rounded-2xl border border-line-strong bg-[#16161b] p-3.5 text-xs shadow-2xl shadow-black/60", className)}
      style={{ transform: `translate(${Math.round(left)}px, ${Math.round(above ? at.y - h - GAP : at.y + GAP)}px)`, visibility: size ? undefined : "hidden" }}
    >
      {children}
      <span aria-hidden className={cn("absolute h-2.5 w-2.5 rotate-45 border-line-strong bg-[#16161b]", above ? "-bottom-[5.5px] border-b border-r" : "-top-[5.5px] border-l border-t")} style={{ left: clamp(at.x - left, 18, Math.max(18, w - 18)) - 5 }} />
    </div>,
    document.body,
  );
}

export interface CardPart {
  name: string;
  amount: number;
  color: string;
  /** the one it's about */
  strong?: boolean;
}

/** What's in it: what it's called and what it comes to, one bar of its parts (out of `of`), each of them, and a last word */
export function CardBody({ title, total, parts = [], of = 1, written = String, note }: { title: string; total: string; parts?: CardPart[]; of?: number; /** an amount in words */ written?: (n: number) => string; note?: React.ReactNode }) {
  return (
    <div className="tabular">
      <div className="flex items-baseline justify-between gap-3">
        <p className="truncate text-sm font-medium text-ink">{title}</p>
        <p className="shrink-0 text-sm font-semibold text-gold-bright">{total}</p>
      </div>
      {parts.length > 0 && (
        <>
          <div className="mt-2.5 flex h-2 gap-[2px] overflow-hidden rounded-full bg-white/[0.06]">
            {parts.map((p) => (
              <span key={p.name} className="h-full" style={{ width: `${(p.amount / Math.max(of, 0.01)) * 100}%`, background: p.color, opacity: parts.some((x) => x.strong) && !p.strong ? 0.55 : 1 }} />
            ))}
          </div>
          <ul className="mt-3 space-y-1.5">
            {parts.map((p) => (
              <li key={p.name} className="flex items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-[3px]" style={{ background: p.color }} />
                <span className={cn("min-w-0 flex-1 truncate", p.strong ? "font-medium text-ink" : "text-ink-2")}>{p.name}</span>
                <span className="shrink-0 whitespace-nowrap text-ink">{written(p.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {note && <div className="mt-3 border-t border-line/60 pt-2.5 text-[11px] leading-snug text-ink-3">{note}</div>}
    </div>
  );
}
