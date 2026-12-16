"use client";

import { useState } from "react";
import { GOLD_RAMP, rampIndex } from "@/components/charts/kit";
import { useI18n } from "@/lib/i18n";
import { cn, todayISO } from "@/lib/utils";

const EMPTY = "#ffffff0f";
const FUTURE = "#ffffff08";

/**
 * The month as a row of days, brighter the more was spent (in the category's colour when one is picked).
 * Point at a day, or slide a finger along, to see its total; letting go takes the list there. One tab stop:
 * the arrow keys move along it and Enter picks.
 */
export function DayStrip({ month, totals, color, onPick }: { month: string; totals: number[]; color?: string; onPick?: (date: string) => void }) {
  const { t, f } = useI18n();
  const [active, setActive] = useState<number | null>(null);
  const days = totals.length;
  const max = Math.max(...totals, 0);
  const today = todayISO();
  const iso = (i: number) => `${month}-${String(i + 1).padStart(2, "0")}`;
  const now = totals.findIndex((_, i) => iso(i) === today);
  const middle = (i: number) => ((i + 0.5) / days) * 100;
  // centred on its day, but never past either end
  const at = (p: number) => ({ left: `${p}%`, transform: `translateX(-${p}%)` });
  const fill = (v: number) => {
    const level = rampIndex(v, max);
    if (level === 0) return EMPTY;
    return color ? `color-mix(in srgb, ${color} ${16 + level * 14}%, transparent)` : GOLD_RAMP[level];
  };
  const label = (i: number) => `${f.day(iso(i))} · ${totals[i] === 0 ? t("exp.days.none") : f.money(totals[i])}`;
  const dayAt = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.min(days - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * days)));
  };
  // where the keyboard starts: today, or the last day something was spent
  const start = () => (now >= 0 ? now : Math.max(0, totals.findLastIndex((v) => v !== 0)));

  return (
    <div className="relative select-none">
      {active !== null && (
        <div
          aria-hidden
          className="pointer-events-none absolute bottom-full z-10 mb-2 whitespace-nowrap rounded-lg border border-line-strong bg-surface-3 px-2.5 py-1 text-xs font-medium tabular-nums text-ink shadow-xl shadow-black/50"
          style={at(middle(active))}
        >
          {label(active)}
        </div>
      )}
      <div
        role="slider"
        tabIndex={0}
        aria-label={t("exp.days")}
        aria-valuemin={1}
        aria-valuemax={days}
        aria-valuenow={(active ?? start()) + 1}
        aria-valuetext={label(active ?? start())}
        className={cn("flex touch-pan-y gap-[3px] rounded-md outline-none focus-visible:ring-2 focus-visible:ring-gold/60 focus-visible:ring-offset-4 focus-visible:ring-offset-bg lg:gap-1", onPick && "cursor-pointer")}
        onPointerDown={(e) => setActive(dayAt(e))}
        onPointerMove={(e) => setActive(dayAt(e))}
        onPointerUp={(e) => {
          onPick?.(iso(dayAt(e)));
          if (e.pointerType !== "mouse") setActive(null);
        }}
        onPointerLeave={() => setActive(null)}
        // the finger turned out to be scrolling the page
        onPointerCancel={() => setActive(null)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setActive(start())}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          const from = active ?? start();
          const to = { ArrowLeft: from - 1, ArrowDown: from - 1, ArrowRight: from + 1, ArrowUp: from + 1, Home: 0, End: days - 1 }[e.key];
          if (to !== undefined) {
            e.preventDefault();
            setActive(Math.min(days - 1, Math.max(0, to)));
          } else if (e.key === "Enter") onPick?.(iso(from));
        }}
      >
        {totals.map((v, i) => (
          <span
            key={i}
            className={cn(
              // arriving, they grow one after another; under the pointer, the day rises and the ones beside it lean along
              "strip-day h-8 flex-1 rounded-[4px] transition-[scale,background-color] duration-200 ease-out motion-reduce:transition-none lg:h-9 lg:rounded-md",
              i === now && "outline-[1.5px] outline-ink",
              active !== null && (i === active ? "scale-y-[1.3]" : Math.abs(i - active) === 1 && "scale-y-[1.12]"),
            )}
            style={{ backgroundColor: iso(i) > today && v === 0 ? FUTURE : fill(v), ["--i" as string]: i }}
          />
        ))}
      </div>
      <div aria-hidden className="relative mt-1.5 h-4 text-[11px] leading-4 text-ink-3">
        {/* today's label takes the place of the first or last day's when it's beside it */}
        {!(now >= 0 && middle(now) < 18) && <span className="absolute left-0">1</span>}
        {now >= 0 && (
          <span className="absolute text-ink-2" style={at(middle(now))}>
            {t("common.today")}, {now + 1}
          </span>
        )}
        {!(now >= 0 && middle(now) > 82) && <span className="absolute right-0">{days}</span>}
      </div>
    </div>
  );
}
