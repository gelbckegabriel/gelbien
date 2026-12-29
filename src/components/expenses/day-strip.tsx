"use client";

import { useRef, useState } from "react";
import { CardBody, PointCard } from "@/components/charts/chart-card";
import { GOLD, GOLD_RAMP, rampIndex } from "@/components/charts/kit";
import { useI18n } from "@/lib/i18n";
import { useSize } from "@/lib/use-size";
import { cn, currentMonth, pad, todayISO } from "@/lib/utils";

const EMPTY = "#ffffff0f";
const FUTURE = "#ffffff08";

interface StripProps {
  totals: number[];
  /** what came in, not what was spent */
  came?: boolean;
  color?: string;
  onPick?: (key: string) => void;
}

/** The month as a row of days, brighter the more was spent. Letting go of one takes the list there. */
export function DayStrip({ month, ...props }: StripProps & { month: string }) {
  const { t, f } = useI18n();
  const keys = props.totals.map((_, i) => `${month}-${pad(i + 1)}`);
  const now = keys.indexOf(todayISO());
  const today = middle(now, keys.length);
  return (
    <Strip {...props} label={t(props.came ? "exp.daysIn" : "exp.days")} keys={keys} current={todayISO()} nameOf={f.day}>
      {/* today's label takes the place of the first or last day's when it's beside it */}
      {!(now >= 0 && today < 18) && <span className="absolute left-0">1</span>}
      {now >= 0 && (
        <span className="absolute whitespace-nowrap text-ink-2" style={at(today)}>
          {t("common.today")}, {now + 1}
        </span>
      )}
      {!(now >= 0 && today > 82) && <span className="absolute right-0">{keys.length}</span>}
    </Strip>
  );
}

/**
 * The year as twelve bars, each named under it (by its initial on phones): months are too alike to tell apart by their
 * brightness. One opens its month, so on a phone it takes a tap: sliding along them only reads their totals.
 */
export function YearStrip({ year, ...props }: StripProps & { year: string }) {
  const { t, f } = useI18n();
  const keys = props.totals.map((_, i) => `${year}-${pad(i + 1)}`);
  const now = currentMonth();
  return (
    <Strip {...props} bars label={t(props.came ? "exp.monthsIn" : "exp.months")} keys={keys} current={now} nameOf={f.monthLong}>
      {keys.map((m, i) => (
        <span key={m} className={cn("absolute w-8 -translate-x-1/2 text-center", m === now && "text-ink-2")} style={{ left: `${middle(i, keys.length)}%` }}>
          <span className="sm:hidden">{f.monthShort(m).slice(0, 1)}</span>
          <span className="max-sm:hidden">{f.monthShort(m)}</span>
        </span>
      ))}
    </Strip>
  );
}

const middle = (i: number, count: number) => ((i + 0.5) / count) * 100;
// centred on its day, but never past either end
const at = (p: number) => ({ left: `${p}%`, transform: `translateX(-${p}%)` });

/**
 * What was spent, side by side (in the category's colour when one is picked). Point at one, or slide a finger along,
 * to see its total; letting go picks it. One tab stop: the arrow keys move along it and Enter picks.
 */
function Strip({
  label: title,
  keys,
  totals,
  current,
  nameOf,
  color,
  came,
  bars,
  onPick,
  children,
}: StripProps & {
  label: string;
  /** what each one is, as "YYYY-MM-DD" or "YYYY-MM" */
  keys: string[];
  /** today, or this month */
  current: string;
  nameOf: (key: string) => string;
  /** by their height, not their brightness, and picked only where the finger came down */
  bars?: boolean;
  /** what's written under it */
  children: React.ReactNode;
}) {
  const { t, f } = useI18n();
  const [active, setActive] = useState<number | null>(null);
  const [box, { width }] = useSize<HTMLDivElement>();
  const cameDown = useRef(-1);
  const count = totals.length;
  const max = Math.max(...totals, 0);
  const now = keys.indexOf(current);
  const fill = (v: number) => {
    const level = rampIndex(v, max);
    if (level === 0) return EMPTY;
    return color ? `color-mix(in srgb, ${color} ${16 + level * 14}%, transparent)` : GOLD_RAMP[level];
  };
  const none = t(came ? "exp.days.noneIn" : "exp.days.none");
  const label = (i: number) => `${nameOf(keys[i])} · ${totals[i] === 0 ? none : f.money(totals[i])}`;
  const under = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.min(count - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * count)));
  };
  // where the keyboard starts: today, or the last day something was spent
  const start = () => (now >= 0 ? now : Math.max(0, totals.findLastIndex((v) => v !== 0)));

  return (
    <div ref={box} className="relative select-none">
      {active !== null && width > 0 && (
        <PointCard box={box} at={{ x: (middle(active, count) / 100) * width, y: 0 }}>
          <CardBody title={nameOf(keys[active])} total={totals[active] === 0 ? none : `${came ? "+" : ""}${f.amount(totals[active])}`} />
        </PointCard>
      )}
      <div
        role="slider"
        tabIndex={0}
        aria-label={title}
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={(active ?? start()) + 1}
        aria-valuetext={label(active ?? start())}
        className={cn("flex touch-pan-y gap-[3px] rounded-md outline-none focus-visible:ring-2 focus-visible:ring-gold/60 focus-visible:ring-offset-4 focus-visible:ring-offset-bg lg:gap-1", onPick && "cursor-pointer")}
        onPointerDown={(e) => {
          cameDown.current = under(e);
          setActive(cameDown.current);
        }}
        onPointerMove={(e) => setActive(under(e))}
        onPointerUp={(e) => {
          const mouse = e.pointerType === "mouse";
          if (!bars || mouse || under(e) === cameDown.current) onPick?.(keys[under(e)]);
          if (!mouse) setActive(null);
        }}
        onPointerLeave={() => setActive(null)}
        // the finger turned out to be scrolling the page
        onPointerCancel={() => setActive(null)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setActive(start())}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          const from = active ?? start();
          const to = { ArrowLeft: from - 1, ArrowDown: from - 1, ArrowRight: from + 1, ArrowUp: from + 1, Home: 0, End: count - 1 }[e.key];
          if (to !== undefined) {
            e.preventDefault();
            setActive(Math.min(count - 1, Math.max(0, to)));
          } else if (e.key === "Enter") onPick?.(keys[from]);
        }}
      >
        {totals.map((v, i) => (
          <span
            key={i}
            className={cn(
              // arriving, they grow one after another; under the pointer, the day rises and the ones beside it lean along
              "strip-day flex-1 rounded-[4px] transition-[scale,background-color] duration-200 ease-out motion-reduce:transition-none lg:rounded-md",
              bars ? "relative h-12 overflow-hidden lg:h-14" : "h-8 lg:h-9",
              i === now && "outline-[1.5px] outline-ink",
              active !== null && !bars && (i === active ? "scale-y-[1.3]" : Math.abs(i - active) === 1 && "scale-y-[1.12]"),
            )}
            style={{ backgroundColor: keys[i] > current && v === 0 ? FUTURE : bars ? EMPTY : fill(v), ["--i" as string]: i }}
          >
            {bars && v > 0 && (
              <span
                className="absolute inset-x-0 bottom-0 border-t-2"
                style={{ height: `${(v / max) * 100}%`, borderColor: color ?? GOLD, background: `color-mix(in srgb, ${color ?? GOLD} ${i === active ? 55 : 28}%, transparent)` }}
              />
            )}
          </span>
        ))}
      </div>
      <div aria-hidden className="relative mt-1.5 h-4 text-[11px] leading-4 text-ink-3">
        {children}
      </div>
    </div>
  );
}
