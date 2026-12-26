"use client";

import { CalendarClock, Percent, Plus } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { planSchedule } from "@/lib/plans";
import type { Plan, RateChange, RateKeep } from "@/lib/types";
import { cn, compare, monthOf, parseAmount, round2 } from "@/lib/utils";
import { Panel } from "../entry/panel";
import { Button } from "../ui/button";
import { ChoiceCards, Field, Input, MonthField } from "../ui/form";

/**
 * A loan's rate changing along the way — a mortgage renewed, a variable rate moving — from a given payment
 * on. The payments before it stay exactly as they were; the new rate works on what's still owed by then,
 * either changing the payment so the loan still ends when it would, or keeping the payment and moving the
 * end. A new rate the old payment wouldn't even cover raises the payment instead.
 */
export function NewRate({ plan, currency, phone, nextMonth, onAdd }: { /** the loan as it is in the form, its rate changes included */ plan: Plan; currency: string; phone: boolean; /** the month of the next payment: where a new rate starts unless told otherwise */ nextMonth: string; onAdd: (all: RateChange[]) => void }) {
  const { t, f } = useI18n();
  const value = plan.rateChanges;
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(nextMonth);
  const [rate, setRate] = useState("");
  const [keep, setKeep] = useState<RateKeep>("end");
  const sac = plan.amortization === "sac";
  const firstMonth = monthOf(plan.firstDate);

  const schedule = planSchedule(plan, currency);
  const lastMonth = (s: typeof schedule) => (s.length ? monthOf(s.at(-1)!.date) : undefined);
  const end = lastMonth(schedule);
  const payIn = (s: typeof schedule, m: string) => s.find((p) => monthOf(p.date) >= m);
  // the current rate at a month: the plan's, or the latest change on or before it
  const rateAt = (m: string) => [...value].filter((c) => c.from <= m).sort((a, b) => compare(a.from, b.from)).at(-1)?.rate ?? plan.rate;

  // what the change being typed would do
  const newRate = parseAmount(rate);
  // a payment still to come from that month: after the loan is paid off a new rate changes nothing
  const valid = rate.trim() !== "" && newRate >= 0 && newRate <= 100 && /^\d{4}-\d{2}$/.test(from) && from >= firstMonth && !!payIn(schedule, from);
  const draft: RateChange = { from, rate: round2(newRate * 1000) / 1000, keep: sac ? "end" : keep };
  const tried = valid ? planSchedule({ ...plan, rateChanges: [...value.filter((c) => c.from !== from), draft] }, currency) : [];
  const before = payIn(schedule, from);
  const after = payIn(tried, from);
  const triedEnd = lastMonth(tried);
  // keeping the payment, but it wouldn't cover the interest: it went up instead
  const raised = valid && !sac && keep === "payment" && !!before && !!after && after.amount > before.amount + 0.005 && after.interest >= before.amount - 0.005;

  const add = () => {
    if (!valid) return;
    onAdd([...value.filter((c) => c.from !== from), draft].sort((a, b) => compare(a.from, b.from)));
    setOpen(false);
    setRate("");
  };

  return (
    <Panel
      phone={phone}
      open={open}
      onOpenChange={(o) => {
        if (o) setFrom(nextMonth);
        setOpen(o);
      }}
      title={t("plans.rates.add")}
      className="w-[26rem] p-4"
      trigger={
        <button type="button" className="inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-white/20 pl-2.5 pr-3 text-[13px] text-ink-2 outline-none transition-colors hover:border-white/40 hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60">
          <Plus className="h-3.5 w-3.5" /> {t("plans.on.newRate")}
        </button>
      }
    >
      <div className="space-y-3.5">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("plans.rates.from")}>
            <MonthField value={from} min={firstMonth} onChange={(m) => m && setFrom(m)} />
          </Field>
          <Field label={t("plans.rates.rate")} hint={t("plans.rates.was", { rate: f.rate(rateAt(from)) })}>
            <div className="relative">
              <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.,]/g, ""))} placeholder={f.rate(rateAt(from))} aria-label={t("plans.rates.rate")} className="pr-8" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-3">%</span>
            </div>
          </Field>
        </div>
        {sac ? (
          <p className="text-xs leading-relaxed text-ink-3">{t("plans.rates.sac")}</p>
        ) : (
          <ChoiceCards
            value={keep}
            onChange={setKeep}
            options={[
              { value: "end" as RateKeep, icon: <CalendarClock />, title: t("plans.rates.keepEnd"), hint: t("plans.rates.keepEndHint") },
              { value: "payment" as RateKeep, icon: <Percent />, title: t("plans.rates.keepPayment"), hint: t("plans.rates.keepPaymentHint") },
            ]}
          />
        )}
        {/* what it does, in numbers */}
        {valid && before && after && (
          <p className={cn("rounded-xl border p-3 text-[13px] leading-relaxed", raised ? "border-warn/30 bg-warn-soft text-ink-2" : "border-gold/20 bg-gold-soft/50 text-ink")}>
            {raised
              ? t("plans.rates.raised", { rate: f.rate(newRate), payment: f.amount(before.amount), amount: f.amount(after.amount) })
              : sac || keep === "end"
                ? t("plans.rates.resultEnd", { month: f.monthLong(monthOf(after.date)), was: f.amount(before.amount), amount: f.amount(after.amount) })
                : t("plans.rates.resultPayment", { amount: f.amount(after.amount), date: f.monthLong(triedEnd ?? from), was: f.monthLong(end ?? from) })}{" "}
            {t("plans.rates.past")}
          </p>
        )}
        <Button variant="primary" onClick={add} disabled={!valid} className="w-full">
          {t("plans.rates.save")}
        </Button>
      </div>
    </Panel>
  );
}
