"use client";

import { useI18n } from "@/lib/i18n";
import type { MonthScene, SceneMark } from "@/lib/month-scene";
import { namesBeside, ticksBetween } from "@/lib/plot";
import { usePointed } from "@/lib/use-pointed";
import { useSize } from "@/lib/use-size";
import { clamp, cn } from "@/lib/utils";
import type { WorthAhead } from "@/lib/worth-ahead";
import { CardBody, PointCard } from "./chart-card";
import { BAD, GOOD, INK } from "./kit";
import { MonthDrawing } from "./month-drawing";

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
export function WorthChart({ past, ahead, ended, marks, written, className }: Pick<WorthAhead, "past" | "ahead"> & { /** it isn't today that it's at, but the end of a month that's over */ ended?: boolean; marks: WorthMark[]; written: (n: number) => string; className?: string }) {
  const { t, f } = useI18n();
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
  const went = past[now].total >= past[0].total ? GOOD : BAD;
  const goes = last.total >= past[now].total ? GOOD : BAD;

  // every month that fits, going out from this one
  const every = [1, 2, 3, 4, 6].find((n) => step * n >= 36) ?? 6;
  const signs = marks.map((m) => ({ ...m, x: x(all.findIndex((p) => p.month === m.month)), label: t("dash.nw.paidOff", { name: m.name }) }));
  const placed = namesBeside(signs.map((s) => ({ x: s.x, width: wide(s.label, 10) + 6 })), MARK, width);

  // what each month has, so that it's told apart when the months change (MonthDrawing)
  const months: SceneMark[] = lines.flatMap((v): SceneMark[] => [
    { kind: "rule", key: `rule ${v}`, y: y(v), color: INK.grid },
    { kind: "scale", key: `scale ${v}`, x: left - 10, y: y(v) + 4, text: f.moneyCompact(v), color: INK.muted },
  ]);
  const was = past.map((p) => ({ month: p.month, y: y(p.total) }));
  const today = was[now];
  if (now > 0) months.push({ kind: "area", key: "was under", color: went, alpha: [0.26, 0.03], points: was.map((p) => ({ month: p.month, top: p.y, bottom: base })) });
  if (ahead.length) {
    months.push(
      { kind: "area", key: "range", color: goes, alpha: 0.13, points: [{ month: today.month, top: today.y, bottom: today.y }, ...ahead.map((p) => ({ month: p.month, top: y(p.high), bottom: y(p.low) }))] },
      { kind: "stem", key: "now", month: today.month, y: TOP - 8, to: base, color: "#ffffff2e", dash: "2 4" },
    );
  }
  if (now > 0) months.push({ kind: "line", key: "was", color: went, width: 2.5, points: was });
  if (ahead.length) months.push({ kind: "line", key: "next", color: goes, width: 2.3, dash: "1 6", points: [today, ...ahead.map((p) => ({ month: p.month, y: y(p.total) }))] });
  for (const p of was.slice(0, -1)) months.push({ kind: "dot", key: `was ${p.month}`, month: p.month, y: p.y, r: 3, fill: went });
  // where it ends, and how much that is beside it
  if (ahead.length && !narrow)
    months.push(
      { kind: "label", key: `end ${last.month}`, high: true, month: last.month, dx: 12, y: y(last.total) - 2, anchor: "start", size: 11.5, text: f.monthYear(last.month), color: INK.muted },
      { kind: "label", key: `ending ${last.month}`, high: true, month: last.month, dx: 12, y: y(last.total) + 13, anchor: "start", size: 13, weight: 600, text: ending, color: INK.primary },
    );
  if (ahead.length) months.push({ kind: "dot", key: `end dot ${last.month}`, month: last.month, y: y(last.total), r: 4.5, fill: INK.surface, stroke: goes, width: 2.2 });
  months.push({ kind: "dot", key: "today", month: today.month, y: today.y, r: 5.5, fill: BRIGHT, stroke: INK.surface, width: 2.5 });
  all.forEach((p, k) => {
    if ((k - now) % every) return;
    // the ones at the ends stay inside
    const anchor = k === 0 && now > 0 ? "start" : k === count && count > 0 && right < 20 ? "end" : "middle";
    const year = !narrow && p.month.endsWith("-01") ? ` ’${p.month.slice(2, 4)}` : "";
    months.push({
      kind: "label",
      key: `month ${p.month}`,
      month: p.month,
      dx: anchor === "start" ? -5 : anchor === "end" ? 6 : 0,
      y: base + 18,
      anchor,
      size: 11,
      text: k === now && !ended ? t("dash.nw.now") : f.monthShort(p.month) + year,
      weight: k === now ? 600 : 400,
      color: k === now ? BRIGHT : INK.muted,
    });
  });
  signs.forEach((s, k) => {
    const line = height - MARK - 3;
    const key = `${s.month} ${s.name}`;
    months.push({ kind: "dot", key, month: s.month, y: line, r: MARK - 0.5, fill: s.color, fillAlpha: 0.15, stroke: s.color, width: 1, tick: true });
    const side = placed[k] === "after" ? 1 : -1;
    if (placed[k]) months.push({ kind: "label", key: `${key} paid`, month: s.month, dx: side * (MARK + 5), y: line + 4, anchor: side > 0 ? "start" : "end", size: 11.5, text: s.label, color: INK.muted });
  });
  const [lowest, highest] = [y(floor), y(hi)];
  const scene: MonthScene = {
    from: all[0].month,
    to: last.month,
    x: left,
    step,
    unit: hi === lo ? 0 : (lowest - highest) / (hi - floor),
    zero: hi === lo ? 0 : lowest + (floor * (lowest - highest)) / (hi - floor),
    left,
    right: width - right,
    foot: base,
    marks: months,
  };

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
      aria-label={ahead.length ? t(ended ? "dash.nw.ariaThen" : "dash.nw.aria", { now: written(past[now].total), amount: ending, month: f.monthYear(last.month), ...(ended && { date: f.monthYear(past[now].month) }) }) : t("nw.title")}
      onPointerMove={point}
      onPointerDown={point}
      {...leave}
      onKeyDown={keys}
      className={cn("relative touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gold/60", className)}
    >
      {width > 0 && height > 0 && (
        <svg width={width} height={height} className="tabular absolute inset-0 block" aria-hidden>
          <MonthDrawing name="worth" scene={scene} />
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
            title={i === now && !ended ? t("dash.fc.today") : f.monthLong(all[i].month)}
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
