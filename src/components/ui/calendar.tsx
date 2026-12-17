"use client";

import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { addDays, addMonths, cn, monthOf, todayISO } from "@/lib/utils";
import { MonthGrid } from "./month-grid";

/**
 * A month to pick a day from, the same in every browser (theirs all differ, and Safari's is barely one).
 * Its title opens the months; arrow keys move by day and week, Page Up and Down by month. Dates are ISO.
 */
export function Calendar({ value, min, max, onPick }: { value: string; /** the first day that can be picked */ min?: string; /** the last one */ max?: string; onPick: (date: string) => void }) {
  const { t, f } = useI18n();
  const today = todayISO();
  const clamp = (d: string) => (max && d > max ? max : min && d < min ? min : d);
  // the day the keyboard is on; the month shown is always its month
  const [at, setAt] = useState(() => clamp(value || today));
  const [months, setMonths] = useState(false);
  const [year, setYear] = useState(() => Number(at.slice(0, 4)));
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const month = monthOf(at);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${at}"]`)?.focus();
  }, [at]);

  const turn = (by: number) => {
    const next = addMonths(month, by);
    setAt(clamp(`${next}-${next === monthOf(today) ? today.slice(8) : "01"}`));
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const by = { PageUp: -1, PageDown: 1 }[e.key];
    if (days === undefined && by === undefined) return;
    e.preventDefault();
    moved.current = true;
    if (days !== undefined) setAt(clamp(addDays(at, days)));
    else turn(by!);
  };

  const first = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1);
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const nav = "grid h-10 w-10 place-items-center rounded-xl text-ink-2 transition-colors hover:bg-white/5 hover:text-ink disabled:pointer-events-none disabled:opacity-25";
  const quick = "h-9 flex-1 rounded-xl border border-line-strong text-[13px] text-ink-2 transition-colors hover:bg-white/5 hover:text-ink";

  if (months)
    return (
      <MonthGrid
        year={year}
        onYear={setYear}
        value={month}
        min={min && monthOf(min)}
        max={max && monthOf(max)}
        onPick={(m) => {
          setAt(clamp(`${m}-01`));
          setMonths(false);
        }}
      />
    );

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <button type="button" onClick={() => turn(-1)} disabled={!!min && month <= monthOf(min)} aria-label={t("month.prev")} className={nav}>
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setYear(Number(month.slice(0, 4)));
            setMonths(true);
          }}
          className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-ink transition-colors hover:bg-white/5"
        >
          {f.monthLong(month)}
          <ChevronDown className="h-3.5 w-3.5 text-ink-3" />
        </button>
        <button type="button" onClick={() => turn(1)} disabled={!!max && month >= monthOf(max)} aria-label={t("month.next")} className={nav}>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div aria-hidden className="grid grid-cols-7 text-center text-[11px] text-ink-3">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="grid h-7 place-items-center">
            {f.weekday(i).slice(0, 3).replace(".", "")}
          </span>
        ))}
      </div>
      {/* always six weeks tall, so it doesn't jump from month to month */}
      <div ref={grid} role="group" aria-label={f.monthLong(month)} onKeyDown={onKeyDown} className="grid h-60 auto-rows-[2.5rem] grid-cols-7">
        {Array.from({ length: count }, (_, i) => {
          const day = `${month}-${String(i + 1).padStart(2, "0")}`;
          const on = day === value;
          return (
            <button
              key={day}
              type="button"
              data-day={day}
              tabIndex={day === at ? 0 : -1}
              aria-label={f.dayLong(day)}
              aria-pressed={on}
              aria-current={day === today ? "date" : undefined}
              disabled={(!!max && day > max) || (!!min && day < min)}
              onClick={() => onPick(day)}
              style={i === 0 ? { gridColumnStart: first.getDay() + 1 } : undefined}
              className={cn(
                "mx-auto grid h-9 w-9 place-items-center rounded-full text-sm tabular-nums outline-none transition-[color,background-color,scale] active:scale-90 focus-visible:ring-2 focus-visible:ring-gold/60 disabled:pointer-events-none disabled:opacity-25",
                on ? "bg-gold font-semibold text-[#1b1406]" : "text-ink hover:bg-white/[0.08]",
                day === today && !on && "font-semibold text-gold-bright ring-1 ring-inset ring-gold/45",
              )}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      {/* the days picked most: for something that happened. A date to come has none. */}
      {max === today && (
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={() => onPick(addDays(today, -1))} className={quick}>
            {t("common.yesterday")}
          </button>
          <button type="button" onClick={() => onPick(today)} className={quick}>
            {t("common.today")}
          </button>
        </div>
      )}
    </div>
  );
}
