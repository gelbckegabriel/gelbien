"use client";

import { TrendingDown, TrendingUp } from "lucide-react";
import { useId } from "react";
import { paceSeries, type MonthForecast } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { dayTicks, nameSpot, withCrossings, type Pair } from "@/lib/plot";
import { spread } from "@/lib/road-steps";
import { hillOf } from "@/lib/ways";
import type { Dataset } from "@/lib/types";
import { usePointed } from "@/lib/use-pointed";
import { useSize } from "@/lib/use-size";
import { addMonths, clamp, cn, pad, round2, todayISO } from "@/lib/utils";
import { AnimatedNumber } from "../ui/misc";
import { CardBody, PointCard } from "./chart-card";
import { PaceHill } from "./pace-hill";
import { BAD, ChartCard, DataTable, GOLD, GOOD, INK } from "./kit";

const LAST = "#6b6862";

/** One day of the chart: what was spent by it (or, past today, where it's heading), the plan, and the month before */
interface Day {
  day: number;
  actual: number | null;
  pace: number | null;
  last: number | null;
  forecast: number | null;
  low: number | null;
  high: number | null;
}

/**
 * What was spent against the plan, day by day: how far under or over it the month ends, said first, then the two lines
 * with what's between them in green or red, and where it's heading, as a hill of all the ways it could end.
 */
export function PaceChart({ ds, month, forecast, budget = 0, className }: { ds: Dataset; month: string; forecast?: MonthForecast | null; budget?: number; className?: string }) {
  const { t, f } = useI18n();
  // nothing left to forecast on the last day
  const fc = forecast && forecast.daysLeft > 0 ? forecast : null;
  const path = new Map(fc?.path.map((p) => [p.day, p]));
  const days: Day[] = paceSeries(ds, month).map((d) => {
    const p = path.get(d.day);
    return { ...d, forecast: p?.value ?? null, low: p?.low ?? null, high: p?.high ?? null };
  });
  const spent = days.findLast((d) => d.actual !== null)?.actual ?? null;
  const hasPlan = budget > 0;
  const date = f.dateShort(`${month}-${pad(days.length)}`);
  const lastLabel = f.monthName(addMonths(month, -1));
  const name = f.monthName(month);
  // where it ends: known once it's over, else where it's heading
  const end = fc ? fc.end : spent;
  const by = hasPlan && end !== null ? round2(budget - end) : null;
  // over the plan already, or only heading there
  const tone = by === null ? "text-ink" : by >= 0 ? "text-good" : fc && fc.spent <= budget ? "text-warn" : "text-bad";
  const range = fc && fc.high > fc.low ? { low: f.amount(fc.low), high: f.amount(fc.high) } : null;
  const head =
    by !== null
      ? { value: Math.abs(by), says: fc ? t(by >= 0 ? "dash.pace.underBy" : "dash.pace.overBy", { date }) : t(by >= 0 ? "dash.pace.underIn" : "dash.pace.overIn", { month: name }) }
      : end !== null
        ? { value: end, says: fc ? t("dash.pace.by", { date }) : t("dash.pace.in", { month: name }) }
        : hasPlan
          ? { value: budget, says: t("dash.pace.planned", { month: name }) }
          : null;
  const Trend = by !== null && by >= 0 ? TrendingDown : TrendingUp;
  // the amount itself is over the lines when there's no plan to be over or under
  const hill = fc?.ways ? hillOf(fc.ways, fc.sample, fc.certain) : null;
  // the hill says it, unless there's only one way it can go
  const heading = fc
    ? !hill && (by === null ? range && t("dash.pace.likely", range) : t("dash.pace.heading", { amount: f.amount(fc.end) }))
    : by !== null && end !== null
      ? t("dash.pace.ended", { amount: f.amount(end), budget: f.amount(budget) })
      : null;

  return (
    <ChartCard
      viewKey="dash.pace"
      className={className}
      title={t("dash.pace.title")}
      table={
        <DataTable
          head={["#", t("dash.pace.actual"), ...(fc ? [t("dash.pace.forecast"), t("dash.fc.range")] : []), t("dash.pace.budget"), lastLabel]}
          rows={days.map((d) => [
            d.day,
            d.actual === null ? "—" : f.money(d.actual),
            ...(fc ? [d.forecast === null ? "—" : f.money(d.forecast), d.low === null || d.high === null || d.low === d.high ? "—" : `${f.money(d.low)} – ${f.money(d.high)}`] : []),
            d.pace === null ? "—" : f.money(d.pace),
            d.last === null ? "—" : f.money(d.last),
          ])}
        />
      }
    >
      {head && (
        <div className="@container -mt-2 mb-3">
          {/* side by side where there's room: the hill goes up beside the card's title, clear of its button */}
          <div className={cn(hill && "@[32rem]:flex @[32rem]:items-end @[32rem]:justify-between @[32rem]:gap-6")}>
            <div>
              <p className={cn("flex flex-wrap items-baseline gap-x-2", hill && "@[32rem]:flex-col")}>
                <AnimatedNumber value={head.value} format={f.money} smallCents className={cn("text-[28px] font-semibold leading-tight tracking-tight", tone)} />
                <span className="text-sm text-ink-2">{head.says}</span>
              </p>
              {heading && (
                <p className="tabular mt-1 flex items-start gap-1.5 text-[13px] leading-snug text-ink-3">
                  {fc && <Trend aria-hidden className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", by === null ? "text-ink-3" : tone)} />}
                  <span>{heading}</span>
                </p>
              )}
            </div>
            {fc?.ways && hill && <PaceHill fc={fc} ways={fc.ways} hill={hill} plan={hasPlan ? budget : null} last={`${month}-${pad(days.length)}`} className="mt-2.5 @[32rem]:-mt-8 @[32rem]:mr-11 @[32rem]:w-[23rem] @[32rem]:shrink-0" />}
          </div>
        </div>
      )}
      <Plot days={days} month={month} budget={hasPlan ? budget : null} lastLabel={lastLabel} />
      {fc && (fc.billsDue > 0 || fc.usualDaily > 0) && (
        <p className="tabular mt-3 border-t border-line pt-3 text-xs leading-relaxed text-ink-3">
          {t(fc.billsDue <= 0 ? "dash.pace.toComeNoBills" : fc.usualDaily > 0 ? "dash.pace.toCome" : "dash.pace.toComeBills", { bills: f.amount(fc.billsDue), daily: f.amount(fc.usualDaily) })}
        </p>
      )}
    </ChartCard>
  );
}

const path = (points: { x: number; y: number }[]) => points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");

function Plot({ days, month, budget, lastLabel }: { days: Day[]; month: string; budget: number | null; lastLabel: string }) {
  const { t, f } = useI18n();
  const id = useId().replace(/[^\w-]/g, "");
  const [box, { width, height }] = useSize<HTMLDivElement>();
  const { at, setAt, leave } = usePointed(box);
  const count = days.length;
  // the plan's and your amounts at the lines' ends, where there's room; on a phone only which is which
  const narrow = width < 520;
  const names = [t("dash.pace.plan"), t("dash.pace.you")];
  const right = narrow ? 13 + Math.max(...names.map((n) => n.length)) * 6.6 : 88;
  const left = 8;
  const step = (width - left - right) / Math.max(1, count - 1);
  const foot = 22;
  const top = 14;
  const x = (day: number) => left + (day - 1) * step;

  const values = days.flatMap((d) => [d.actual, d.pace, d.last, d.forecast, d.low, d.high]).filter((v): v is number => v !== null);
  const hi = Math.max(...values, 0);
  const lo = Math.min(...values, hi);
  // from a little under the lowest: it's how far apart the lines are that's looked at
  const floor = lo - (hi - lo) * 0.06;
  const y = (v: number) => top + (1 - (v - floor) / Math.max(0.01, hi - floor)) * Math.max(1, height - top - foot);

  const lineOf = (key: "actual" | "pace" | "last" | "forecast") => days.flatMap((d) => (d[key] === null ? [] : [{ x: x(d.day), y: y(d[key]) }]));
  const actual = lineOf("actual");
  const pace = lineOf("pace");
  // a month before the first expense says nothing
  const last = days.some((d) => d.last) ? lineOf("last") : [];
  const ahead = lineOf("forecast");
  const band = days.filter((d) => d.low !== null && d.high !== null);
  // from today on, where it's heading
  const you = (d: Day) => d.actual ?? d.forecast;
  const today = month === todayISO().slice(0, 7) ? (days.findLast((d) => d.actual !== null)?.day ?? null) : null;
  const between = (part: Day[], over: boolean) => {
    const pairs = withCrossings(part.flatMap((d): Pair[] => (you(d) === null || d.pace === null ? [] : [{ x: x(d.day), a: y(you(d)!), b: y(d.pace) }])));
    if (pairs.length < 2) return "";
    // on the screen, over the plan is a smaller y
    return `${path(pairs.map((p) => ({ x: p.x, y: over ? Math.min(p.a, p.b) : Math.max(p.a, p.b) })))}${path([...pairs].reverse().map((p) => ({ x: p.x, y: p.b }))).replace("M", "L")}Z`;
  };
  const gone = days.filter((d) => d.actual !== null);
  const coming = days.filter((d) => d.forecast !== null);

  const end = ahead.at(-1) ?? (actual.length === count ? actual.at(-1) : undefined);
  const endValue = days[count - 1] ? you(days[count - 1]) : null;
  const goal = budget === null ? undefined : pace.at(-1);
  // kept from running into each other when the lines end close, and on the drawing
  const ends = [goal, end].filter((p) => p !== undefined).sort((a, b) => a.y - b.y);
  const endY = new Map(spread(ends.map((p) => p.y), narrow ? 15 : 31, narrow ? 8 : 14, height - foot).map((v, i) => [ends[i], v]));
  const name = width > 0 && last.length > 1 ? nameSpot(last, [pace, actual, ahead], lastLabel.length * 6 + 6, 12, { left, right: width - right, top, bottom: height - foot }) : null;

  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(clamp(Math.round((((e.clientX - r.left) / r.width) * width - left) / step), 0, count - 1));
  };
  const keys = (e: React.KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    setAt((i) => clamp((i ?? (today ?? 1) - 1 - by) + by, 0, count - 1));
  };
  const on = at === null ? null : days[at];
  const spent = on ? you(on) : null;
  const main = on ? (spent ?? on.pace ?? on.last) : null;

  return (
    <div
      ref={box}
      role="img"
      tabIndex={0}
      aria-label={t("dash.pace.aria", { month: f.monthLong(month) })}
      onPointerMove={point}
      onPointerDown={point}
      {...leave}
      onKeyDown={keys}
      className="relative min-h-60 flex-1 touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      {width > 0 && height > 0 && (
        <svg width={width} height={height} className="tabular absolute inset-0 block" aria-hidden>
          <defs>
            <linearGradient id={`${id}-likely`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor={GOLD} stopOpacity="0.1" />
              <stop offset="1" stopColor={GOLD} stopOpacity="0.24" />
            </linearGradient>
          </defs>
          {([[gone, 0.24], [coming, 0.13]] as const).map(([part, opacity], i) => (
            <g key={i} fillOpacity={opacity}>
              <path d={between(part, false)} fill={GOOD} />
              <path d={between(part, true)} fill={BAD} />
            </g>
          ))}
          {band.length > 1 && <path d={`${path(band.map((d) => ({ x: x(d.day), y: y(d.high!) })))}${path([...band].reverse().map((d) => ({ x: x(d.day), y: y(d.low!) }))).replace("M", "L")}Z`} fill={`url(#${id}-likely)`} />}
          {last.length > 1 && <path d={path(last)} fill="none" stroke={LAST} strokeWidth="1.4" strokeLinejoin="round" />}
          {pace.length > 1 && <path d={path(pace)} fill="none" stroke={INK.secondary} strokeOpacity="0.75" strokeWidth="1.6" strokeLinejoin="round" />}
          {ahead.length > 1 && <path d={path(ahead)} fill="none" stroke={GOLD} strokeWidth="2.2" strokeDasharray="1 5" strokeLinecap="round" />}
          {actual.length > 1 && <path d={path(actual)} fill="none" stroke={GOLD} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
          {name && (
            <text x={name.x} y={name.y + 4} textAnchor="middle" fontSize="11" fill={INK.muted}>
              {lastLabel}
            </text>
          )}
          {today !== null && actual.length > 0 && (
            <>
              <path d={`M${x(today)} ${actual.at(-1)!.y + 8}V${height - foot + 3}`} stroke="#ffffff2e" strokeDasharray="2 4" />
              <circle cx={x(today)} cy={actual.at(-1)!.y} r="5.5" fill="#f3d894" stroke={INK.surface} strokeWidth="2.5" />
            </>
          )}
          {goal && (
            <>
              <circle cx={goal.x} cy={goal.y} r="3" fill={INK.secondary} />
              <End x={goal.x + 9} y={endY.get(goal)!} name={names[0]} amount={narrow ? null : f.amount(budget!)} color={INK.secondary} />
            </>
          )}
          {end && endValue !== null && (
            <>
              <circle cx={end.x} cy={end.y} r="4" fill={ahead.length ? INK.surface : GOLD} stroke={GOLD} strokeWidth="2" />
              <End x={end.x + 9} y={endY.get(end)!} name={names[1]} amount={narrow ? null : f.amount(endValue)} color="#f3d894" />
            </>
          )}
          {dayTicks(count, step, today).map((day) => {
            const now = day === today;
            const lit = on?.day === day;
            return (
              <g key={day}>
                {now && <rect x={x(day) - 9} y={height - foot + 5} width="18" height="15" rx="7.5" fill={GOLD} fillOpacity="0.2" />}
                <text x={x(day)} y={height - foot + 16} textAnchor="middle" fontSize={narrow ? 10.5 : 11} fontWeight={now || lit ? 600 : 400} fill={now ? "#f3d894" : lit ? INK.primary : INK.muted}>
                  {day}
                </text>
              </g>
            );
          })}
          {on && main !== null && (
            <>
              <path d={`M${x(on.day)} ${top - 6}V${height - foot + 3}`} stroke="#ffffff40" />
              <circle cx={x(on.day)} cy={y(main)} r="4.5" fill={spent === null ? INK.secondary : GOLD} stroke={INK.surface} strokeWidth="2" />
            </>
          )}
        </svg>
      )}
      {on && main !== null && width > 0 && (
        <PointCard box={box} at={{ x: x(on.day), y: y(main) }}>
          <CardBody
            title={f.day(`${month}-${pad(on.day)}`)}
            what={on.actual !== null ? undefined : t(on.forecast !== null ? "dash.pace.forecast" : on.pace !== null ? "dash.pace.budget" : "dash.pace.last")}
            total={f.amount(main)}
            rows={[
              // the likely range, once the forecast has spread out
              ...(on.actual === null && on.low !== null && on.high !== null && on.high > on.low ? [{ label: t("dash.fc.range"), value: `${f.amount(on.low)} – ${f.amount(on.high)}` }] : []),
              ...(on.pace !== null && spent !== null ? [{ label: t("dash.pace.budget"), value: f.amount(on.pace), color: INK.secondary }] : []),
              // what was spent by then last month says nothing about a forecast
              ...(on.last !== null && on.actual !== null ? [{ label: lastLabel, value: f.amount(on.last), color: LAST }] : []),
            ]}
          />
        </PointCard>
      )}
    </div>
  );
}

/** A line's name where it ends, over its amount when there's room for one */
function End({ x, y, name, amount, color }: { x: number; y: number; name: string; amount: string | null; color: string }) {
  if (amount === null)
    return (
      <text x={x} y={y + 4} fontSize="11.5" fontWeight="500" fill={color}>
        {name}
      </text>
    );
  return (
    <>
      <text x={x} y={y - 3} fontSize="11.5" fill={INK.muted}>
        {name}
      </text>
      <text x={x} y={y + 11.5} fontSize="12.5" fontWeight="600" fill={color}>
        {amount}
      </text>
    </>
  );
}
