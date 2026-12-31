"use client";

import { Target } from "lucide-react";
import { useMemo, useState } from "react";
import { goalPlanFor } from "@/lib/goals";
import { useI18n } from "@/lib/i18n";
import { monthDays } from "@/lib/month-days";
import { commitments } from "@/lib/plans";
import type { Dataset, Goal } from "@/lib/types";
import { monthOf, todayISO } from "@/lib/utils";
import { CommitmentsPart } from "../budget/recurring";
import { GoalDialog } from "../goals/goal-dialog";
import { RoadCard } from "../goals/road";
import { GuardedLink } from "../shell/unsaved";
import { Card } from "../ui/card";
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
