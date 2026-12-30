"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useYAxisScale } from "recharts";
import { REST_COLOR } from "@/lib/defaults";
import { clamp, cn, round2, sum } from "@/lib/utils";

/** from the edges of the screen */
const EDGE = 12;
/** from what it points at */
const GAP = 13;

/**
 * What's pointed at on a chart, on every chart of the app, in the same card as a category's icon opens. It floats over the point with an arrow to
 * it, outside of the chart's own box: the chart stays in sight, and so it does under a finger. Under the point only when
 * there's no room above. `at` is in the chart's `box`.
 */
export function PointCard({ box, at: spot, children }: { box: RefObject<HTMLElement | null>; at: { x: number; y: number }; children: React.ReactNode }) {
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
      className="pointer-events-none fixed left-0 top-0 z-[80] w-max min-w-[9.5rem] max-w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl border border-line-strong bg-[#16161b] p-3.5 text-xs shadow-2xl shadow-black/60"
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
  /** how much of the total it is, in words, on a chart that's about shares */
  share?: string;
  /** the one it's about */
  strong?: boolean;
}

/** The biggest parts, and the others together: a card is read at a glance */
export function topParts(parts: CardPart[], rest: string, n = 4): CardPart[] {
  const sorted = parts.filter((p) => p.amount > 0).sort((a, b) => b.amount - a.amount);
  if (sorted.length <= n + 1) return sorted;
  return [...sorted.slice(0, n), { name: rest, amount: round2(sum(sorted.slice(n), (p) => p.amount)), color: REST_COLOR }];
}

/** Something else it says, that isn't a part of its total */
export interface CardRow {
  /** when two can be called the same */
  key?: string;
  label: string;
  value: string;
  /** its line's, on the chart */
  color?: string;
}

export interface CardBodyProps {
  title: string;
  /** what its total is, when the chart doesn't say it by itself */
  what?: string;
  total: string;
  /** what colour its total is: gold, or mint for extra money */
  tone?: "gold" | "extra";
  parts?: CardPart[];
  /** what the bar stands for */
  of?: number;
  /** an amount in words */
  written?: (n: number) => string;
  rows?: CardRow[];
  note?: React.ReactNode;
}

/** One of its lines: a name, as many lines as it takes, and an amount that's never broken */
function Line({ swatch, name, share, value, strong }: { swatch?: React.ReactNode; name: string; share?: string; value: string; strong?: boolean }) {
  return (
    <li className="flex items-baseline gap-2">
      {swatch && <span className="flex h-3 shrink-0 items-center self-start pt-[3px]">{swatch}</span>}
      <span className={cn("min-w-0 flex-1 leading-snug [overflow-wrap:anywhere] first-letter:uppercase", strong ? "font-medium text-ink" : "text-ink-2")}>
        {name}
        {share && <span className="ml-1.5 whitespace-nowrap text-[11px] font-normal text-ink-3">{share}</span>}
      </span>
      <span className="shrink-0 whitespace-nowrap pl-3 text-ink">{value}</span>
    </li>
  );
}

/**
 * What's in it: what it's called and what it comes to, one bar of its parts (out of `of`) with each of them, what else
 * there is to say, and a last word. Nothing in it is ever cut: a name goes on to another line, and what the total is has
 * a line with it, so the title has all of its own. Leave out what the numbers there already say (a difference).
 */
export function CardBody({ title, what, total, tone = "gold", parts = [], of = 1, written = String, rows = [], note }: CardBodyProps) {
  const name = <p className="min-w-0 text-sm font-medium leading-snug text-ink [overflow-wrap:anywhere]">{title}</p>;
  const amount = <p className={cn("shrink-0 whitespace-nowrap pl-3 text-sm font-semibold", tone === "extra" ? "text-extra" : "text-gold-bright")}>{total}</p>;
  return (
    // a bar needs some length to be read
    <div className={cn("tabular", parts.length > 0 && "min-w-[13rem]")}>
      {what ? (
        <>
          {name}
          <div className="mt-1 flex items-baseline justify-between">
            <p className="min-w-0 leading-snug text-ink-2 [overflow-wrap:anywhere] first-letter:uppercase">{what}</p>
            {amount}
          </div>
        </>
      ) : (
        <div className="flex items-baseline justify-between">
          {name}
          {amount}
        </div>
      )}
      {parts.length > 0 && (
        <>
          <div className="mt-2.5 flex h-2 gap-[2px] overflow-hidden rounded-full bg-white/[0.06]">
            {parts.map((p) => (
              <span key={p.name} className="h-full" style={{ width: `${(p.amount / Math.max(of, 0.01)) * 100}%`, background: p.color, opacity: parts.some((x) => x.strong) && !p.strong ? 0.55 : 1 }} />
            ))}
          </div>
          <ul className="mt-3 space-y-1.5">
            {parts.map((p) => (
              <Line key={p.name} swatch={<span className="h-2 w-2 rounded-[3px]" style={{ background: p.color }} />} name={p.name} share={p.share} value={written(p.amount)} strong={p.strong} />
            ))}
          </ul>
        </>
      )}
      {rows.length > 0 && (
        <ul className={cn("space-y-1.5", what ? "mt-1.5" : "mt-2.5")}>
          {rows.map((r) => (
            <Line key={r.key ?? r.label} swatch={r.color && <span className="h-0.5 w-3 rounded-full" style={{ background: r.color }} />} name={r.label} value={r.value} />
          ))}
        </ul>
      )}
      {note && <div className="mt-3 border-t border-line/60 pt-2.5 text-[11px] leading-snug text-ink-3">{note}</div>}
    </div>
  );
}

/**
 * The same for a Recharts chart: what its `<Tooltip content>` gives. It points at `value` on the chart's own scale (the
 * line or the tallest bar, not wherever the mouse is), or at the middle of what's pointed at when there's no scale.
 */
export function ChartTip({ at, value, ...body }: { at?: { x?: number; y?: number }; value?: number } & CardBodyProps) {
  const box = useRef<HTMLElement>(null);
  const scale = useYAxisScale();
  const y = value === undefined ? undefined : scale?.(value);
  return (
    <>
      <span ref={(el) => void (box.current = el?.closest<HTMLElement>(".recharts-wrapper") ?? null)} />
      <PointCard box={box} at={{ x: at?.x ?? 0, y: y ?? at?.y ?? 0 }}>
        <CardBody {...body} />
      </PointCard>
    </>
  );
}
