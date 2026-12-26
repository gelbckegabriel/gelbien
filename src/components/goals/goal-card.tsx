"use client";

import { CalendarClock, CalendarOff, Hourglass, Plus, SlidersHorizontal, Trophy } from "lucide-react";
import { motion } from "motion/react";
import { contributes, type GoalPlan } from "@/lib/goals";
import { useI18n, type Formatters, type TFn } from "@/lib/i18n";
import { growX } from "@/lib/motion";
import type { Goal } from "@/lib/types";
import { cn, currentMonth, monthOf, monthsBetween } from "@/lib/utils";
import { CategoryIcon } from "../icons";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Badge, fitFont, MoneyText } from "../ui/misc";
import { GoalCheer } from "./cheer";

/** "in 14 months" / "in ~4.5 years" / "not reachable at this pace" */
export function durationText(t: TFn, f: Formatters, months: number | null): string {
  if (months === null) return t("goals.never");
  if (months < 24) return t("goals.inMonths", { n: months });
  return t("goals.inYears", { n: f.num(Math.round(months / 6) / 2) });
}

export function goalBadge(goal: Goal, plan: GoalPlan, t: TFn) {
  if (plan.achieved || goal.status === "achieved") return <Badge tone="gold">{t("goals.status.achieved")}</Badge>;
  if (goal.status === "paused") return <Badge>{t("goals.status.paused")}</Badge>;
  if (plan.onTrack === null) return <Badge>{t("goals.status.noDeadline")}</Badge>;
  return plan.onTrack ? <Badge tone="good">{t("goals.status.onTrack")}</Badge> : <Badge tone="warn">{t("goals.status.behind")}</Badge>;
}

/** Why nothing goes into an active goal this month, if nothing does */
export function goalHold(goal: Goal, plan: GoalPlan, month = currentMonth()): { kind: "waiting" | "later" | "skipping"; start: string | null } | null {
  const s = plan.schedule;
  if (!s || plan.achieved || goal.status !== "active" || contributes(s, month)) return null;
  if (s.start !== null && s.start <= month) return { kind: "skipping", start: s.start };
  return { kind: goal.afterGoalId ? "waiting" : "later", start: s.start };
}

/** Next to On track / Behind: a dashed tag for a goal nothing goes into right now, and why */
export function HoldBadge({ hold }: { hold: NonNullable<ReturnType<typeof goalHold>> }) {
  const { t, f } = useI18n();
  const Icon = { waiting: Hourglass, later: CalendarClock, skipping: CalendarOff }[hold.kind];
  const start = hold.start ?? "";
  // "Jan", or "Jan ’28" when it isn't this year
  const when = start ? `${f.monthShort(start)}${start.slice(0, 4) !== currentMonth().slice(0, 4) ? ` ’${start.slice(2, 4)}` : ""}` : "";
  return (
    <Badge className="border-dashed border-line-strong bg-transparent text-ink-2">
      <Icon className="h-3 w-3" aria-hidden />
      {hold.kind === "waiting" ? t("goals.hold.waiting") : hold.kind === "later" ? t("goals.hold.later", { month: when }) : t("goals.hold.skipping")}
    </Badge>
  );
}

/** When the goal is reached, with how that sits with its deadline (without one: how far off it is) */
export function arrival(goal: Goal, plan: GoalPlan, t: TFn, f: Formatters): { date: string; note: string; tone?: string } {
  if (!plan.eta) return { date: t("goals.card.noDate"), note: t("goals.card.atThisPace"), tone: "text-warn" };
  const date = f.monthYear(plan.eta);
  if (!goal.targetDate || goal.status === "paused") return { date, note: durationText(t, f, plan.months) };
  const early = monthsBetween(plan.eta, monthOf(goal.targetDate));
  if (early === 0) return { date, note: t("goals.card.onTime"), tone: "text-good" };
  const n = Math.abs(early);
  const time = n === 1 ? t("goals.card.month") : n < 24 ? t("goals.card.months", { n }) : t("goals.card.years", { n: f.num(Math.round(n / 6) / 2) });
  return early > 0 ? { date, note: t("goals.card.early", { time }), tone: "text-good" } : { date, note: t("goals.card.late", { time }), tone: "text-warn" };
}

/** A figure with a few words under it */
function Fact({ value, note, tone = "text-ink-3", muted }: { value: string; note: string; tone?: string; muted?: boolean }) {
  return (
    <div className="min-w-0">
      <p className={cn("tabular whitespace-nowrap text-[15px] font-medium leading-5", muted ? "text-ink-3" : "text-ink")}>{value}</p>
      <p className={cn("mt-0.5 text-xs leading-4", tone)}>{note}</p>
    </div>
  );
}

/**
 * A goal on its way: the top fills with its colour as the money comes in, and under it just when it
 * gets there and what goes in each month. The rest (deadline, accounts, skipped months) is in its form.
 */
export function GoalCard({ goal, plan, onEdit, onSimulate, onAddMoney, index }: { goal: Goal; plan: GoalPlan; onEdit: () => void; onSimulate: () => void; onAddMoney: () => void; index: number }) {
  const { t, f } = useI18n();
  const paused = goal.status === "paused";
  const hold = goalHold(goal, plan);
  const reach = arrival(goal, plan, t, f);
  const c = goal.color;
  // what goes in each month, or why nothing does right now
  const going = paused
    ? t("goals.card.paused")
    : !hold
      ? t("goals.card.monthly")
      : hold.kind === "skipping"
        ? t("goals.card.off")
        : hold.start
          ? t("goals.card.from", { date: `${f.monthShort(hold.start)} ’${hold.start.slice(2, 4)}` })
          : t("goals.card.waiting");

  return (
    <Card data-home={goal.id} className={cn("flex flex-col p-0", paused && "opacity-70")}>
      {/* the whole card opens the goal; its buttons sit above this one */}
      <button onClick={onEdit} aria-label={`${t("goals.edit")}: ${goal.name}`} className="absolute inset-0 z-10 rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/50" />
      <div className="relative flex-1 overflow-hidden bg-white/[0.03]">
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-white/[0.07]" />
        {plan.progress > 0 && (
          <motion.div
            aria-hidden
            className="absolute inset-y-0 left-0 origin-left"
            style={{
              // brighter towards its edge; striped while nothing goes in
              background: hold || paused ? `repeating-linear-gradient(135deg, ${c}30 0 7px, ${c}1c 7px 14px)` : `linear-gradient(90deg, ${c}1f, ${c}4d)`,
              width: `${plan.progress * 100}%`,
            }}
            {...growX(0.1 + index * 0.05, 70, 18)}
          >
            {/* the exact progress, along the base where no text crosses it */}
            <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-r-full" style={{ background: c }} />
          </motion.div>
        )}
        <div className="relative p-5">
          <div className="flex items-center gap-3">
            <CategoryIcon icon={goal.icon} color={c} />
            <p className="line-clamp-2 min-w-0 flex-1 text-[15px] font-semibold leading-snug text-ink">{goal.name}</p>
            <span className="tabular shrink-0 text-lg font-semibold tracking-tight text-ink">{f.pct(plan.progress)}</span>
          </div>
          <div className="mt-6 flex items-end gap-3">
            <p className="@container flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
              <span className="whitespace-nowrap font-semibold leading-tight tracking-tight text-ink" style={{ fontSize: fitFont(f.amount(plan.current), "1.875rem") }}>
                <MoneyText text={f.amount(plan.current)} />
              </span>
              <span className="whitespace-nowrap text-sm text-ink-2">{t("goals.of", { target: f.amount(plan.target) })}</span>
            </p>
            {!goal.accountIds.length && (
              <Button size="icon-sm" variant="outline" className="relative z-20 rounded-full" onClick={onAddMoney} aria-label={t("goals.addMoney")} title={t("goals.addMoney")}>
                <Plus className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      </div>
      <div className="@container px-5 py-4">
        <div className="flex items-center gap-3 @[20rem]:gap-4">
          <Fact value={reach.date} note={reach.note} tone={reach.tone} />
          <span aria-hidden className="h-7 w-px shrink-0 bg-line" />
          <Fact value={f.amount(goal.monthlyContribution)} note={going} muted={paused || hold !== null} />
          {/* tight on small phones: first without its icon, then only the icon */}
          <Button size="sm" variant="outline" className="relative z-20 ml-auto shrink-0" onClick={onSimulate} aria-label={t("goals.simulate")} title={t("goals.simulate")}>
            <SlidersHorizontal className="h-3.5 w-3.5 @[18rem]:hidden @[20rem]:block" />
            <span className="hidden @[18rem]:inline">{t("goals.simulate")}</span>
          </Button>
        </div>
      </div>
    </Card>
  );
}

/** A goal that's done: one gold line. `onSeen`: it was only just reached, and its flag goes up first. */
export function GoalDone({ goal, onEdit, onSeen }: { goal: Goal; onEdit: () => void; onSeen?: () => void }) {
  const { t, f } = useI18n();
  return (
    <Card data-home={goal.id} className="p-0">
      <span aria-hidden className="absolute inset-0 rounded-[inherit] border border-gold/25 bg-gold-soft" />
      <button onClick={onEdit} className="relative flex w-full items-center gap-3 rounded-[inherit] px-5 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/50">
        <span className="relative shrink-0">
          <CategoryIcon icon={goal.icon} color={goal.color} size="sm" />
          {onSeen && <GoalCheer onSeen={onSeen} />}
        </span>
        <span className="min-w-0 truncate text-sm font-medium text-ink">{goal.name}</span>
        <span className="tabular shrink-0 text-[13px] text-ink-3">{f.amount(goal.target)}</span>
        <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-gold-bright">
          <Trophy className="h-3.5 w-3.5" aria-hidden /> {t("goals.status.achieved")}
        </span>
      </button>
    </Card>
  );
}
