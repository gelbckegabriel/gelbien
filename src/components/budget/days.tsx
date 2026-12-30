"use client";

import { Check } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import type { DayItem } from "@/lib/month-days";
import type { Category, Dataset } from "@/lib/types";
import { cn, dayOf, daysBetween, daysInMonth, monthOf, sum, todayISO } from "@/lib/utils";
import { usePayBills, useUnpayBill } from "../dashboard/bills";
import { CategoryIcon, ICONS } from "../icons";
import { Button } from "../ui/button";
import { tightStripes } from "./ink";

export interface DaysProps {
  ds: Dataset;
  month: string;
  items: DayItem[];
  looks: ReadonlyMap<string, Category>;
  /** the bill (or plan) being pointed at, in the list or here: both light up */
  lit: string | null;
  onLight: (id: string | null) => void;
}

// what's under it (the line it sits on) doesn't show through
const onSurface = (pattern: string) => `${pattern}, var(--color-surface)`;
const tileLook = (c: string, coming: boolean): React.CSSProperties => ({
  color: c,
  border: `1px solid color-mix(in srgb, ${c} 38%, transparent)`,
  background: coming ? onSurface(tightStripes(c)) : `color-mix(in srgb, ${c} 13%, var(--color-surface))`,
});
const color = (item: DayItem, looks: DaysProps["looks"]) => looks.get(item.category)?.color ?? "#6f7fe0";

/**
 * The month as a line of days, each thing that repeats on its own: faint once it's paid, striped until then,
 * ringed in gold when its day passed with nothing logged. Pressing one says what it is and logs it. In a narrow
 * card it's a small calendar instead, its days big enough for a finger.
 */
export function Days(props: DaysProps) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={t("budget.rec.days")} className="@container">
      <Line {...props} />
      <MonthDays {...props} />
    </div>
  );
}

function byDay(items: DayItem[]) {
  const days = new Map<number, DayItem[]>();
  for (const item of items) {
    const d = dayOf(item.date);
    days.set(d, [...(days.get(d) ?? []), item]);
  }
  return days;
}

/** What day of `month` it is today: 0 before it, past its end after it */
function todayIn(month: string, count: number) {
  const today = todayISO();
  return monthOf(today) === month ? dayOf(today) : today > month ? count + 1 : 0;
}

function Line(props: DaysProps) {
  const { t, f } = useI18n();
  const { month, items } = props;
  const count = daysInMonth(month);
  const days = byDay(items);
  const now = todayIn(month, count);
  // a long word ("aujourd'hui") only where the days beside it are free
  const word = t("budget.vs.today");
  const today = word.length <= 5 || !(days.has(now - 1) || days.has(now + 1)) ? word : String(now);
  // what's still to pay under its day — not under two days in a row, they'd run into each other
  const owed = new Map<number, { amount: number; late: boolean; about: boolean }>();
  for (const [day, list] of days) {
    const due = list.filter((x) => x.state === "late" || x.state === "today" || x.state === "soon");
    if (due.length) owed.set(day, { amount: sum(due, (x) => x.amount), late: due.some((x) => x.state === "late"), about: due.some((x) => x.charge?.sub.varies) });
  }
  for (const day of [...owed.keys()].sort((a, b) => Number(owed.get(b)!.late) - Number(owed.get(a)!.late) || a - b)) {
    if (!owed.has(day)) continue;
    owed.delete(day - 1);
    owed.delete(day + 1);
  }
  return (
    <div className="relative hidden h-[4.75rem] @[38rem]:grid" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
      <span aria-hidden className="absolute inset-x-0 top-[14.5px] h-px bg-white/[0.12]" />
      <span aria-hidden className="absolute left-0 top-[13.5px] h-[3px] rounded-full bg-white/15" style={{ width: `${(Math.min(count, Math.max(0, now - 0.5)) / count) * 100}%` }} />
      {Array.from({ length: count }, (_, i) => {
        const day = i + 1;
        const list = days.get(day);
        const due = owed.get(day);
        return (
          <div key={day} className="relative grid justify-items-center">
            {day === now && <span aria-hidden className={cn("absolute top-0 h-[30px] w-[3px] rounded-full bg-ink", list && "-left-1")} />}
            {list && (
              <Day
                {...props}
                day={day}
                list={list}
                className="-mx-1 h-[min(1.875rem,calc(100cqw/31+3px))] w-[min(1.875rem,calc(100cqw/31+3px))] self-start mt-[calc((1.875rem-min(1.875rem,100cqw/31+3px))/2)]"
              />
            )}
            {(list || day === now || day === 1 || day === count) && (
              <span className={cn("absolute top-9 whitespace-nowrap text-xs leading-4", day === now ? "font-medium text-ink" : "text-ink-3")}>{day === now ? today : day}</span>
            )}
            {due && <span className={cn("tabular absolute top-[3.25rem] whitespace-nowrap text-xs font-medium leading-4", due.late ? "text-gold-bright" : "text-ink-2")}>{due.about && "~"}{f.amount(due.amount)}</span>}
          </div>
        );
      })}
    </div>
  );
}

function MonthDays(props: DaysProps) {
  const { f } = useI18n();
  const { month, items } = props;
  const count = daysInMonth(month);
  const days = byDay(items);
  const now = todayIn(month, count);
  const first = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).getDay();
  return (
    <div className="-mx-1.5 grid grid-cols-7 justify-items-center gap-y-0.5 @[38rem]:hidden">
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} aria-hidden className="pb-1 text-[11px] text-ink-3">
          {f.weekday(i).slice(0, 3).replace(".", "")}
        </span>
      ))}
      {Array.from({ length: count }, (_, i) => {
        const day = i + 1;
        const list = days.get(day);
        return (
          <div
            key={day}
            style={i === 0 ? { gridColumnStart: first + 1 } : undefined}
            className={cn("grid h-[46px] w-11 justify-items-center rounded-[13px]", list ? "content-start pt-0.5" : "content-center", day === now && "ring-[1.5px] ring-inset ring-ink/60")}
          >
            {list && <Day {...props} day={day} list={list} className="h-7 w-7 after:absolute after:-inset-x-2 after:-bottom-4 after:-top-0.5 after:content-['']" />}
            <span
              className={cn(
                "tabular",
                list ? "mt-[3px] text-[10.5px] leading-none" : "text-[13px]",
                day === now ? "font-semibold text-ink" : list ? "text-ink-2" : day < now ? "text-ink-3/60" : "text-ink-3",
              )}
            >
              {day}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * A day with something on it: press it to see what, and to log it. On the dashboard it's a `tile`: the category's icon as
 * everywhere else there, striped while it's to come, with `children` (its date) in a corner.
 */
export function Day({
  ds,
  looks,
  lit = null,
  onLight,
  day,
  list,
  tile,
  className,
  style,
  children,
}: Pick<DaysProps, "ds" | "looks"> & Partial<Pick<DaysProps, "lit" | "onLight">> & { day: number; list: DayItem[]; tile?: boolean; className?: string; style?: React.CSSProperties; children?: React.ReactNode }) {
  const { t, f } = useI18n();
  const [open, setOpen] = useState(false);
  // what needs something from you stands for the day
  const rank = ["late", "today", "soon", "paid", "auto", "unlogged", "skipped", "trial"];
  const top = [...list].sort((a, b) => rank.indexOf(a.state) - rank.indexOf(b.state))[0];
  const c = color(top, looks);
  const Icon = ICONS[looks.get(top.category)?.icon ?? "Repeat"] ?? ICONS.Repeat;
  const waiting = top.state === "late" || top.state === "today" || top.state === "soon";
  const hollow = top.state === "trial" || top.state === "skipped" || top.state === "unlogged";
  const on = open || list.some((x) => x.id === lit);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={t("budget.rec.day", { date: f.dateShort(top.date), names: list.map((x) => x.name).join(", ") })}
        onPointerEnter={(e) => e.pointerType === "mouse" && onLight?.(top.id)}
        onPointerLeave={(e) => e.pointerType === "mouse" && onLight?.(null)}
        data-day={day}
        className={cn(
          "relative z-10 grid cursor-pointer place-items-center rounded-full outline-none transition-[scale,box-shadow] duration-200 ease-out hover:scale-[1.15] active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60",
          on && "scale-[1.15]",
          className,
        )}
        style={tile ? { ...style, ...tileLook(c, waiting || top.state === "auto") } : {
          color: waiting ? "#fff" : c,
          background: hollow
            ? "var(--color-surface)"
            : waiting
              ? `repeating-linear-gradient(135deg, ${c} 0 4px, color-mix(in srgb, ${c} 62%, var(--color-surface)) 4px 8px)`
              : `color-mix(in srgb, ${c} 25%, var(--color-surface))`,
          boxShadow: top.state === "late" ? "0 0 0 2px var(--color-surface), 0 0 0 3.5px var(--color-gold)" : hollow ? `inset 0 0 0 1.5px color-mix(in srgb, ${c} 65%, transparent)` : undefined,
        }}
      >
        <Icon className="h-1/2 w-1/2" strokeWidth={2} />
        {children}
        {/* paid ahead: nothing else says so, on a tile */}
        {tile && top.state === "paid" && (
          <span className="absolute -right-1 -top-1 grid h-3.5 w-3.5 place-items-center rounded-full bg-good text-bg ring-2 ring-surface">
            <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
          </span>
        )}
        {!(tile && top.state === "paid") && list.length > 1 && (
          <span className="absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 text-[10px] font-semibold leading-none text-bg">{list.length}</span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          sideOffset={10}
          collisionPadding={12}
          className="z-50 w-[min(17rem,calc(100vw-1.5rem))] origin-[var(--radix-popover-content-transform-origin)] divide-y divide-line rounded-2xl border border-line-strong bg-[#16161b] px-3.5 shadow-2xl shadow-black/60 data-[side=bottom]:animate-pop-in data-[side=top]:animate-pop-in-up motion-reduce:animate-none"
        >
          <Popover.Arrow width={14} height={7} className="fill-[#16161b]" />
          {list.map((item) => (
            <DayCard key={item.key} ds={ds} item={item} looks={looks} onDone={() => setOpen(false)} />
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function DayCard({ ds, item, looks, onDone }: { ds: Dataset; item: DayItem; looks: DaysProps["looks"]; onDone: () => void }) {
  const { t, f } = useI18n();
  const pay = usePayBills(ds);
  const unpay = useUnpayBill(ds);
  const { state, charge } = item;
  const days = daysBetween(todayISO(), item.date);
  const cycle = ds.subscriptions.find((s) => s.id === item.id)?.cycle ?? "monthly";
  const note =
    state === "trial"
      ? t("budget.rec.trialEnds", { amount: f.amount(item.amount), cycle: t(`cycle.${cycle}`).toLowerCase() })
      : state === "auto"
        ? t("budget.rec.auto")
        : state === "paid"
          ? t("budget.rec.paidOn", { date: f.dateShort(charge!.paid!.date) })
          : state === "skipped" || state === "unlogged"
            ? t("budget.rec.skipped")
            : state === "late"
              ? t("budget.rec.notLogged")
              : state === "today"
                ? t("budget.rec.today")
                : days === 1
                  ? t("budget.rec.tomorrow")
                  : t("budget.rec.inDays", { count: days });
  const kind = item.kind === "loan" || item.kind === "installment" ? t(`budget.rec.kind.${item.kind}`) : t(`budget.subs.kind.${item.kind}`);
  const late = state === "late";
  return (
    <div className="py-3.5">
      <div className="flex items-center gap-2.5">
        <CategoryIcon icon={looks.get(item.category)?.icon ?? "Repeat"} color={color(item, looks)} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 [overflow-wrap:anywhere] text-sm font-medium leading-snug text-ink">{item.name}</p>
          <p className="line-clamp-2 [overflow-wrap:anywhere] text-xs text-ink-3">
            {kind} · {f.dateShort(item.date)}
          </p>
        </div>
        <p className="tabular shrink-0 text-base font-semibold tracking-tight text-ink">{!charge?.paid && charge?.sub.varies && "~"}{f.amount(item.amount)}</p>
      </div>
      <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink-2">
        {note}
        {charge && !charge.paid && item.principal ? ` ${t("budget.rec.principal", { amount: f.amount(item.principal) })}` : ""}
      </p>
      {charge && (
        <Button
          size="sm"
          // its day hasn't come yet: possible, but not what the card is for
          variant={late ? "primary" : "secondary"}
          onClick={() => {
            if (charge.paid) unpay(charge);
            else pay([charge], todayISO());
            onDone();
          }}
          className="mt-3 h-9 w-full"
        >
          {charge.paid ? (
            t("common.undo")
          ) : (
            <>
              <Check className="h-4 w-4" /> {!late ? t("budget.rec.logEarly") : charge.sub.varies ? t("budget.rec.log") : t("budget.rec.logAmount", { amount: f.amount(item.amount) })}
            </>
          )}
        </Button>
      )}
    </div>
  );
}
