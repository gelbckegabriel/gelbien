"use client";

import { useRef } from "react";
import { trend } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import type { MonthScene, SceneMark } from "@/lib/month-scene";
import { niceStep } from "@/lib/plot";
import type { Dataset } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { useMediaQuery } from "@/lib/use-media";
import { usePointed } from "@/lib/use-pointed";
import { useSize } from "@/lib/use-size";
import { clamp, round2 } from "@/lib/utils";
import { gatherPage } from "../slide-over";
import { CardBody, PointCard } from "./chart-card";
import { BAD, ChartCard, DataTable, EXTRA, GOLD, GOOD, INK, Legend } from "./kit";
import { MonthDrawing } from "./month-drawing";

/** the amounts' column, the months' names under it, and what's left free over it and at its right */
const SIDE = 56;
const FOOT = 30;
const TOP = 8;
const END = 8;

/** What came in and went out in each of the last `count` months */
export function TrendChart({ ds, month, count = 12, className }: { ds: Dataset; month: string; count?: number; className?: string }) {
  const { t, f } = useI18n();
  // Start at the first month with any spending, so months before you began tracking don't read as "saved everything".
  const all = trend(ds, month, count);
  const first = all.findIndex((d) => d.spent !== 0);
  // one-off money in stands on top of the planned income, in its own colour
  const data = (first > 0 ? all.slice(first) : all).map((d) => ({ ...d, net: round2(d.income - d.extra) }));
  const hasExtra = data.some((d) => d.extra > 0);
  const series = {
    net: { label: t("dash.trend.income"), color: GOOD },
    extra: { label: t("dash.extra"), color: EXTRA },
    spent: { label: t("dash.trend.spent"), color: BAD },
    saved: { label: t("dash.trend.saved"), color: GOLD },
  };
  const hasIncome = data.some((d) => d.income > 0);
  // twelve names would touch on a phone: their initials
  const initials = !useMediaQuery("(min-width: 640px)") && data.length > 7;

  return (
    <ChartCard viewKey="dash.trend"
      className={className}
      title={t("dash.trend.title", { n: count })}
      subtitle={t("dash.trend.subtitle")}
      legend={
        <Legend
          items={[
            ...(hasIncome ? [series.net] : []),
            ...(hasExtra ? [series.extra] : []),
            series.spent,
            ...(hasIncome ? [{ ...series.saved, kind: "line" as const }] : []),
          ]}
        />
      }
      table={
        <DataTable
          head={["", t("dash.trend.income"), ...(hasExtra ? [t("dash.extra")] : []), t("dash.trend.spent"), t("dash.trend.saved")]}
          rows={data.map((d) => [f.monthLong(d.month), f.money(d.net), ...(hasExtra ? [f.money(d.extra)] : []), f.money(d.spent), f.money(d.saved)])}
        />
      }
    >
      <Months data={data} count={count} hasIncome={hasIncome} initials={initials} />
    </ChartCard>
  );
}

type Month = ReturnType<typeof trend>[number] & { /** what was planned to come in, without extra money */ net: number };

function Months({ data, count, hasIncome, initials }: { data: Month[]; count: number; hasIncome: boolean; initials: boolean }) {
  const { t, f } = useI18n();
  const month = useUi((s) => s.month);
  const setMonth = useUi((s) => s.setMonth);
  const [box, { width, height }] = useSize<HTMLDivElement>();
  const { at, setAt, leave } = usePointed(box);

  const all = data.flatMap((d) => [d.spent, ...(hasIncome ? [d.net + d.extra, d.saved] : [])]);
  const [lo, hi] = [Math.min(0, ...all), Math.max(0, ...all)];
  const every = niceStep(Math.max(hi - lo, 1), 4);
  const [from, to] = [Math.floor(lo / every + 1e-6), Math.max(1, Math.ceil(hi / every - 1e-6))];
  const [left, right, base] = [SIDE, width - END, height - FOOT];
  const step = (right - left) / data.length;
  const unit = Math.max(1, base - TOP) / ((to - from) * every);
  const zero = base + from * every * unit;
  const y = (v: number) => zero - v * unit;
  const x = (i: number) => left + step * (i + 0.5);
  // what came in and what was spent, side by side
  const gap = 2;
  const w = Math.max(1, Math.min(count > 6 ? 26 : count > 3 ? 34 : 44, (step * 0.56 - gap) / 2));
  const came = { dx: -(w + gap / 2), w };
  const went = hasIncome || data.some((d) => d.extra > 0) ? { dx: gap / 2, w } : { dx: -w / 2, w };

  const marks: SceneMark[] = [];
  for (let n = from; n <= to; n++) {
    const v = n * every;
    marks.push({ kind: "rule", key: `rule ${v}`, y: y(v), color: n ? INK.grid : INK.axis }, { kind: "scale", key: `scale ${v}`, x: left - 8, y: y(v) + 4, text: f.moneyCompact(v), color: INK.muted });
  }
  for (const d of data) {
    const { month } = d;
    const bar = (series: string, color: string, top: number, bottom: number, round: number, more: { dx: number; w: number; alpha?: number }) =>
      marks.push({ kind: "bar", key: `${series} ${month}`, series, month, color, y: Math.min(top, bottom), h: Math.abs(bottom - top), round, ...more });
    // only the top of the pile is rounded
    if (d.net > 0) bar("net", GOOD, y(d.net), zero, d.extra > 0 ? 0 : 4, { ...came, alpha: 0.85 });
    if (d.extra > 0) {
      // a sliver of the card between the two, and never too thin to see
      const tall = Math.max(3, d.extra * unit - 2);
      const foot = y(d.net) - (d.net > 0 ? 2 : 0);
      bar("extra", EXTRA, foot - tall, foot, Math.min(4, tall), came);
    }
    if (d.spent) bar("spent", BAD, y(d.spent), zero, 4, { ...went, alpha: 0.85 });
    marks.push({ kind: "label", key: `month ${month}`, month, y: base + 16, text: initials ? f.monthShort(month).slice(0, 1) : f.monthShort(month), color: INK.muted, size: 11 });
  }
  if (hasIncome) {
    marks.push({ kind: "line", key: "saved", color: GOLD, width: 2, smooth: true, points: data.map((d) => ({ month: d.month, y: y(d.saved) })) });
    for (const d of data) marks.push({ kind: "dot", key: `saved ${d.month}`, month: d.month, y: y(d.saved), r: 3, fill: GOLD, stroke: INK.surface, width: 2 });
  }
  const scene: MonthScene = { from: data[0].month, to: data[data.length - 1].month, x: x(0), step, zero, unit, left, right, foot: base, marks };

  const over = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return clamp(Math.floor((((e.clientX - r.left) / r.width) * width - left) / step), 0, data.length - 1);
  };
  /** the month a press picks: a finger's first one only says what's in it */
  const picks = useRef<number | null>(null);
  const pick = (i: number) => {
    const to = data[i].month;
    setAt(null);
    if (to !== month) gatherPage(() => setMonth(to), to < month ? -1 : 1);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && at !== null) return pick(Math.min(at, data.length - 1));
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    setAt((i) => clamp((i ?? data.length) + by, 0, data.length - 1));
  };
  const i = at === null ? null : Math.min(at, data.length - 1);
  const d = i === null ? null : data[i];
  const into = d ? d.net + d.extra : 0;

  return (
    <div
      ref={box}
      role="img"
      tabIndex={0}
      aria-label={`${t("dash.trend.title", { n: count })}. ${t("dash.trend.subtitle")}`}
      onPointerMove={(e) => setAt(over(e))}
      onPointerDown={(e) => {
        const i = over(e);
        picks.current = e.pointerType !== "touch" || i === at ? i : null;
        setAt(i);
      }}
      {...leave}
      onKeyDown={keys}
      onClick={() => picks.current !== null && pick(picks.current)}
      className="relative min-h-56 w-full flex-1 cursor-pointer touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      {width > 0 && height > 0 && (
        <svg width={width} height={height} className="tabular absolute inset-0 block" aria-hidden>
          {i !== null && <rect x={left + i * step} y={TOP} width={step} height={base - TOP} fill="#ffffff08" />}
          <MonthDrawing name="trend" scene={scene} />
          {d && hasIncome && <circle cx={x(i!)} cy={y(d.saved)} r="5" fill={GOLD} stroke={INK.surface} strokeWidth="2" />}
        </svg>
      )}
      {d && width > 0 && (
        <PointCard box={box} at={{ x: x(i!), y: y(Math.max(into, d.spent, d.saved)) }}>
          <CardBody
            title={f.monthLong(d.month)}
            what={into > 0 ? t("review.f.in") : t("dash.trend.spent")}
            total={f.amount(into > 0 ? into : d.spent)}
            parts={into > 0 ? [{ name: t("dash.trend.spent"), amount: d.spent, color: BAD }, ...(d.saved > 0 ? [{ name: t("dash.trend.saved"), amount: d.saved, color: GOLD }] : [])] : []}
            of={Math.max(into, d.spent)}
            written={f.amount}
            note={
              (d.extra > 0 || (into > 0 && d.saved < 0)) && (
                <>
                  {into > 0 && d.saved < 0 && <p className="text-bad">{t("dash.trend.beyond", { amount: f.amount(-d.saved) })}</p>}
                  {d.extra > 0 && (
                    <p>
                      <span className="text-extra">+{f.amount(d.extra)}</span> {t("dash.extra").toLowerCase()}
                    </p>
                  )}
                </>
              )
            }
          />
        </PointCard>
      )}
    </div>
  );
}
