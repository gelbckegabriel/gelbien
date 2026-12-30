"use client";

import Link from "next/link";
import { useMemo } from "react";
import { incomeSplit, type IncomeMonth } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import type { Dataset, Priority } from "@/lib/types";
import { useView } from "@/lib/ui-store";
import { useOver } from "@/lib/use-pointed";
import { cn } from "@/lib/utils";
import { CardBody, PointCard } from "./chart-card";
import { Segmented } from "../ui/form";
import { MoneyText } from "../ui/misc";
import { Sweep } from "../ui/sweep";
import { ChartCard, DataTable, GOLD, PRIORITY_COLORS } from "./kit";

const PARTS: Priority[] = ["essential", "important", "superfluous"];
/** the 50/30/20 guide: needs, wants, saved */
const GUIDE = [0.5, 0.3, 0.2] as const;

/** each part's share of what the month's shares are of, saved last (none when more went out than came in) */
function shares(m: IncomeMonth) {
  const b = m.base || 1;
  return [...PARTS.map((p) => ({ key: p as Priority | "saved", value: Math.max(0, m[p]) / b, color: PRIORITY_COLORS[p] })), { key: "saved" as const, value: Math.max(0, m.saved) / b, color: GOLD }];
}

/**
 * Where the take-home went: essential, important and superfluous spending and what was saved, as shares of
 * income, against the 50/30/20 guide; the last full month big (the month still going a tap away, to compare),
 * the six before as thin bars. A month that spent more than came in shows how much more, and the bar marks
 * where the income ran out.
 */
export function IncomeSplit({ ds, month, className }: { ds: Dataset; month: string; className?: string }) {
  const { t, f } = useI18n();
  const months = useMemo(() => incomeSplit(ds, month), [ds, month]);
  // the month still going isn't a split yet: the last full one leads, this one so far is there to compare
  const last = [...months].reverse().find((m) => !m.partial && m.income > 0) ?? null;
  const going = months.at(-1)?.partial && (months.at(-1)?.income ?? 0) > 0 ? months.at(-1)! : null;
  const [pick, setPick] = useView("dash.income.month", "last", ["last", "current"] as const);
  const shown = last && !(going && pick === "current") ? last : going;
  const { box, on, over: point } = useOver<string>();
  const told = on && months.find((m) => on.key.startsWith(m.month));
  const rate = (m: IncomeMonth) => (m.income > 0 ? m.saved / m.income : 0);
  const name = (key: Priority | "saved") => (key === "saved" ? t("dash.split.saved") : t(`priority.${key}`));
  // more went out than came in: the bar is the spending, the income only part of it
  const over = shown !== null && shown.saved < 0;
  const cover = shown && shown.base > 0 ? shown.income / shown.base : 1;
  // what the bar shows: shares of the take-home (of the spending, in a month that went past it), saved only when there's any
  const legend = shown ? shares(shown).filter((s) => s.key !== "saved" || s.value > 0).map((s) => ({ ...s, amount: s.key === "saved" ? shown.saved : shown[s.key] })) : [];

  return (
    <ChartCard
      viewKey="dash.income"
      className={className}
      title={t("dash.split.title")}
      subtitle={t("dash.split.subtitle")}
      action={
        last &&
        going && (
          <Segmented
            size="sm"
            value={pick}
            onChange={setPick}
            options={[
              { value: "last" as const, label: f.monthName(last.month) },
              { value: "current" as const, label: f.monthName(going.month) },
            ]}
          />
        )
      }
      table={
        months.length > 0 && (
          <DataTable
            head={["", t("dash.split.col.income"), ...PARTS.map((p) => t(`priority.${p}`)), t("dash.split.saved"), "%"]}
            rows={months.map((m) => [
              m.partial ? `${f.monthLong(m.month)} · ${t("dash.split.soFar")}` : f.monthLong(m.month),
              f.money(m.income),
              ...PARTS.map((p) => f.money(m[p])),
              f.money(m.saved),
              m.income > 0 ? f.pct1(rate(m)) : "—",
            ])}
          />
        )
      }
    >
      {!shown ? (
        <p className="text-sm text-ink-3">
          {months.length === 0 ? t("dash.split.empty") : t("dash.split.noIncome")}{" "}
          {months.length > 0 && (
            <Link href="/budget?side=plan" className="text-gold hover:underline">
              {t("dash.split.setIncome")} →
            </Link>
          )}
        </p>
      ) : (
        <div ref={box} className="relative flex flex-1 flex-col">
          {on && told && (
            <PointCard box={box} at={on}>
              <CardBody
                title={f.monthLong(told.month)}
                // what the bar and the shares are of: what came in, or the spending once it went past it
                what={told.income > 0 && told.saved >= 0 ? t("review.f.in") : t("dash.trend.spent")}
                total={f.amount(told.base)}
                parts={shares(told)
                  .filter((s) => s.value > 0)
                  .map((s) => ({ name: name(s.key), amount: s.key === "saved" ? told.saved : told[s.key], share: f.pct1(s.value), color: s.color }))}
                of={told.base}
                written={f.amount}
                note={told.saved < 0 && told.income > 0 ? <span className="text-bad">{t("dash.trend.beyond", { amount: f.amount(-told.saved) })}</span> : told.partial && t("dash.split.soFar")}
              />
            </PointCard>
          )}
          {/* one number and a few words: the share saved, or how far spending went past the income */}
          <p className="mb-5 flex items-baseline gap-2.5">
            <span className={cn("text-[30px] font-semibold leading-none tracking-tight", over ? "text-bad" : "text-gold")}>
              {over ? <MoneyText text={f.amount(-shown.saved)} /> : f.pct1(rate(shown))}
            </span>
            <span className="text-[13px] text-ink-2">{t(shown.partial ? (over ? "dash.split.overSoFar" : "dash.split.savedSoFar") : over ? "dash.split.overIn" : "dash.split.savedIn", { month: f.monthName(shown.month) })}</span>
          </p>

          {/* the 50/30/20 guide over the take-home; past it, in red, what went out beyond the income */}
          <div className="mb-1.5 flex text-[11px] text-ink-3" aria-hidden>
            {GUIDE.map((g, i) => (
              <span
                key={i}
                className={cn("truncate border-l border-t border-white/20 pl-1.5 pt-1", i === GUIDE.length - 1 && !over && "border-r")}
                style={{ width: `${g * cover * 100}%` }}
              >
                {t(i === 0 ? "dash.split.needs" : i === 1 ? "dash.split.wants" : "dash.split.save", { pct: f.pct(g) })}
              </span>
            ))}
            {over && (
              <span className="truncate border-x border-t border-bad/60 pl-1.5 pt-1 text-bad" style={{ width: `${(1 - cover) * 100}%` }}>
                {t("dash.split.over")}
              </span>
            )}
          </div>
          <div className="h-7 overflow-hidden rounded-lg" {...point(`${shown.month}|big`)} role="img" aria-label={legend.map((s) => `${name(s.key)} ${f.pct1(s.value)}`).join(", ")}>
            <Sweep className="h-full" contentClassName="flex gap-[2px]">
              {shares(shown).map((s) => (s.value > 0 ? <span key={s.key} className="h-full" style={{ width: `${s.value * 100}%`, background: s.color }} /> : null))}
            </Sweep>
          </div>
          {/* each part's share of the bar (the amounts are in the table, and in the card of the bar) */}
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
            {legend.map((s) => (
              <li key={s.key} className="flex items-center gap-1.5 text-ink-2">
                <span className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: s.color }} />
                {name(s.key)}
                <span className="tabular font-semibold text-ink">{f.pct1(s.value)}</span>
              </li>
            ))}
          </ul>

          {months.length > 1 && (
            <div className="mt-4 border-t border-line pt-3">
              <p className="mb-2 flex justify-between text-[11px] text-ink-3">
                <span>{t("dash.split.lastMonths", { n: months.length })}</span>
                <span>{t("dash.split.saved")}</span>
              </p>
              <ul className="space-y-1.5">
                {months.map((m) => (
                  <li key={m.month} className={cn("flex items-center gap-2.5 text-xs", m.partial && m.month !== shown.month && "opacity-55")}>
                    <span className={cn("w-9 shrink-0", m.month === shown.month ? "font-semibold text-gold-bright" : "text-ink-3")}>{f.monthShort(m.month)}</span>
                    <span {...point(m.month)} className="flex h-2.5 min-w-0 flex-1 gap-px overflow-hidden rounded-[3px] bg-white/5">
                      {m.base > 0 && shares(m).map((s) => (s.value > 0 ? <span key={s.key} style={{ width: `${s.value * 100}%`, background: s.color }} /> : null))}
                    </span>
                    <span className={cn("tabular w-12 shrink-0 text-right", m.income <= 0 ? "text-ink-3" : m.saved < 0 ? "text-bad" : m.month === shown.month ? "text-gold-bright" : "text-ink-2")}>
                      {m.income > 0 ? f.pct1(rate(m)) : "—"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </ChartCard>
  );
}
