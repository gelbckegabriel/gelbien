"use client";

import { Package } from "lucide-react";
import { useId } from "react";
import { REST_COLOR } from "@/lib/defaults";
import { useI18n } from "@/lib/i18n";
import { endsOnLess, evened, inAll, monthScale, spread, stepsOf, type Strand } from "@/lib/road-steps";
import { usePointed } from "@/lib/use-pointed";
import { useSize } from "@/lib/use-size";
import { addMonths, clamp, cn, sum } from "@/lib/utils";
import { ICONS } from "../icons";
import { CardBody, PointCard, type CardPart } from "./chart-card";
import { GOLD } from "./kit";

/** A commitment on the road */
export interface Stop extends Strand {
  id: string;
  name: string;
  icon: string;
  color: string;
  /** how much of it is paid, 0–1 */
  paid: number;
}

/** over the first step, for its amount */
const TOP = 22;

/** What it's drawn on, for what's cut out around the stops: a ticket, or what `--road-bg` says */
const BG = "var(--road-bg, var(--color-ticket))";

/**
 * What the commitments take each month: a line going down a step as each one ends, over a road where they are the stops.
 * With `added`, the one being tried, they're grey and it goes on top in its own colour. Without it each drop has the
 * colour of the one that ends, as tall as what it took.
 *
 * Plain SVG drawn at its own size: it's redrawn on every step of a slider under a finger.
 */
export function RoadSteps({ stops, added, said, span, nowMonth, phone, size, signs, onStop, ariaLabel, className, style }: {
  stops: Stop[];
  added?: Stop;
  /** an amount that's written over the chart already: not said again on its step */
  said?: number;
  /** months to draw: it doesn't change while something is tried */
  span: number;
  nowMonth: string;
  phone?: boolean;
  /** the stops' own */
  size?: number;
  /** what's under the road, instead of each one's name and last month: a sign for each stop, coin included; or nothing (they're listed somewhere else) */
  signs?: { width: number; height: number; of: (stop: Stop) => React.ReactNode } | "none";
  /** pressing a stop, where it has no sign that does it */
  onStop?: (id: string) => void;
  ariaLabel: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { t, f } = useI18n();
  const id = useId();
  const [box, { width, height }] = useSize<HTMLDivElement>();
  const { at, setAt, leave } = usePointed(box);

  const all = (added ? [...stops, added] : [...stops]).sort((a, b) => a.end - b.end);
  // drawn with their usual payment to the end; what's said about a month is what it really takes
  const drawn = all.map(evened);
  const without = inAll(stops.map(evened), span);
  const total = inAll(drawn, span);
  const real = inAll(all, span);
  const place = monthScale(Math.min(...all.map((s) => s.end)) + 1, span);
  const r = size ?? (phone ? 28 : 34);
  const own = signs && signs !== "none" ? signs : null;
  // names when they fit side by side
  const named = !signs && !phone && all.length * 88 <= width;
  const foot = r / 2 + (own ? own.height : signs ? 4 : named ? 44 : 26);
  const right = own ? own.width / 2 : phone ? r / 2 : 30;
  /** where the steps stand, and the road under them */
  const drop = r > 36 ? 32 : 26;
  const base = Math.max(TOP + 30, height - foot - drop);
  const road = base + drop;
  const x = (m: number) => place(m) * Math.max(1, width - right);
  const most = Math.max(...total, 1);
  const y = (v: number) => TOP + (1 - v / most) * (base - TOP);
  const line = (values: number[], from = 0, to = span) => {
    const steps = stepsOf(values.slice(from, to));
    return steps.map((s, i) => `${i ? "V" : `M${x(from).toFixed(1)} `}${y(s.amount).toFixed(1)}H${x(from + s.to).toFixed(1)}`).join("");
  };
  // the last month they take anything, which can be before the end of the line
  const until = Math.max(1, ...stops.map((s) => s.end + 1));
  const start = added ? Math.max(0, added.amounts.findIndex((a) => a > 0)) : 0;
  const done = added ? added.end + 1 : span;
  const under = (values: number[], m: number) => y(values[Math.min(m, span - 1)] ?? 0);
  // up onto what's paid already, along its own steps, and down again
  const over = `M${x(start).toFixed(1)} ${under(without, start).toFixed(1)}V${under(total, start).toFixed(1)}${line(total, start, done).replace(/^M[\d.]+ [\d.]+/, "")}V${(done < span ? under(without, done) : base).toFixed(1)}`;
  const band = `${line(total, start, done)}${stepsOf(without.slice(start, done))
    .reverse()
    .map((s) => `L${x(start + s.to).toFixed(1)} ${y(s.amount).toFixed(1)}H${x(start + s.from).toFixed(1)}`)
    .join("")}Z`;
  // amounts go on the steps with room for them, and always on the highest: nothing is beside it
  const written = stepsOf(total).filter((s) => s.amount > 0 && !(said !== undefined && Math.abs(s.amount - said) < 1) && (s.amount >= most - 1 || x(s.to) - x(s.from) >= f.amount(s.amount).length * 7.6 + 8));
  const want = all.map((s) => x(s.end + 1));
  const spots = spread(want, own ? own.width : phone ? r + 10 : named ? 84 : 44, own ? own.width / 2 : phone ? r / 2 + 20 : named ? 60 : 38, Math.max(60, width - right));

  const point = (e: React.PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - b.left) / b.width) * width;
    let m = 0;
    while (m < span - 1 && x(m + 1) < px) m++;
    setAt(m);
  };
  const keys = (e: React.KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1, PageUp: 12, PageDown: -12 }[e.key];
    if (!by) return;
    e.preventDefault();
    setAt((m) => clamp((m ?? -1) + by, 0, span - 1));
  };
  /** what a month is made of, the one being tried first */
  const partsOf = (m: number): CardPart[] => {
    const paying = all.filter((s) => (s.amounts[m] ?? 0) > 0).sort((a, b) => Number(b === added) - Number(a === added) || b.amounts[m] - a.amounts[m]);
    const shown = paying.length > 6 ? paying.slice(0, 5) : paying;
    const rest = paying.slice(shown.length);
    return [
      ...shown.map((s) => ({ name: s.name, amount: s.amounts[m], color: s.color, strong: s === added })),
      ...(rest.length ? [{ name: t("plans.with.others", { n: rest.length }), amount: sum(rest, (s) => s.amounts[m]), color: REST_COLOR }] : []),
    ];
  };
  /** who's done with it, and how it compares with this month's */
  const noteOf = (m: number) => {
    const ending = all.filter((s) => s.end === m);
    const less = real[0] - real[m];
    if (!ending.length && Math.abs(less) < 1) return null;
    return (
      <>
        {ending.length > 0 && <p className="text-ink-2">{t("plans.with.lastOf", { names: ending.map((s) => s.name).join(", ") })}</p>}
        {ending.some(endsOnLess) && <p>{t("plans.with.lastLess")}</p>}
        {Math.abs(less) >= 1 && <p className={less > 0 ? "text-good" : undefined}>{t(less > 0 ? "plans.with.lessThanNow" : "plans.with.moreThanNow", { amount: f.amount(Math.abs(less)) })}</p>}
      </>
    );
  };
  const spot = at === null ? null : { x: (x(at) + x(at + 1)) / 2, y: y(total[at]) };

  return (
    <div ref={box} className={cn("tabular relative isolate", className)} style={style}>
      {/* the picture; the signs under the road are beside it, since they can be pressed */}
      <div
        role="img"
        tabIndex={0}
        aria-label={ariaLabel}
        onPointerMove={point}
        onPointerDown={point}
        {...leave}
        onKeyDown={keys}
        className="absolute inset-0 touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
      >
        {width > 0 && height > 0 && (
          <svg width={width} height={height} className="absolute inset-0 block" aria-hidden>
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={added ? "#f4f1ea" : GOLD} stopOpacity={added ? 0.09 : 0.17} />
                <stop offset="1" stopColor={added ? "#f4f1ea" : GOLD} stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id={`${id}r`} x1="0" y1="0" x2={width - right} y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor={GOLD} />
                <stop offset="1" stopColor={GOLD} stopOpacity="0.25" />
              </linearGradient>
            </defs>
            <path d={`${line(without, 0, until)}V${base}H0Z`} fill={`url(#${id})`} />
            {/* from where each one ends down to its stop */}
            {all.map((s, i) => (
              <path key={s.id} d={`M${want[i]} ${Math.min(under(total, s.end) + 4, base)}V${base + 3}L${spots[i]} ${road - r / 2}`} fill="none" stroke={s.color} strokeOpacity={s === added ? 0.9 : 0.5} strokeWidth="1.3" strokeDasharray="2 3.5" />
            ))}
            {added ? (
              <>
                <path d={band} fill={added.color} fillOpacity="0.3" />
                <path d={line(without, 0, until)} fill="none" stroke="#85817a" strokeWidth="1.6" strokeLinejoin="round" />
                <path d={over} fill="none" stroke={added.color} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
              </>
            ) : (
              <>
                <path d={line(total)} fill="none" stroke={GOLD} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
                {dropsOf(drawn, total).map((d) => (
                  <path key={`${d.at}|${d.from}`} d={`M${x(d.at).toFixed(1)} ${y(d.from).toFixed(1)}V${y(d.to).toFixed(1)}`} stroke={d.color} strokeWidth="3" strokeLinecap="round" />
                ))}
              </>
            )}
            {written.map((s, i) => (
              // the card says the one it's over
              <text key={s.from} opacity={at !== null && at >= s.from && at < s.to ? 0 : 1} x={x(s.from) + (s.from ? 8 : 1)} y={y(s.amount) - 7} fontSize={phone ? 12 : 13} fontWeight="500" fill={!added && !i ? "var(--color-gold-bright)" : added && s.from < done && s.to > start ? "var(--color-ink)" : "var(--color-ink-2)"}>
                {f.amount(s.amount)}
                {/* on its own, nothing else says what these are */}
                {!added && !i && (
                  <tspan fontWeight="400" fill="var(--color-ink-3)">
                    {" "}
                    {t("plans.with.month")}
                  </tspan>
                )}
              </text>
            ))}
            <line x1="0" x2={width - right} y1={road} y2={road} stroke={`url(#${id}r)`} strokeWidth="4" strokeLinecap="round" />
            {spot && (
              <>
                <line x1={spot.x} x2={spot.x} y1={spot.y} y2={base} stroke="#ffffff50" />
                <circle cx={spot.x} cy={spot.y} r="4.5" fill="var(--color-ink)" stroke={BG} strokeWidth="2.5" />
              </>
            )}
          </svg>
        )}
      </div>
      {at !== null && spot && (
        <PointCard box={box} at={spot}>
          <CardBody title={f.monthLong(addMonths(nowMonth, at))} total={f.amount(real[at])} parts={partsOf(at)} of={most} written={f.amount} note={noteOf(at)} />
        </PointCard>
      )}
      {width > 0 && height > 0 && (
        <>
          {/* today, where the road starts */}
          <span aria-hidden className="pointer-events-none absolute -left-1 h-[18px] w-[18px] rounded-full" style={{ top: road - 9, boxShadow: `0 0 0 3px ${BG}`, background: `radial-gradient(circle, var(--color-gold-bright) 0 4px, color-mix(in srgb, var(--color-gold) 27%, ${BG}) 4.5px)` }} />
          {all.map((s, i) => own ? (
            <div key={s.id} className="absolute -translate-x-1/2" style={{ left: spots[i], top: road - r / 2, width: own.width }}>
              {own.of(s)}
            </div>
          ) : (
            <span key={s.id} aria-hidden className="pointer-events-none absolute grid -translate-x-1/2 justify-items-center whitespace-nowrap leading-[1.35]" style={{ left: spots[i], top: road - r / 2 }}>
              {onStop ? (
                // more to press than what's drawn; a keyboard has it in the list
                <button type="button" tabIndex={-1} onClick={() => onStop(s.id)} className="pointer-events-auto relative rounded-full transition-[scale] duration-200 after:absolute after:-inset-[5px] after:rounded-full hover:scale-110 active:scale-95">
                  <StopCoin stop={s} size={r} full={s === added} />
                </button>
              ) : (
                <StopCoin stop={s} size={r} full={s === added} />
              )}
              {named && <span className={cn("mt-1.5 max-w-[84px] truncate text-[13px] font-medium", s === added ? "text-ink" : "text-ink-2")}>{s.name}</span>}
              {!signs && <span className={cn("text-ink-3", named ? "text-xs" : "mt-1.5 text-[10.5px]", s === added && !named && "text-ink")}>{named ? f.monthYear(addMonths(nowMonth, s.end)) : shortEnd(f, nowMonth, all, i, spots)}</span>}
            </span>
          ))}
        </>
      )}
    </div>
  );
}

/** "Jun ’27", then "Jul", "Nov" while the year is the same; nothing where it would run into the one before */
function shortEnd(f: ReturnType<typeof useI18n>["f"], nowMonth: string, all: Stop[], i: number, spots: number[]) {
  const month = addMonths(nowMonth, all[i].end);
  const before = i ? addMonths(nowMonth, all[i - 1].end) : "";
  if (i && spots[i] - spots[i - 1] < (month.slice(0, 4) === before.slice(0, 4) ? 26 : 40)) return null;
  return before.slice(0, 4) === month.slice(0, 4) ? f.monthShort(month) : `${f.monthShort(month)} ’${month.slice(2, 4)}`;
}

/**
 * Where what they take goes down, in the colour of the one that stops taking it (or takes less): one over the other when
 * several end together. In money, from the top of the drop to its foot.
 */
function dropsOf(all: Stop[], total: number[]) {
  const steps = [...stepsOf(total), { from: total.length, to: total.length, amount: 0 }];
  return steps.slice(1).flatMap((s, i) => {
    let from = steps[i].amount;
    return all.flatMap((stop) => {
      const less = (stop.amounts[s.from - 1] ?? 0) - (stop.amounts[s.from] ?? 0);
      const to = Math.max(s.amount, from - less);
      if (less < 0.5 || to >= from) return [];
      const drop = { at: s.from, from, to, color: stop.color };
      from = to;
      return [drop];
    });
  });
}

/** Its icon, and a ring filled by how much of it is paid; `full`: all in its colour, the one that's new */
export function StopCoin({ stop, size, full = false }: { stop: Stop; size: number; full?: boolean }) {
  const Icon = ICONS[stop.icon] ?? Package;
  const radius = size / 2 - 1.25;
  const around = 2 * Math.PI * radius;
  return (
    <span className="relative grid shrink-0 place-items-center rounded-full" style={{ width: size, height: size, boxShadow: `0 0 0 4px ${BG}`, color: full ? "#fff" : stop.color, background: full ? stop.color : `color-mix(in srgb, ${stop.color} 15%, ${BG})` }}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={full ? "#ffffff55" : "#ffffff1f"} strokeWidth="2.5" />
        {stop.paid > 0 && !full && <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={stop.color} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={`${around * Math.min(1, stop.paid)} ${around}`} />}
      </svg>
      <Icon className="h-[42%] w-[42%]" strokeWidth={2} />
    </span>
  );
}

/** The same steps, small */
export function RoadSpark({ stops, added, span, className }: { stops: Stop[]; added: Stop; span: number; className?: string }) {
  const W = 212;
  const H = 78;
  const without = inAll(stops.map(evened), span);
  const total = inAll([...stops, added].map(evened), span);
  const most = Math.max(...total, 1);
  const place = monthScale(Math.min(added.end, ...stops.map((s) => s.end)) + 1, span);
  const x = (m: number) => 2 + place(m) * (W - 4);
  const y = (v: number) => 5 + (1 - v / most) * (H - 8);
  const area = (values: number[]) => `M${x(0)} ${H - 3}${stepsOf(values).map((s) => `V${y(s.amount).toFixed(1)}H${x(s.to).toFixed(1)}`).join("")}V${H - 3}Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn("block", className)} aria-hidden>
      <path d={area(total)} fill={added.color} fillOpacity="0.85" />
      <path d={area(without)} fill="#3a3a42" stroke="var(--color-ticket)" strokeWidth="1.5" />
    </svg>
  );
}
