"use client";

import { useId } from "react";
import { useI18n } from "@/lib/i18n";
import { namesBeside, ticksBetween } from "@/lib/plot";
import { usePointed } from "@/lib/use-pointed";
import { useSize } from "@/lib/use-size";
import { clamp, cn } from "@/lib/utils";
import type { WorthAhead } from "@/lib/worth-ahead";
import { CardBody, PointCard } from "./chart-card";
import { BAD, GOOD, INK } from "./kit";

const BRIGHT = "#f3d894";
/** the months' names, and the marks' line under them */
const FOOT = 26;
const MARKS = 22;
const TOP = 14;
const MARK = 8;

/** Wide enough to place some words, without measuring them */
const wide = (text: string, size: number) => text.length * size * 0.56;

/** Something that's over in a month: its last payment */
export interface WorthMark {
  month: string;
  name: string;
  color: string;
  /** what it was taking a month */
  monthly: number;
}

/**
 * Net worth month by month: what it was, a dot at the end of each month; today; and where it's heading, with its likely
 * range around it (worth-ahead.ts). Between the lowest and the highest, not from zero: it's how it moves that's
 * looked at. Under the months, what's paid off in them.
 */
export function WorthChart({ past, ahead, marks, written, className }: Pick<WorthAhead, "past" | "ahead"> & { marks: WorthMark[]; written: (n: number) => string; className?: string }) {
  const { t, f } = useI18n();
  const id = useId().replace(/[^\w-]/g, "");
  const [box, { width, height }] = useSize<HTMLDivElement>();
  const { at, setAt, leave } = usePointed(box);
  const now = past.length - 1;
  const all = [...past, ...ahead];
  const count = all.length - 1;
  const last = all[count];
  const narrow = width < 560;

  const values = [...past.map((p) => p.total), ...ahead.flatMap((p) => [p.low, p.high])];
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  // something under the lowest: it isn't zero
  const floor = lo - (hi - lo) * 0.14;
  const lines = narrow || hi === lo ? [] : ticksBetween(floor, hi, 3);

  const ending = written(last.total);
  const left = narrow ? 7 : Math.max(30, ...lines.map((v) => wide(f.moneyCompact(v), 11))) + 10;
  const right = narrow || !ahead.length ? 9 : Math.max(wide(ending, 13), wide(f.monthYear(last.month), 11.5)) + 16;
  const base = height - FOOT - (marks.length ? MARKS : 0);
  const step = (width - left - right) / Math.max(1, count);
  const x = (i: number) => left + i * step;
  const y = (v: number) => (hi === lo ? (TOP + base) / 2 : TOP + (1 - (v - floor) / (hi - floor)) * Math.max(1, base - TOP));
  const line = (points: { i: number; v: number }[]) => points.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join("");

  const was = past.map((p, i) => ({ i, v: p.total }));
  const today = was[now];
  const next = [today, ...ahead.map((p, k) => ({ i: now + 1 + k, v: p.total }))];
  const likely = [today, ...ahead.map((p, k) => ({ i: now + 1 + k, v: p.high })), ...ahead.map((p, k) => ({ i: now + 1 + k, v: p.low })).reverse()];
  const went = past[now].total >= past[0].total ? GOOD : BAD;
  const goes = last.total >= past[now].total ? GOOD : BAD;

  // every month that fits, going out from this one
  const every = [1, 2, 3, 4, 6].find((n) => step * n >= 36) ?? 6;
  const signs = marks.map((m) => ({ ...m, x: x(all.findIndex((p) => p.month === m.month)), label: t("dash.nw.paidOff", { name: m.name }) }));
  const placed = namesBeside(signs.map((s) => ({ x: s.x, width: wide(s.label, 10) + 6 })), MARK, width);

  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(clamp(Math.round((((e.clientX - r.left) / r.width) * width - left) / step), 0, count));
  };
  const keys = (e: React.KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    setAt((i) => clamp((i ?? now - by) + by, 0, count));
  };
  const i = at === null ? null : Math.min(at, count);
  const then = i === null ? null : (past[i] ?? null);
  const coming = i === null || i <= now ? null : ahead[i - now - 1];
  const over = coming ? marks.filter((m) => m.month === coming.month) : [];

  return (
    <div
      ref={box}
      role="img"
      tabIndex={0}
      aria-label={ahead.length ? t("dash.nw.aria", { now: written(past[now].total), amount: ending, month: f.monthYear(last.month) }) : t("nw.title")}
      onPointerMove={point}
      onPointerDown={point}
      {...leave}
      onKeyDown={keys}
      className={cn("relative touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gold/60", className)}
    >
      {width > 0 && height > 0 && (
        <svg width={width} height={height} className="tabular absolute inset-0 block" aria-hidden>
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={went} stopOpacity="0.26" />
              <stop offset="1" stopColor={went} stopOpacity="0.03" />
            </linearGradient>
          </defs>
          {lines.map((v) => (
            <g key={v}>
              <path d={`M${left} ${y(v)}H${width - right}`} stroke={INK.grid} />
              <text x={left - 10} y={y(v) + 4} textAnchor="end" fontSize="11" fill={INK.muted}>
                {f.moneyCompact(v)}
              </text>
            </g>
          ))}
          {now > 0 && <path d={`${line(was)}L${x(now)} ${base}L${x(0)} ${base}Z`} fill={`url(#${id})`} />}
          {ahead.length > 0 && <path d={`${line(likely)}Z`} fill={goes} fillOpacity="0.13" />}
          {ahead.length > 0 && <path d={`M${x(now)} ${TOP - 8}V${base}`} stroke="#ffffff2e" strokeDasharray="2 4" />}
          {now > 0 && <path d={line(was)} fill="none" stroke={went} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
          {ahead.length > 0 && <path d={line(next)} fill="none" stroke={goes} strokeWidth="2.3" strokeDasharray="1 6" strokeLinecap="round" />}
          {was.slice(0, -1).map((p) => (
            <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r="3" fill={went} />
          ))}
          {ahead.length > 0 && <circle cx={x(count)} cy={y(last.total)} r="4.5" fill={INK.surface} stroke={goes} strokeWidth="2.2" />}
          <circle cx={x(now)} cy={y(past[now].total)} r="5.5" fill={BRIGHT} stroke={INK.surface} strokeWidth="2.5" />
          {!narrow && ahead.length > 0 && (
            <>
              <text x={x(count) + 12} y={y(last.total) - 2} fontSize="11.5" fill={INK.muted}>
                {f.monthYear(last.month)}
              </text>
              <text x={x(count) + 12} y={y(last.total) + 13} fontSize="13" fontWeight="600" fill={INK.primary}>
                {ending}
              </text>
            </>
          )}
          {all.map((p, k) => {
            if ((k - now) % every) return null;
            // the ones at the ends stay inside
            const anchor = k === 0 && now > 0 ? "start" : k === count && now + ahead.length > 0 && right < 20 ? "end" : "middle";
            const year = !narrow && p.month.endsWith("-01") ? ` ’${p.month.slice(2, 4)}` : "";
            return (
              <text key={p.month} x={x(k) + (anchor === "start" ? -5 : anchor === "end" ? 6 : 0)} y={base + 18} textAnchor={anchor} fontSize="11" fontWeight={k === now ? 600 : 400} fill={k === now ? BRIGHT : INK.muted}>
                {k === now ? t("dash.nw.now") : f.monthShort(p.month) + year}
              </text>
            );
          })}
          {signs.map((s, k) => {
            const line = height - MARK - 3;
            return (
              <g key={`${s.month} ${s.name}`}>
                <circle cx={s.x} cy={line} r={MARK - 0.5} fill={s.color} fillOpacity="0.15" stroke={s.color} />
                <path d={`M${s.x - 3} ${line}l2.2 2.4 4-4.6`} fill="none" stroke={s.color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                {placed[k] && (
                  <text x={s.x + (placed[k] === "after" ? 1 : -1) * (MARK + 5)} y={line + 4} textAnchor={placed[k] === "after" ? "start" : "end"} fontSize="11.5" fill={INK.muted}>
                    {s.label}
                  </text>
                )}
              </g>
            );
          })}
          {i !== null && (
            <>
              <path d={`M${x(i)} ${y(all[i].total)}V${base}`} stroke="#ffffff40" />
              <circle cx={x(i)} cy={y(all[i].total)} r="4.5" fill={INK.primary} stroke={INK.surface} strokeWidth="2" />
            </>
          )}
        </svg>
      )}
      {i !== null && width > 0 && (
        <PointCard box={box} at={{ x: x(i), y: y(all[i].total) }}>
          <CardBody
            title={i === now ? t("dash.fc.today") : f.monthLong(all[i].month)}
            total={written(all[i].total)}
            rows={
              then
                ? [
                    { label: t("nw.assets"), value: f.amount(then.assets) },
                    { label: t("nw.debts"), value: f.amount(then.debts) },
                  ]
                : coming && coming.low !== coming.high
                  ? [{ label: t("dash.fc.range"), value: `${written(coming.low)} – ${written(coming.high)}` }]
                  : []
            }
            note={
              (over.length > 0 || !!coming?.paydays) && (
                <>
                  {over.map((m) => (
                    <p key={m.name}>{t("dash.nw.frees", { name: m.name, amount: f.amount(m.monthly) })}</p>
                  ))}
                  {/* why the line goes up more there */}
                  {!!coming?.paydays && <p>{t("dash.nw.morePays", { n: coming.paydays })}</p>}
                </>
              )
            }
          />
        </PointCard>
      )}
    </div>
  );
}
