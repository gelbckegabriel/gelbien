"use client";

import { ArrowRight, Check, ClipboardList } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { LimitChange, MonthReview } from "@/lib/review";
import { cn } from "@/lib/utils";
import { PillSelect } from "../entry/pills";
import { CategoryIcon } from "../icons";
import { SwitchTrack } from "../ui/form";
import { AnimatedNumber } from "../ui/misc";
import { Title } from "./differences";

/** The limits worth changing in the next plan, each with its why and a switch, and what that leaves to save. Nothing changes until it's saved. */
export function ReviewLimits({ next, reviewed, taken, onTake, after, only, onOnly }: {
  next: MonthReview["next"];
  /** the month had a plan to learn from */
  reviewed: boolean;
  taken: string[];
  onTake: (category: string) => void;
  /** what's left to save with the ones taken; null when it isn't known */
  after: number | null;
  only: boolean;
  /** left out when the month has a plan of its own: it's that one that changes */
  onOnly?: (only: boolean) => void;
}) {
  const { t, f } = useI18n();
  const month = f.monthName(next.month);
  const why = (c: LimitChange) =>
    c.why === "over" ? t(c.months === 3 ? "review.l.overAll" : "review.l.over", { months: c.months, average: f.amount(c.average) }) : c.why === "barely" ? t("review.l.barely", { average: f.amount(c.average) }) : t("review.l.none", { average: f.amount(c.average) });
  return (
    <>
      <Title note={next.changes.length ? t("review.l.note") : undefined}>{t("review.l.title", { month })}</Title>
      {!next.changes.length ? (
        <p className="flex items-start gap-3 py-2.5 text-sm leading-snug text-ink-2">
          <span aria-hidden className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-lg", reviewed ? "bg-good-soft text-good" : "bg-gold-soft text-gold")}>
            {reviewed ? <Check className="h-4 w-4" /> : <ClipboardList className="h-4 w-4" />}
          </span>
          <span className="self-center">{t(reviewed ? "review.l.fine" : "review.l.noPlan")}</span>
        </p>
      ) : (
        <>
          <ul className="-mx-2">
            {next.changes.map((c) => {
              const on = taken.includes(c.category);
              return (
                <li key={c.category}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={`${c.category}: ${c.from > 0 ? `${f.amount(c.from)} → ` : ""}${f.amount(c.to)}. ${why(c)}`}
                    onClick={() => onTake(c.category)}
                    className="tabular flex min-h-[54px] w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left outline-none transition-colors hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/60"
                  >
                    <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="min-w-0 truncate text-sm leading-snug text-ink">{c.category}</span>
                        <span className="flex items-baseline gap-1.5 whitespace-nowrap text-[13px] text-ink-3">
                          {c.from > 0 && <span className={cn(on && "line-through")}>{f.amount(c.from)}</span>}
                          <ArrowRight aria-hidden className="h-3 w-3 self-center" />
                          <span className={cn("font-medium transition-colors", on ? "text-gold-bright" : "text-ink-2")}>{f.amount(c.to)}</span>
                        </span>
                      </span>
                      <span className="block text-[12.5px] leading-snug text-ink-3">{why(c)}</span>
                    </span>
                    <SwitchTrack checked={on} small />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="tabular mt-1.5 flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13px] text-ink-3">
            {next.left !== null && after !== null && (
              <p>
                {t(after < 0 ? "budget.plan.more" : "budget.plan.left")} <AnimatedNumber value={Math.abs(after)} format={f.amount} className={cn("ml-1 text-[15px] font-semibold tracking-tight", after < 0 ? "text-bad" : after !== next.left ? "text-gold-bright" : "text-ink")} />
              </p>
            )}
            {onOnly ? (
              <PillSelect
                size="text"
                value={only ? "month" : "default"}
                onChange={(v) => onOnly(v === "month")}
                label={t("review.l.scope")}
                options={[
                  { value: "default", label: next.goesOn ? t("budget.scope.from", { month }) : t("budget.scope.default") },
                  { value: "month", label: t("budget.scope.month", { month }) },
                ]}
              />
            ) : (
              <span>{t("budget.scope.month", { month })}</span>
            )}
          </div>
          {next.later && !only && taken.length > 0 && <p className="text-[12.5px] leading-snug text-ink-3">{t("budget.replaces", { month: f.monthLong(next.later) })}</p>}
        </>
      )}
    </>
  );
}
