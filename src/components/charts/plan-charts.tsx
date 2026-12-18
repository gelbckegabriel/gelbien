"use client";

import { useId, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { coursePoints, monthTicks, niceTicks, thin, type Course } from "@/lib/plot";
import { useSize } from "@/lib/use-size";
import { addMonths, cn } from "@/lib/utils";
import { GOLD, INK, TooltipBox, type TooltipRow } from "./kit";

/** What pays the loan itself down is gold (it becomes yours); interest is blue — a pair that stays apart for colour-blind eyes */
export const PRINCIPAL_COLOR = GOLD;
export const INTEREST_COLOR = "#3987e5";
/** The plan it's compared with */
export const WAS_COLOR = INK.secondary;

const LEFT = 48;
const RIGHT = 8;
const FOOT = 22;
const TOP = 18;
const label = { fontSize: 11, fill: INK.muted } as const;
const strong = { fontSize: 12, fill: INK.primary, fontWeight: 500 } as const;

export interface CourseMark {
  /** months from the start */
  at: number;
  label: string;
  /** written by the base line instead of at the top, where another one is */
  low?: boolean;
  /** a date that matters, rather than something that happens to the line */
  quiet?: boolean;
}

/**
 * Where a plan is heading, month by month: what's owed on a loan falling to nothing, or what's saved for a
 * goal rising to its target (`goal`). The plan being tried is gold; the one it's compared with, grey.
 *
 * Plain SVG drawn at its own size, not Recharts: it's redrawn on every step of a slider under a finger.
 */
export function CourseChart({
  now,
  was,
  start,
  goal = 0,
  marks = [],
  top: topLine,
  span,
  dots = [],
  rows,
  ariaLabel,
  className,
}: {
  now: Course;
  /** left out while there's nothing to compare */
  was?: Course;
  /** month (YYYY-MM) of the first value */
  start: string;
  /** what the line is heading for: 0, or a target above it */
  goal?: number;
  marks?: CourseMark[];
  /** the highest value to make room for, when it isn't the first (a balance that grows) */
  top?: number;
  /** months across, when the line is the whole story (an account's past) rather than a plan of at least a year */
  span?: number;
  /** months with a dot on the line: the check-ins */
  dots?: number[];
  /** what to say about a month, pointing at it */
  rows: (at: number) => TooltipRow[];
  ariaLabel: string;
  className?: string;
}) {
  const { f } = useI18n();
  const id = useId();
  const [box, { width, height }] = useSize<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);

  const ends = [now.done ?? now.values.length - 1, was ? (was.done ?? was.values.length - 1) : 0, ...marks.filter((m) => m.quiet).map((m) => m.at)];
  const months = span ?? Math.max(12, ...ends);
  const top = goal > 0 ? goal : (topLine ?? Math.max(now.values[0] ?? 0, was?.values[0] ?? 0));
  const ticks = niceTicks(top, height < 220 ? 3 : 4);
  const max = goal > 0 ? goal : (ticks.at(-1) ?? 1);
  // the target has its own line: round ones too close to it would run into its label
  const lines = goal > 0 ? ticks.filter((v) => v < goal - (ticks[1] ?? goal) * 0.35) : ticks;

  const x = (i: number) => LEFT + (i / months) * Math.max(1, width - LEFT - RIGHT);
  const y = (v: number) => TOP + (1 - Math.min(v, max) / (max || 1)) * Math.max(1, height - TOP - FOOT);
  const draw = (c: Course) => {
    const points = coursePoints(c, goal, months);
    return { d: `M${thin(points).map((p) => `${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`).join("L")}`, end: points.at(-1) ?? { x: 0, y: 0 } };
  };
  const line = draw(now);
  const before = was && draw(was);
  const base = y(0);

  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    // measured as it's shown: the window zooms in as it opens
    const px = ((e.clientX - r.left) / r.width) * width;
    setAt(Math.max(0, Math.min(months, Math.round(((px - LEFT) / (width - LEFT - RIGHT)) * months))));
  };
  const keys = (e: React.KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1, PageUp: 12, PageDown: -12 }[e.key];
    if (!by) return;
    e.preventDefault();
    setAt((i) => Math.max(0, Math.min(months, (i ?? 0) + by)));
  };

  return (
    <div
      ref={box}
      role="img"
      tabIndex={0}
      aria-label={ariaLabel}
      onPointerMove={point}
      onPointerDown={point}
      onPointerLeave={() => setAt(null)}
      onBlur={() => setAt(null)}
      onKeyDown={keys}
      className={cn("relative touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gold/60", className)}
    >
      {width > 0 && height > 0 && (
        <svg width={width} height={height} className="absolute inset-0 block" aria-hidden>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={GOLD} stopOpacity="0.24" />
              <stop offset="1" stopColor={GOLD} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {lines.map((v) => (
            <g key={v}>
              <line x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} stroke={v ? INK.grid : "#ffffff2e"} />
              <text x={LEFT - 8} y={y(v) + 4} textAnchor="end" {...label}>
                {f.moneyCompact(v)}
              </text>
            </g>
          ))}
          {goal > 0 && (
            <>
              <line x1={LEFT} x2={width - RIGHT} y1={y(goal)} y2={y(goal)} stroke="#ffffff66" strokeDasharray="4 4" />
              <text x={LEFT - 8} y={y(goal) + 4} textAnchor="end" {...label} fill={INK.primary}>
                {f.moneyCompact(goal)}
              </text>
            </>
          )}
          {monthTicks(start, months, Math.floor((width - LEFT) / 74))
            .filter((t) => x(t.at) < width - 16)
            .map((t) => (
              <text key={t.at} x={x(t.at)} y={height - 4} textAnchor="middle" {...label}>
                {t.as === "year" ? t.month.slice(0, 4) : t.as === "month" ? f.monthShort(t.month) : `${f.monthShort(t.month)} ${t.month.slice(0, 4)}`}
              </text>
            ))}
          <path d={`${line.d}L${x(line.end.x)} ${base}L${x(0)} ${base}Z`} fill={`url(#${id})`} />
          {marks.map((m) => {
            const mx = x(m.at);
            const flip = mx > width - 92;
            return (
              <g key={`${m.label}|${m.at}`}>
                <line x1={mx} x2={mx} y1={TOP - 4} y2={base} stroke={m.quiet ? "#fff" : GOLD} strokeOpacity={m.quiet ? 0.4 : 0.5} strokeDasharray="2 3" />
                <text x={mx + (flip ? -7 : 7)} y={m.low ? base - 9 : TOP + 4} textAnchor={flip ? "end" : "start"} stroke="var(--color-ticket)" strokeWidth="5" strokeLinejoin="round" paintOrder="stroke" {...strong}>
                  {m.label}
                </text>
              </g>
            );
          })}
          {before && <path d={before.d} fill="none" stroke={WAS_COLOR} strokeOpacity="0.8" strokeWidth="1.5" />}
          {before && was?.done != null && <circle cx={x(before.end.x)} cy={y(before.end.y)} r="3.5" fill={WAS_COLOR} stroke="var(--color-ticket)" strokeWidth="2" />}
          <path d={line.d} fill="none" stroke={GOLD} strokeWidth="2.25" strokeLinejoin="round" />
          {dots
            .filter((i) => i < now.values.length)
            .map((i) => (
              <circle key={`d${i}`} cx={x(i)} cy={y(now.values[i])} r="3" fill={GOLD} stroke="var(--color-ticket)" strokeWidth="2" />
            ))}
          {marks
            .filter((m) => !m.quiet && m.at < now.values.length)
            .map((m) => (
              <circle key={m.at} cx={x(m.at)} cy={y(now.values[m.at])} r="4.5" fill="#f3d894" stroke="var(--color-ticket)" strokeWidth="2" />
            ))}
          {now.done !== null && <circle cx={x(line.end.x)} cy={y(line.end.y)} r="4.5" fill="#f3d894" stroke="var(--color-ticket)" strokeWidth="2" />}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={TOP - 4} y2={base} stroke="#ffffff40" />}
        </svg>
      )}
      {at !== null && width > 0 && (
        <Tip x={x(at)} width={width} top={goal > 0 ? 34 : 6}>
          <TooltipBox title={at === 0 && start !== addMonths(start, at) ? undefined : f.monthLong(addMonths(start, at))} rows={rows(at)} />
        </Tip>
      )}
    </div>
  );
}

/** Beside what's pointed at, on the side with room */
function Tip({ x, width, top, children }: { x: number; width: number; top: number; children: React.ReactNode }) {
  const left = x > width / 2;
  // a narrow chart has no room on either side: it slides along with the point, always inside
  const beside = width < 460 ? { left: x, transform: `translateX(-${Math.round((x / width) * 100)}%)` } : left ? { right: width - x + 12 } : { left: x + 12 };
  return (
    <div className="pointer-events-none absolute z-10 w-max max-w-[15rem]" style={{ top, ...beside }}>
      {children}
    </div>
  );
}

/** The same line, small: what a plan looks like at a glance */
export function CourseSpark({ now, was, goal = 0, top, className }: { now: Course; was?: Course; goal?: number; /** the highest value, when it isn't the first */ top?: number; className?: string }) {
  const W = 212;
  const H = 78;
  const months = Math.max(1, now.done ?? now.values.length - 1, was ? (was.done ?? was.values.length - 1) : 0);
  const max = goal > 0 ? goal : (top ?? Math.max(now.values[0] ?? 0, was?.values[0] ?? 0)) || 1;
  const x = (i: number) => 3 + (i / months) * (W - 8);
  const y = (v: number) => 6 + (1 - Math.min(v, max) / max) * (H - 11);
  const draw = (c: Course) => coursePoints(c, goal, months);
  const d = (c: Course) => `M${thin(draw(c), 80).map((p) => `${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`).join("L")}`;
  const end = draw(now).at(-1) ?? { x: 0, y: 0 };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn("block", className)} aria-hidden>
      {goal > 0 && <line x1="3" x2={W - 5} y1={y(goal)} y2={y(goal)} stroke="#ffffff3d" strokeDasharray="3 4" />}
      {/* nothing filled in yet: an empty place for it */}
      {now.values.length > 1 && <path d={`${d(now)}L${x(end.x)} ${y(0)}L${x(0)} ${y(0)}Z`} fill={GOLD} fillOpacity="0.13" />}
      {was && <path d={d(was)} fill="none" stroke={WAS_COLOR} strokeOpacity="0.7" strokeWidth="1.5" />}
      {now.values.length > 1 && <path d={d(now)} fill="none" stroke={GOLD} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
      {now.done !== null && now.values.length > 1 && <circle cx={x(end.x)} cy={y(end.y)} r="3" fill={GOLD} />}
    </svg>
  );
}

export interface SplitYear {
  year: string;
  principal: number;
  interest: number;
}

/**
 * Where each year's payments go: paying the loan down, or interest (early on, mostly interest). `years` are
 * the loan's as it is now, so the ones that go away by paying more show as empty.
 */
export function SplitChart({ data, years, rows, ariaLabel, className }: { data: SplitYear[]; years: SplitYear[]; rows: (year: string) => TooltipRow[]; ariaLabel: string; className?: string }) {
  const { f } = useI18n();
  const [box, { width, height }] = useSize<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const by = new Map(data.map((y) => [y.year, y]));
  // paying less each month can also make it longer
  const all = [...new Set([...years.map((y) => y.year), ...data.map((y) => y.year)])].sort();
  const top = Math.max(1, ...[...years, ...data].map((y) => y.principal + y.interest));
  const ticks = niceTicks(top, height < 220 ? 3 : 4);
  const max = ticks.at(-1) ?? 1;
  const up = 10;
  const band = Math.max(1, width - LEFT - RIGHT) / all.length;
  const bar = Math.min(44, band * 0.68);
  const y = (v: number) => up + (1 - v / max) * Math.max(1, height - up - FOOT);
  const every = [1, 2, 5, 10].find((n) => band * n >= 40) ?? 10;
  const block = (x: number, from: number, to: number, round: boolean) => {
    const h = from - to;
    const r = round ? Math.min(3, h, bar / 2) : 0;
    return `M${x} ${from}V${to + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${from}Z`;
  };
  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * width;
    setAt(Math.max(0, Math.min(all.length - 1, Math.floor((px - LEFT) / band))));
  };
  const keys = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    setAt((i) => Math.max(0, Math.min(all.length - 1, (i ?? 0) + step)));
  };

  return (
    <div
      ref={box}
      role="img"
      tabIndex={0}
      aria-label={ariaLabel}
      onPointerMove={point}
      onPointerDown={point}
      onPointerLeave={() => setAt(null)}
      onBlur={() => setAt(null)}
      onKeyDown={keys}
      className={cn("relative touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gold/60", className)}
    >
      {width > 0 && height > 0 && (
        <svg width={width} height={height} className="absolute inset-0 block" aria-hidden>
          {at !== null && <rect x={LEFT + band * at} y={4} width={band} height={height - FOOT - 2} rx="4" fill="#ffffff12" />}
          {ticks.map((v) => (
            <g key={v}>
              <line x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} stroke={v ? INK.grid : "#ffffff2e"} />
              <text x={LEFT - 8} y={y(v) + 4} textAnchor="end" {...label}>
                {f.moneyCompact(v)}
              </text>
            </g>
          ))}
          {all.map((year, i) => {
            const x = LEFT + band * i + (band - bar) / 2;
            const d = by.get(year);
            const mid = d ? y(d.principal) : 0;
            const end = d ? y(d.principal + d.interest) : 0;
            const gap = d && d.interest > 0 && mid - end > 2.5 ? 2 : 0;
            return (
              <g key={year}>
                {(every === 1 || Number(year) % every === 0) && (
                  <text x={x + bar / 2} y={height - 4} textAnchor="middle" {...label}>
                    {year}
                  </text>
                )}
                {d && d.principal > 0 && <path d={block(x, y(0), mid, !gap)} fill={PRINCIPAL_COLOR} />}
                {d && d.interest > 0 && mid - gap > end && <path d={block(x, mid - gap, end, true)} fill={INTEREST_COLOR} />}
              </g>
            );
          })}
        </svg>
      )}
      {at !== null && width > 0 && (
        <Tip x={LEFT + band * (at + 0.5)} width={width} top={6}>
          <TooltipBox title={all[at]} rows={rows(all[at])} />
        </Tip>
      )}
    </div>
  );
}
