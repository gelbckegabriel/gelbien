"use client";

import { Target } from "lucide-react";
import { useMemo, useState } from "react";
import { goalPlanFor, netWorthSeries } from "@/lib/goals";
import { useI18n } from "@/lib/i18n";
import { monthDays } from "@/lib/month-days";
import { commitments } from "@/lib/plans";
import type { Dataset, Goal } from "@/lib/types";
import { cn, lastDayOf, monthOf, round2, todayISO } from "@/lib/utils";
import { CommitmentsPart } from "../budget/recurring";
import { BalanceLine } from "../charts/balance-line";
import { BAD, GOOD } from "../charts/kit";
import { GoalDialog } from "../goals/goal-dialog";
import { RoadCard } from "../goals/road";
import { GuardedLink } from "../shell/unsaved";
import { Card, CardHeader } from "../ui/card";
import { MoneyText } from "../ui/misc";
import { useSkippedBills } from "./bills";

/** The goals under way, in their order */
export const underWay = (ds: Dataset) =>
  ds.goals
    .map((goal) => ({ goal, plan: goalPlanFor(ds, goal) }))
    .filter(({ goal, plan }) => !plan.achieved && goal.status !== "achieved")
    .sort((a, b) => Number(a.goal.status === "paused") - Number(b.goal.status === "paused") || a.goal.order - b.goal.order);

/** The Goals page's road, opening each one right here; without a goal, what they're for */
export function GoalsAhead({ ds }: { ds: Dataset }) {
  const { t } = useI18n();
  const goals = useMemo(() => underWay(ds), [ds]);
  // each opening starts from fresh form state, and it stays there to close
  const [open, setOpen] = useState<{ goal: Goal; n: number; on: boolean } | null>(null);
  return (
    <>
      {goals.length > 0 ? (
        <RoadCard ds={ds} goals={goals} onOpen={(goal) => setOpen((o) => ({ goal, n: (o?.n ?? 0) + 1, on: true }))} />
      ) : (
        <Card className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Target className="h-5 w-5 shrink-0 text-gold" />
          <p className="min-w-0 flex-[1_1_14rem] text-sm text-ink-3">{t("dash.goals.empty")}</p>
          <GuardedLink href="/goals" className="text-[13px] text-gold hover:underline">
            {t("dash.goals.create")} →
          </GuardedLink>
        </Card>
      )}
      {open && <GoalDialog key={open.n} ds={ds} open={open.on} goal={open.goal} onClose={() => setOpen({ ...open, on: false })} />}
    </>
  );
}

/** Installments and loans, as on the Budget page: what they take a month going down as each one ends */
export function CommitmentsAhead({ ds }: { ds: Dataset }) {
  const today = todayISO();
  const skipped = useSkippedBills();
  const [lit, onLight] = useState<string | null>(null);
  const c = useMemo(() => commitments(ds, today), [ds, today]);
  const items = useMemo(() => monthDays(ds, monthOf(today), today, skipped), [ds, today, skipped]);
  return (
    <Card>
      <CommitmentsPart ds={ds} c={c} items={items} lit={lit} onLight={onLight} />
    </Card>
  );
}

/** What there is now, all together, and its last six months: the Goals page has the rest */
export function NetWorth({ ds, className }: { ds: Dataset; className?: string }) {
  const { t, f } = useI18n();
  const today = todayISO();
  const series = netWorthSeries(ds, monthOf(today), 6);
  const now = series.at(-1)?.total ?? 0;
  const change = series.length > 1 ? round2(now - series[0].total) : null;
  const rising = change === null || change >= 0;
  const written = (n: number) => `${n < 0 ? "−" : ""}${f.amount(Math.abs(n))}`;
  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader
        title={t("nw.title")}
        action={
          <GuardedLink href="/goals" className="text-xs text-gold hover:underline">
            {t("nav.goals")} →
          </GuardedLink>
        }
      />
      {series.length === 0 ? (
        <p className="text-sm text-ink-3">
          {t("dash.nw.empty")}{" "}
          <GuardedLink href="/goals" className="whitespace-nowrap text-gold hover:underline">
            {t("dash.nw.add")} →
          </GuardedLink>
        </p>
      ) : (
        <>
          <p className={cn("-mt-1 text-[28px] font-semibold tabular-nums leading-tight tracking-tight", now < 0 ? "text-bad" : "text-ink")}>
            <MoneyText text={written(now)} />
          </p>
          {change !== null && (
            <p className={cn("tabular mt-0.5 text-[13px]", rising ? "text-good" : "text-bad")}>
              {t("dash.goals.nwChange", { amount: `${rising ? "+" : "−"}${f.amount(Math.abs(change))}`, month: f.monthShort(series[0].month) })}
            </p>
          )}
          {series.length > 1 && (
            <BalanceLine
              settled
              points={series.map((p) => ({ date: lastDayOf(p.month), balance: p.total }))}
              titled={(date) => f.monthLong(monthOf(date))}
              color={rising ? GOOD : BAD}
              written={written}
              ariaLabel={t("nw.title")}
              className="mt-3 min-h-36 flex-1"
            />
          )}
        </>
      )}
    </Card>
  );
}
