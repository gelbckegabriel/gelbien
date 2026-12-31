"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { nextPayday, readPayday, writePayday, type Payday } from "@/lib/payday";
import { useMediaQuery } from "@/lib/use-media";
import { cn, round2, todayISO } from "@/lib/utils";
import { DayGrid } from "../entry/cells";
import { Panel } from "../entry/panel";
import { Calendar } from "../ui/calendar";

type Kind = "weekly" | "biweekly" | "twice" | "once";
const KINDS: Kind[] = ["biweekly", "twice", "once", "weekly"];
const kindOf = (p: Payday): Kind => ("weeks" in p ? (p.weeks === 1 ? "weekly" : "biweekly") : p.days.length === 2 ? "twice" : "once");

/** The last line of the payslip: when the net income comes in. Not needed for the budget, only for where net worth is heading. */
export function PaydayField({ value, net, onChange }: { /** see payday.ts */ value: string; net: number; onChange: (value: string) => void }) {
  const { t } = useI18n();
  const phone = !useMediaQuery("(min-width: 640px)");
  const [open, setOpen] = useState(false);
  const pay = readPayday(value);
  const dayOf = (d: number) => (d === 31 ? t("budget.payday.last") : String(d));
  const written = !pay ? t("budget.payday.add") : "weeks" in pay ? t(`budget.payday.${kindOf(pay) as "weekly" | "biweekly"}`) : pay.days.length === 2 ? t("budget.payday.days", { a: dayOf(pay.days[0]), b: dayOf(pay.days[1]) }) : pay.days[0] === 31 ? t("budget.payday.lastDay") : t("budget.payday.day", { n: pay.days[0] });
  return (
    // the stub is narrow: its words are short in every language, so it stays on one line
    <div className="flex min-h-11 items-center justify-between gap-2 py-1 pl-3 pr-1">
      <dt className="shrink-0 leading-snug text-ink-3">{t("budget.payday.label")}</dt>
      <dd className="shrink-0">
        <Panel
          phone={phone}
          open={open}
          onOpenChange={setOpen}
          title={t("budget.payday.title")}
          side="left"
          align="center"
          className="w-[19.5rem] p-4"
          trigger={
            <button
              type="button"
              aria-label={`${t("budget.payday.title")}: ${pay ? written : t("budget.payday.unsaid")}`}
              className={cn(
                "flex h-8 items-center whitespace-nowrap rounded-[10px] bg-white/[0.05] px-2.5 text-[13px] font-semibold tabular-nums outline-none transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-gold/60",
                pay ? "text-ink" : "text-gold",
              )}
            >
              {written}
            </button>
          }
        >
          {/* its own state starts from what's saved each time it opens */}
          {open && <Picker pay={pay} net={net} phone={phone} onChange={(p) => onChange(writePayday(p))} onDone={() => setOpen(false)} />}
        </Panel>
      </dd>
    </div>
  );
}

function Picker({ pay, net, phone, onChange, onDone }: { pay: Payday | null; net: number; phone: boolean; onChange: (p: Payday | null) => void; onDone: () => void }) {
  const { t, f } = useI18n();
  const today = todayISO();
  const [kind, setKind] = useState<Kind | null>(pay && kindOf(pay));
  // which of the two days of the month the grid is for
  const [which, setWhich] = useState<0 | 1>(0);
  const days = pay && "days" in pay ? pay.days : null;
  const from = pay && "weeks" in pay ? pay.from : "";
  const next = pay && nextPayday(pay, today);
  const pick = (to: Kind) => {
    setKind(to);
    // the usual ones to start from; for a rhythm of weeks there's no telling which, so the calendar asks
    if (to === "twice") onChange({ days: [15, 31] });
    else if (to === "once") onChange({ days: [days?.[days.length - 1] ?? 31] });
    else onChange(from ? { weeks: to === "weekly" ? 1 : 2, from } : null);
  };
  const setDay = (day: number) => {
    if (kind === "once" || !days) return onChange({ days: [day] });
    const other = days[1 - which];
    // the same day twice is once: the other one stays where it is
    if (day === other) return;
    const both = [day, other].sort((a, b) => a - b);
    setWhich(both.indexOf(other) as 0 | 1);
    onChange({ days: both });
  };
  return (
    <div className={cn(phone && "pb-2")}>
      <p className="text-[12.5px] leading-snug text-ink-3">{t("budget.payday.why")}</p>
      <div role="radiogroup" aria-label={t("budget.payday.title")} className="mt-3 grid grid-cols-2 gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => pick(k)}
            className={cn(
              "min-h-10 rounded-xl border px-2 text-[13px] font-medium leading-tight outline-none transition-colors focus-visible:ring-2 focus-visible:ring-gold/60",
              kind === k ? "border-gold/50 bg-gold-soft text-ink" : "border-line text-ink-2 hover:bg-white/5",
            )}
          >
            {t(`budget.payday.${k}`)}
          </button>
        ))}
      </div>
      {kind && (
        // over the days, where it's in view however short the window is: what's still missing, then what it comes to
        <div className="mt-3.5 flex min-h-9 items-center justify-between gap-3">
          <p className={cn("tabular min-w-0 text-[13px] leading-snug", next ? "text-ink" : "text-gold-bright")}>
            {!next ? t("budget.payday.pick") : net > 0 ? t("budget.payday.next", { date: f.day(next.date), amount: f.amount(round2(net * next.part)) }) : t("budget.payday.nextOnly", { date: f.day(next.date) })}
          </p>
          {next && (
            <button
              type="button"
              onClick={() => {
                onChange(null);
                onDone();
              }}
              className="shrink-0 rounded-md text-[13px] text-ink-3 outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60"
            >
              {t("budget.payday.remove")}
            </button>
          )}
        </div>
      )}
      {(kind === "weekly" || kind === "biweekly") && (
        <div className="mt-1.5">
          <Calendar key={kind} value={from} onPick={(date) => onChange({ weeks: kind === "weekly" ? 1 : 2, from: date })} />
        </div>
      )}
      {(kind === "twice" || kind === "once") && days && (
        <div className="mt-1.5">
          {kind === "twice" && (
            <div className="mb-3 flex justify-center gap-2">
              {days.map((d, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={which === i}
                  onClick={() => setWhich(i as 0 | 1)}
                  className={cn("h-8 rounded-full border px-3.5 text-[13px] font-medium tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-gold/60", which === i ? "border-gold/50 bg-gold-soft text-ink" : "border-line text-ink-3 hover:text-ink-2")}
                >
                  {d === 31 ? t("budget.payday.lastDay") : t("budget.payday.day", { n: d })}
                </button>
              ))}
            </div>
          )}
          <DayGrid label={t("budget.payday.title")} value={kind === "twice" ? days[which] : days[0]} onPick={setDay} />
          <p className="mt-2 text-center text-[12px] leading-snug text-ink-3">{t("budget.payday.short")}</p>
        </div>
      )}
    </div>
  );
}
