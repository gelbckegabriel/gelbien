"use client";

import { X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { PayMore } from "@/lib/plan-sim";
import { financed, yearlySplit, type PlanPayment } from "@/lib/plans";
import type { Course } from "@/lib/plot";
import type { Plan, PrepayMode } from "@/lib/types";
import { compare, monthOf, round2, todayISO } from "@/lib/utils";
import { GOLD } from "../charts/kit";
import { CourseChart, INTEREST_COLOR, PRINCIPAL_COLOR, SplitChart, WAS_COLOR, type CourseMark } from "../charts/plan-charts";
import { PillPanel, PillSelect } from "../entry/pills";
import { Calendar } from "../ui/calendar";
import { Slider, sliderMax } from "../ui/slider";
import { NewRate } from "./new-rate";

/** What's owed over time: as the loan is, and with what's being tried (`next`, when something is) */
export function OwedChart({ plan, start, course, next, marks, wasLabel, lastPayment }: {
  plan: Plan;
  /** the month the lines start in, YYYY-MM */
  start: string;
  course: Course;
  next: Course | null;
  marks: CourseMark[];
  wasLabel: string;
  lastPayment: PlanPayment | null;
}) {
  const { t, f } = useI18n();
  const now = next ?? course;
  const owedIn = (c: Course, month: number) => f.amount(c.values[Math.min(month, c.values.length - 1)] ?? 0);
  return (
    <CourseChart
      now={now}
      was={next ? course : undefined}
      start={start}
      marks={marks}
      ariaLabel={t("plans.chart.aria", { amount: f.amount(financed(plan)), month: lastPayment ? f.monthLong(monthOf(lastPayment.date)) : "" })}
      rows={(i) => [
        { label: next ? t("plans.chart.payingMore") : t("plans.chart.owedRow"), value: owedIn(now, i), color: GOLD },
        ...(next ? [{ label: wasLabel, value: owedIn(course, i), color: WAS_COLOR }] : []),
      ]}
    />
  );
}

/** Where each year's payments go. `was`: the years as the loan is, to keep the axis while something is tried */
export function InterestChart({ years, was }: { years: ReturnType<typeof yearlySplit>; was: ReturnType<typeof yearlySplit> }) {
  const { t, f } = useI18n();
  return (
    <SplitChart
      data={years}
      years={was}
      ariaLabel={t("plans.chart.split")}
      card={(year) => {
        const y = years.find((x) => x.year === year);
        if (!y) return { title: year, total: f.amount(0), note: t("plans.chart.nothing") };
        const paid = round2(y.principal + y.interest);
        return {
          title: year,
          total: f.amount(paid),
          parts: [
            { name: t("plans.split.principal"), amount: y.principal, color: PRINCIPAL_COLOR },
            { name: `${t("plans.split.interest")}, ${f.pct(y.interest / Math.max(0.01, paid))}`, amount: y.interest, color: INTEREST_COLOR },
          ],
          of: paid,
          written: f.amount,
          note: `${t("plans.split.owedEnd")}: ${f.amount(y.balance)}`,
        };
      }}
    />
  );
}

/** Where money paid already came from: the month's money (then it's an expense too), or savings (then it's only the loan's) */
export type PaidFrom = "budget" | "savings";

/** A one-time payment: how much, when, and what it does to the loan */
export function OneTimeSlider({ plan, saved, phone, more, max, last, paidAlready, onAmount, onDate, source, onSource, onMode }: {
  plan: Plan;
  /** the loan is running: the payment can be one made today */
  saved: boolean;
  phone: boolean;
  more: PayMore;
  /** what's owed by then */
  max: number;
  /** the last payment's date */
  last?: string;
  paidAlready: boolean;
  onAmount: (amount: number) => void;
  onDate: (date: string) => void;
  source: PaidFrom;
  onSource: (source: PaidFrom) => void;
  onMode: (mode: PrepayMode) => void;
}) {
  const { t, f } = useI18n();
  const today = todayISO();
  const shown = more.date === today ? t("plans.one.today") : paidAlready ? t("plans.one.paid", { date: f.date(more.date) }) : t("plans.one.in", { month: f.monthYear(monthOf(more.date)) });
  return (
    <div>
      <Slider label={t("plans.sim.oneTime")} value={more.oneTime} min={0} max={sliderMax(Math.max(1, max) / 4, 1000)} step={500} onChange={onAmount} prefix={f.currencySymbol} inputMax={max} />
      {more.oneTime > 0 ? (
        <div className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] leading-5">
          <PillPanel size="text" phone={phone} label={t("plans.sim.oneTimeMonth")} shown={shown} panelClass="w-[19rem]" className="text-[12.5px]">
            {(close) => {
              const pick = (date: string) => {
                onDate(date);
                close();
              };
              return (
                <div>
                  <Calendar value={more.date} min={plan.firstDate} max={last} onPick={pick} />
                  {saved && (
                    <button type="button" onClick={() => pick(today)} className="mt-2 h-9 w-full rounded-xl border border-line-strong text-[13px] text-ink-2 transition-colors hover:bg-white/5 hover:text-ink">
                      {t("plans.one.today")}
                    </button>
                  )}
                </div>
              );
            }}
          </PillPanel>
          {paidAlready && (
            <PillSelect
              size="text"
              value={source}
              onChange={(v) => onSource(v as PaidFrom)}
              label={t("plans.extra.source")}
              className="text-[12.5px]"
              options={[
                { value: "budget", label: t("plans.one.fromBudget") },
                { value: "savings", label: t("plans.one.fromSavings") },
              ]}
            />
          )}
          <PillSelect
            size="text"
            value={more.mode}
            onChange={(v) => onMode(v as PrepayMode)}
            label={t("plans.sim.mode")}
            className="text-[12.5px]"
            options={[
              { value: "shorten", label: t("plans.one.shorten") },
              { value: "lower", label: t("plans.one.lower") },
            ]}
          />
        </div>
      ) : (
        <p className="min-h-5 text-[12.5px] leading-5 text-ink-3">{t("plans.one.none")}</p>
      )}
    </div>
  );
}

/** What's already set to happen along a running loan — extra payments, new rates — each with a way to take it off */
export function AlongTheLoan({ plan, currency, phone, from, hasRate, onChange }: {
  plan: Plan;
  currency: string;
  phone: boolean;
  /** the month of the next payment */
  from: string;
  /** its rate is known, so it can change */
  hasRate: boolean;
  onChange: (patch: Partial<Pick<Plan, "prepayments" | "extras" | "rateChanges">>) => void;
}) {
  const { t, f } = useI18n();
  const without = <T,>(list: T[], x: T) => list.filter((y) => y !== x);
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
      <span className="mr-1">{t("plans.on.title")}</span>
      {[...plan.prepayments]
        .sort((a, b) => compare(a.month, b.month))
        .map((x) => (
          <OnLoan key={`p${x.month}|${x.amount}|${x.mode}`} onRemove={() => onChange({ prepayments: without(plan.prepayments, x) })} value={f.amount(x.amount)}>
            {f.monthYear(x.month)}
          </OnLoan>
        ))}
      {/* the extra in effect is the slider's; changes planned for later are here */}
      {plan.extras
        .filter((x) => x.from > from)
        .map((x) => (
          <OnLoan key={`e${x.from}`} onRemove={() => onChange({ extras: without(plan.extras, x) })} value={x.amount > 0 ? `+${f.amount(x.amount)}` : t("plans.on.noExtra")}>
            {t("plans.on.from", { month: f.monthYear(x.from) })}
          </OnLoan>
        ))}
      {hasRate &&
        [...plan.rateChanges]
          .sort((a, b) => compare(a.from, b.from))
          .map((x) => (
            <OnLoan key={`r${x.from}`} onRemove={() => onChange({ rateChanges: without(plan.rateChanges, x) })} value={`${f.rate(x.rate)}%`}>
              {t("plans.on.from", { month: f.monthYear(x.from) })}
            </OnLoan>
          ))}
      {hasRate && <NewRate plan={plan} currency={currency} phone={phone} nextMonth={from} onAdd={(rateChanges) => onChange({ rateChanges })} />}
      {!hasRate && !plan.prepayments.length && <span>{t("plans.on.nothing")}</span>}
    </div>
  );
}

/** Something that happens along the loan, and a way to take it off */
function OnLoan({ value, onRemove, children }: { value: string; onRemove: () => void; children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[0.06] pl-3 pr-1 text-ink-2">
      <span className="tabular-nums font-medium text-ink">{value}</span> {children}
      <button type="button" onClick={onRemove} aria-label={t("common.delete")} className="grid h-6 w-6 place-items-center rounded-full text-ink-3 outline-none transition-colors hover:bg-white/10 hover:text-bad focus-visible:ring-2 focus-visible:ring-gold/60">
        <X className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}
