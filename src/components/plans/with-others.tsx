"use client";

import { ArrowRight } from "lucide-react";
import { useMemo } from "react";
import { useI18n } from "@/lib/i18n";
import { commitments, paymentsOf, planSchedule } from "@/lib/plans";
import { evened, inAll, stepsOf, strandOf } from "@/lib/road-steps";
import type { Dataset, Plan } from "@/lib/types";
import { addMonths, currentMonth, round2, sum, todayISO } from "@/lib/utils";
import { DataTable } from "../charts/kit";
import { RoadSpark, RoadSteps, type Stop } from "../charts/road-steps";

/** The commitments under way, on the road; `except`: the one a ticket is about */
export function useStops(ds: Dataset, except?: string) {
  return useMemo(() => {
    const now = currentMonth();
    const looks = new Map(ds.categories.map((c) => [c.name, c]));
    const lines = commitments(ds).lines.filter((l) => l.plan.id !== except);
    const stops = lines.flatMap(({ plan, standing }): Stop[] => {
      const strand = strandOf(paymentsOf(plan, ds), now);
      const look = looks.get(plan.category);
      return strand ? [{ ...strand, id: plan.id, name: plan.name, icon: look?.icon ?? "Package", color: look?.color ?? "#6b6a72", paid: standing.schedule.length ? standing.paid / standing.schedule.length : 0 }] : [];
    });
    return { stops, owed: round2(sum(lines, (l) => l.standing.owed)) };
  }, [ds, except]);
}

/**
 * A commitment with the others under way: what they all take a month, before and with it, and until when. `was`: the
 * plan as it is without what's being tried, which keeps the time drawn the same while a slider moves.
 */
export function useWithOthers({ ds, others, plan, was, saved, look, owed, net }: { ds: Dataset; others: ReturnType<typeof useStops>; plan: Plan; was: Plan; /** it's already one of them */ saved: boolean; look: { icon: string; color: string; paid: number }; /** still owed on it, for a loan; installments' is what's left of them */ owed?: number; /** the month's take-home pay */ net: number }) {
  const { t, f } = useI18n();
  const now = currentMonth();
  const today = todayISO();
  const currency = ds.settings.currency;
  const { stops } = others;
  const schedule = planSchedule(plan, currency);
  const strand = strandOf(schedule, now);
  const before = plan === was ? strand : strandOf(planSchedule(was, currency), now);
  if (!strand || !before || !stops.length) return null;

  const added: Stop = { ...strand, ...look, id: plan.id, name: plan.name };
  const span = Math.max(strand.end, before.end, ...stops.map((s) => s.end)) + 1;
  const total = inAll([...stops, strand], span);
  const beforeAll = inAll(saved ? [...stops, before] : stops, span);
  // the first month it changes anything: its first payment, or where paying more starts
  const start = Math.max(0, total.findIndex((v, m) => Math.abs(v - beforeAll[m]) >= 1));
  const with_ = total[start];
  const without = beforeAll[start];
  const last = Math.max(strand.end, ...stops.map((s) => s.end));
  const lastBefore = Math.max(...stops.map((s) => s.end), ...(saved ? [before.end] : []));
  const month = (m: number) => f.monthYear(addMonths(now, m));
  const pct = (n: number) => f.pct(n / net);
  const owes = owed ?? round2(sum(schedule.filter((p) => p.date > today), (p) => p.amount));
  const owedNow = round2(others.owed + (saved ? owes : 0));
  const owedThen = round2(others.owed + owes);
  /** beside what it comes to with this one: what it is now, when that's something else */
  const now_ = (then: string, value: string) => (then === value ? undefined : t("plans.with.now", { value }));

  return {
    /** "$997.63 a month in all" */
    said: t("plans.with.inAll", { amount: f.amount(with_) }),
    spark: <RoadSpark stops={stops} added={added} span={span} className="w-full" />,
    lead: (
      <p className="tabular flex items-baseline gap-2 whitespace-nowrap text-[13px] text-ink-3 max-[359px]:gap-1.5 max-[359px]:text-xs">
        {without !== with_ && without > 0 && (
          <>
            <span className="text-[15px] max-[359px]:text-[13px] sm:text-[17px]">{f.amount(without)}</span>
            <ArrowRight aria-label="→" className="h-3.5 w-3.5 shrink-0 text-gold" />
          </>
        )}
        <span className="text-[23px] font-semibold leading-tight tracking-[-0.03em] text-gold-bright max-[359px]:text-[19px] sm:text-[27px]">{f.amount(with_)}</span>
        {t("plans.with.month")}
      </p>
    ),
    chart: (phone: boolean) => <RoadSteps stops={stops} added={added} said={with_} span={span} nowMonth={now} phone={phone} ariaLabel={t("plans.with.aria", { name: plan.name, amount: f.amount(with_), month: month(last) })} className={phone ? "h-[212px]" : undefined} />,
    /** the names, where the road has no room for them */
    names: (
      <ul className="tabular grid grid-cols-2 gap-x-[18px] gap-y-1.5 pb-1 pt-2 text-[12.5px]">
        {[added, ...[...stops].sort((a, b) => a.end - b.end)].map((s) => (
          <li key={s.id} className="flex min-w-0 items-center gap-1.5">
            <i className="h-[9px] w-[9px] shrink-0 rounded-[3px]" style={{ background: s.color, opacity: s === added ? 1 : 0.6 }} />
            <span className={s === added ? "min-w-0 flex-1 truncate font-medium text-ink" : "min-w-0 flex-1 truncate text-ink-2"}>{s.name}</span>
            <span className={s === added ? "font-medium text-gold-bright" : "text-ink-3"}>{f.amount(s.amounts[start] || (s.amounts.find((a) => a > 0) ?? 0))}</span>
          </li>
        ))}
      </ul>
    ),
    table: (
      <DataTable
        headClass="bg-ticket"
        head={[t("plans.with.colFrom"), t("plans.with.colMonth"), t("plans.with.colEnds")]}
        rows={stepsOf([...inAll([...stops, strand].map(evened), span), 0])
          .filter((s) => s.from <= last + 1)
          .map((s) => [month(s.from), f.money(s.amount), [...stops, added].filter((x) => x.end + 1 === s.from).map((x) => x.name).join(", ") || "—"])}
      />
    ),
    facts: [
      ...(net > 0 ? [{ key: "pay", label: t("plans.with.pay"), short: t("plans.with.payShort"), value: pct(with_), note: now_(pct(with_), pct(without)) }] : []),
      { key: "owed", label: t("plans.with.owed"), short: t("plans.with.owedShort"), value: f.amount(owedThen), note: now_(f.amount(owedThen), f.amount(owedNow)) },
      { key: "done", label: t("plans.with.done"), value: month(last), note: now_(month(last), month(lastBefore)) ?? (without === with_ ? undefined : t("plans.with.same")) },
    ],
  };
}

/** In a line, where there's no room for the road: what they all take a month, before and with this one */
export function WithOthersLine({ ds, plan }: { ds: Dataset; plan: Plan }) {
  const { t, f } = useI18n();
  const { stops } = useStops(ds, plan.id);
  const strand = strandOf(planSchedule(plan), currentMonth());
  if (!strand || !stops.length) return null;
  const start = Math.max(0, strand.amounts.findIndex((a) => a > 0));
  const [was, now] = [stops, [...stops, strand]].map((all) => inAll(all, start + 1)[start]);
  return <p className="tabular mt-2 text-xs text-ink-2">{t("plans.with.line", { was: f.amount(was), now: f.amount(now) })}</p>;
}
