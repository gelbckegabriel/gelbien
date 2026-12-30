"use client";

import { useMemo } from "react";
import { chargesBetween } from "@/lib/bills";
import { IN_SIGHT, labelRoom, type DaySpot } from "@/lib/day-line";
import { OTHER_COLOR } from "@/lib/defaults";
import { useI18n } from "@/lib/i18n";
import type { DayItem } from "@/lib/month-days";
import type { Category, Dataset } from "@/lib/types";
import { useOver } from "@/lib/use-pointed";
import { useSize } from "@/lib/use-size";
import { addMonths, addTo, clamp, cn, monthOf, pad, round2, sum, todayISO } from "@/lib/utils";
import { Day } from "../budget/days";
import { tightStripes } from "../budget/ink";
import { CardBody, PointCard, topParts } from "../charts/chart-card";
import { ChartCard, DataTable, GOLD_RAMP, INK, rampColor, rampInk } from "../charts/kit";
import { ManageBills, PriceRises } from "./bills";

const FREE = "linear-gradient(180deg, #f3d894, #d9b45f 60%, #b8933f)";
const FIXED = "#6d5c36";
/** how tall the heaviest day is */
const TALL = 104;
/** a bill's icon */
const ICON = 34;

interface Props {
  ds: Dataset;
  month: string;
  spots: DaySpot[];
  className?: string;
}

const total = (s: DaySpot) => round2(s.free + s.fixed);
/** what's still to pay of what's on a day */
const waits = (item: DayItem) => item.state !== "paid";

/** What was spent on a day, by category */
function DayCard({ ds, spot }: { ds: Dataset; spot: DaySpot }) {
  const { t, f } = useI18n();
  const by = new Map<string, number>();
  for (const x of ds.transactions) if (x.date === spot.date) addTo(by, x.category, x.amount);
  const parts = topParts([...by].map(([name, amount]) => ({ name, amount, color: ds.categories.find((c) => c.name === name)?.color ?? OTHER_COLOR })), t("common.rest"));
  return <CardBody title={f.day(spot.date)} total={by.size ? f.amount(total(spot)) : t("exp.days.none")} parts={parts} of={sum(parts, (p) => p.amount)} written={f.amount} />;
}

function useLooks(ds: Dataset): ReadonlyMap<string, Category> {
  return useMemo(() => new Map(ds.categories.map((c) => [c.name, c])), [ds.categories]);
}

function DaysTable({ spots }: { spots: DaySpot[] }) {
  const { t, f } = useI18n();
  const due = (s: DaySpot) => s.ahead.filter(waits);
  return (
    <DataTable
      head={[t("exp.col.date"), t("dash.day.free"), t("dash.day.bills"), t("dash.day.toCome")]}
      rows={spots
        .filter((s) => s.free || s.fixed || due(s).length)
        .map((s) => [
          f.day(s.date),
          s.free ? f.money(s.free) : "—",
          s.fixed ? f.money(s.fixed) : "—",
          due(s).length
            ? due(s)
                .map((x) => `${x.name} ${x.charge?.sub.varies ? "~" : ""}${f.money(x.amount)}`)
                .join(", ")
            : "—",
        ])}
    />
  );
}

/**
 * Computers: the month on one line. What went out on each day stands on it, day to day over the bills, and past today the
 * bills to come are where they fall, striped, with what they are when there's room. Pressing one logs it. Near the end of
 * the month it goes on into the next.
 */
export function DayLine({ ds, month, spots, className }: Props) {
  const { t } = useI18n();
  const today = todayISO();
  const live = monthOf(today) === month;
  return (
    <ChartCard
      viewKey="dash.days"
      className={className}
      title={t("dash.day.title")}
      subtitle={live ? t("dash.day.subtitle") : undefined}
      action={<ManageBills ds={ds} className="px-1 text-xs text-gold hover:text-gold-bright" />}
      table={<DaysTable spots={spots} />}
    >
      <Line ds={ds} spots={spots} today={today} />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line pt-3.5 text-xs text-ink-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <Key background={FREE} label={t("dash.day.free")} />
          <Key background={FIXED} label={t("dash.day.bills")} />
          {spots.some((s) => s.ahead.some(waits)) && <Key background={tightStripes("#ffffff")} label={t("dash.day.toCome")} />}
        </div>
        {live && !spots.some((s) => s.next) && <NextMonth ds={ds} month={addMonths(month, 1)} />}
      </div>
      {live && <PriceRises ds={ds} />}
    </ChartCard>
  );
}

const Key = ({ background, label }: { background: string; label: string }) => (
  <span className="inline-flex items-center gap-1.5">
    <span aria-hidden className="h-2.5 w-3.5 rounded-[3px]" style={{ background }} />
    {label}
  </span>
);

/** What the next month opens with, while its days aren't in sight */
function NextMonth({ ds, month }: { ds: Dataset; month: string }) {
  const { t, f } = useI18n();
  const charges = chargesBetween(ds, `${month}-01`, `${month}-${pad(IN_SIGHT)}`).filter((c) => !c.paid);
  const first = charges.filter((c) => c.date === charges[0].date).sort((a, b) => b.sub.amount - a.sub.amount)[0];
  if (!first) return null;
  return <p className="tabular">{t("dash.day.next", { month: f.monthName(month), name: first.plan?.name ?? first.sub.name, amount: `${first.sub.varies ? "~" : ""}${f.amount(first.sub.amount)}` })}</p>;
}

function Line({ ds, spots, today }: { ds: Dataset; spots: DaySpot[]; today: string }) {
  const { t, f } = useI18n();
  const looks = useLooks(ds);
  const { box, on, over } = useOver<string>();
  const [measured, { width }] = useSize<HTMLDivElement>();
  const col = width / spots.length;
  const bar = clamp(col * 0.6, 6, 22);
  const icon = clamp(col + 2, 20, ICON);
  const most = Math.max(...spots.map((s) => Math.max(0, total(s))), 1);
  const now = spots.findIndex((s) => s.date === today);
  // the line is drawn up to today, and dotted after it
  const reached = now >= 0 ? now + 0.5 : spots[0].date > today ? 0 : spots.length;
  // a purchase's height goes by its square root: rent would flatten everything else
  const tallOf = (s: DaySpot) => (total(s) > 0 ? Math.max(6, Math.sqrt(total(s) / most) * TALL) : 0);
  const coming = spots.flatMap((s, i) => (s.ahead.length ? [{ s, i }] : []));
  const labels = coming.map(({ s, i }) => {
    const due = s.ahead.filter(waits);
    const name = due.length ? `${due.reduce((a, b) => (b.amount > a.amount ? b : a)).name}${due.length > 1 ? ` +${due.length - 1}` : ""}` : "";
    const amount = `${due.some((x) => x.charge?.sub.varies) ? "~" : ""}${f.amount(round2(sum(due, (x) => x.amount)))}`;
    // about what it takes in the app's font; today's place is its bar's
    return { i, name, amount, show: due.length > 0 && s.date > today, all: Math.max(name.length * 6.6, amount.length * 7.3), short: amount.length * 7.3 };
  });
  const shown = labels.filter((l) => l.show);
  const room = labelRoom(
    shown.map((l) => ({ at: (l.i + 0.5) * col, all: l.all, amount: l.short })),
    Math.max(0, reached + 0.5) * col,
    width,
  );
  return (
    <div ref={measured}>
      <div ref={box} className="relative" style={{ height: TALL + ICON / 2 + 40 }}>
        {width > 0 && (
          <>
            {spots.map((s, i) => {
              const all = tallOf(s);
              // with a refund on one side, the other is the whole of it
              const fixed = s.free > 0 && s.fixed > 0 ? Math.max(3, (s.fixed / total(s)) * all) : s.fixed > 0 ? all : 0;
              const free = Math.max(0, all - fixed - (fixed && s.free > 0 ? 2 : 0));
              const isToday = s.date === today;
              // one that's due today waits on the line, and the day's bar stands over it
              const foot = ICON / 2 + 1 + (isToday && s.ahead.length ? icon / 2 + 4 : 0);
              if (s.date > today) return null;
              return (
                <button
                  key={s.date}
                  type="button"
                  aria-label={`${f.day(s.date)}: ${f.money(total(s))}`}
                  {...over(s.date)}
                  className="group absolute bottom-0 top-0 cursor-default outline-none"
                  style={{ left: i * col, width: col }}
                >
                  {isToday && <span aria-hidden className="absolute -inset-x-px top-0 rounded-t-lg bg-gradient-to-b from-transparent to-gold/20" style={{ bottom: ICON / 2 }} />}
                  <span
                    data-top
                    aria-hidden
                    className="absolute left-1/2 flex -translate-x-1/2 flex-col gap-[2px] rounded-t-[5px] transition-[filter] group-hover:brightness-125 group-focus-visible:ring-2 group-focus-visible:ring-gold/60"
                    style={{ width: all ? bar : 4, height: all || 4, bottom: foot + (all ? 0 : 3) }}
                  >
                    {all === 0 && <span className="h-1 w-1 rounded-full bg-white/15" />}
                    {free > 0 && <span className="w-full shrink-0 rounded-t-[5px]" style={{ height: free, background: FREE }} />}
                    {fixed > 0 && <span className={cn("w-full shrink-0", !(free > 0) && "rounded-t-[5px]")} style={{ height: fixed, background: FIXED }} />}
                  </span>
                </button>
              );
            })}
            <span aria-hidden className="absolute left-0 h-0.5 rounded-full bg-[#8a6d32]" style={{ bottom: ICON / 2 - 1, width: reached * col }} />
            <span aria-hidden className="absolute right-0 border-t-2 border-dotted border-white/20" style={{ bottom: ICON / 2 - 1, left: reached * col }} />
            {coming.map(({ s, i }) => (
              <Day
                key={s.date}
                ds={ds}
                looks={looks}
                tile
                day={s.day}
                list={s.ahead}
                className="absolute ring-4 ring-surface focus-visible:ring-gold/60"
                // not over the days beside it, on a narrower screen
                style={{ width: icon, height: icon, borderRadius: icon * 0.3, left: (i + 0.5) * col - icon / 2, bottom: ICON / 2 - icon / 2 }}
              />
            ))}
            {shown.map((l, n) =>
              room[n].as === "none" ? null : (
                <span key={l.i} aria-hidden className="tabular pointer-events-none absolute -translate-x-1/2 whitespace-nowrap text-center text-xs leading-snug" style={{ left: room[n].at, bottom: ICON + 7 }}>
                  {room[n].as === "all" && <span className="block text-ink-2">{l.name}</span>}
                  <span className="block font-semibold text-ink">{l.amount}</span>
                </span>
              ),
            )}
            {on && (
              <PointCard box={box} at={on}>
                <DayCard ds={ds} spot={spots.find((s) => s.date === on.key)!} />
              </PointCard>
            )}
          </>
        )}
      </div>
      <div aria-hidden className="tabular mt-1.5 flex text-center text-[11px] text-ink-3">
        {spots.map((s) => (
          <span key={s.date} className={cn("flex-1 basis-0", s.date === today && "font-semibold text-gold-bright", s.next && "opacity-60")}>
            {s.next && s.day === 1 ? f.monthShort(monthOf(s.date)) : s.day}
          </span>
        ))}
      </div>
      {now >= 0 && <span className="sr-only">{t("dash.fc.today")}</span>}
    </div>
  );
}

/** Phones: the same month as a calendar, brighter where more went out, the bills to come on their days */
export function DayCalendar({ ds, month, spots, className }: Props) {
  const { t, f } = useI18n();
  const looks = useLooks(ds);
  const { box, on, over } = useOver<string>();
  const days = spots.filter((s) => !s.next);
  const max = Math.max(...days.map(total), 0);
  const today = todayISO();
  const [y, m] = month.split("-").map(Number);
  const firstDow = new Date(y, m - 1, 1).getDay(); // 0 = Sunday
  return (
    <ChartCard viewKey="dash.days" className={className} title={t("dash.day.title")} subtitle={t("dash.cal.subtitle")} table={<DaysTable spots={spots} />}>
      <div ref={box} className="relative grid grid-cols-7 gap-1.5">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="pb-1 text-center text-[10px] font-medium uppercase text-ink-3">
            {f.weekday(i).slice(0, 3)}
          </span>
        ))}
        {days.map((s, i) => {
          const start = i === 0 ? { gridColumnStart: firstDow + 1 } : undefined;
          if (s.ahead.length && s.date > today)
            return (
              <Day key={s.date} ds={ds} looks={looks} tile day={s.day} list={s.ahead} className="aspect-square h-auto w-full rounded-lg pt-1.5" style={start}>
                <span className="tabular absolute left-1 top-0.5 text-[10px] font-medium text-ink-2">{s.day}</span>
              </Day>
            );
          const spent = total(s);
          return (
            <button
              type="button"
              key={s.date}
              {...over(s.date)}
              className={cn(
                "tabular relative aspect-square rounded-lg text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-gold",
                s.date === today && "ring-1 ring-gold",
                s.date > today && "opacity-40",
              )}
              style={{ ...start, background: rampColor(spent, max), color: spent > 0 ? rampInk(spent, max) : INK.muted }}
              aria-label={`${f.day(s.date)}: ${f.money(spent)}`}
            >
              {s.day}
            </button>
          );
        })}
        {on && (
          <PointCard box={box} at={on}>
            <DayCard ds={ds} spot={days.find((s) => s.date === on.key)!} />
          </PointCard>
        )}
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-1.5 pt-4 text-xs text-ink-3">
        <span className="flex items-center gap-1">
          {t("dash.cal.less")}
          {GOLD_RAMP.map((c) => (
            <span key={c} className="h-2.5 w-2.5 rounded-[3px]" style={{ background: c }} />
          ))}
          {t("dash.cal.more")}
        </span>
        {days.some((s) => s.date > today && s.ahead.length) && <Key background={tightStripes("#ffffff")} label={t("dash.day.bill")} />}
      </div>
    </ChartCard>
  );
}
