"use client";

import { Calculator, ClipboardCheck, Plus, Target } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { CheckInBanner } from "@/components/goals/checkin-banner";
import { AccountDialog } from "@/components/goals/account-dialog";
import { AddMoneyDialog, CheckInDialog } from "@/components/goals/dialogs";
import { GoalCard, GoalDone } from "@/components/goals/goal-card";
import { GoalDialog } from "@/components/goals/goal-dialog";
import { AccountsCard, NetWorthCard } from "@/components/goals/overview";
import { RoadCard } from "@/components/goals/road";
import { PlanDialog } from "@/components/plans/plan-dialog";
import { PageGate } from "@/components/shell/page-gate";
import { Button } from "@/components/ui/button";
import { Card, FillGrid, PageHeader, Stagger } from "@/components/ui/card";
import { Deferred } from "@/components/ui/deferred";
import { EmptyState } from "@/components/ui/misc";
import { useDataset } from "@/lib/data/hooks";
import { goalPlanFor } from "@/lib/goals";
import { useI18n } from "@/lib/i18n";
import type { Account, Dataset, Goal } from "@/lib/types";
import { useLinkParams } from "@/lib/use-link-params";

type Dialog =
  | { kind: "goal"; goal: Goal | null; simulate?: boolean }
  | { kind: "addMoney"; goal: Goal }
  | { kind: "account"; account: Account | null }
  | { kind: "checkin" }
  | { kind: "loan" };

export default function GoalsPage() {
  return (
    <PageGate>
      <Suspense>
        <Goals />
      </Suspense>
    </PageGate>
  );
}

function Goals() {
  const ds = useDataset().data as Dataset;
  const { t } = useI18n();
  const params = useSearchParams();
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  // Separate counter so each dialog opening starts from fresh form state.
  const [nonce, setNonce] = useState(0);
  const open = (d: Dialog) => {
    setNonce((n) => n + 1);
    setDialog(d);
  };
  const close = () => setDialog(null);

  // /goals?checkin=1 (from the reminder banner or the calendar event) opens the check-in once.
  useLinkParams((p) => {
    if (p.get("checkin")) open({ kind: "checkin" });
  });
  useEffect(() => {
    if (params.get("checkin")) router.replace("/goals");
  }, [params, router]);

  const rank = { active: 0, paused: 1, achieved: 2 } as const;
  const goals = ds.goals
    .map((g) => ({ goal: g, plan: goalPlanFor(ds, g) }))
    .sort((a, b) => rank[a.goal.status] - rank[b.goal.status] || a.goal.order - b.goal.order);
  const isDone = ({ goal, plan }: (typeof goals)[number]) => plan.achieved || goal.status === "achieved";
  const done = goals.filter(isDone);
  const underway = goals.filter((g) => !isDone(g));
  const hasAccounts = ds.accounts.some((a) => !a.archived);

  return (
    <div>
      <PageHeader
        title={t("goals.title")}
        subtitle={t("goals.subtitle")}
        action={
          <>
            {/* a mortgage or a loan, tried before taking it on (a home or a car being saved for, say) */}
            <Button size="sm" variant="outline" onClick={() => open({ kind: "loan" })}>
              <Calculator className="h-4 w-4" /> {t("calc.open")}
            </Button>
            {hasAccounts && (
              <Button size="sm" variant="outline" onClick={() => open({ kind: "checkin" })}>
                <ClipboardCheck className="h-4 w-4" /> {t("ci.button")}
              </Button>
            )}
            <Button size="sm" variant="primary" onClick={() => open({ kind: "goal", goal: null })}>
              <Plus className="h-4 w-4" /> {t("goals.new")}
            </Button>
          </>
        }
      />

      <CheckInBanner ds={ds} onUpdate={() => open({ kind: "checkin" })} className="mb-6 sm:mb-8" />

      <Stagger>
        {goals.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Target className="h-6 w-6" />}
              title={t("goals.empty.title")}
              body={t("goals.empty.body")}
              action={
                <Button variant="primary" onClick={() => open({ kind: "goal", goal: null })}>
                  <Plus className="h-4 w-4" /> {t("goals.new")}
                </Button>
              }
            />
          </Card>
        ) : (
          <>
            {/* every goal under way on one line of time, with what this month's savings do */}
            {underway.length > 0 && (
              <Section title={t("goals.section.road")} note={t("goals.section.roadNote")}>
                <RoadCard ds={ds} goals={underway} onOpen={(goal) => open({ kind: "goal", goal })} />
              </Section>
            )}
            <Section title={t("goals.section.goals")}>
              {underway.length > 0 && (
                <FillGrid>
                  {underway.map(({ goal, plan }, i) => (
                    <GoalCard
                      key={goal.id}
                      index={i}
                      goal={goal}
                      plan={plan}
                      onEdit={() => open({ kind: "goal", goal })}
                      onSimulate={() => open({ kind: "goal", goal, simulate: true })}
                      onAddMoney={() => open({ kind: "addMoney", goal })}
                    />
                  ))}
                </FillGrid>
              )}
              {done.length > 0 && (
                <FillGrid className={underway.length > 0 ? "mt-4" : undefined}>
                  {done.map(({ goal }) => (
                    <GoalDone key={goal.id} goal={goal} onEdit={() => open({ kind: "goal", goal })} />
                  ))}
                </FillGrid>
              )}
            </Section>
          </>
        )}

        {/* The account list sets the row height; the chart stretches to match. */}
        <Section title={t("goals.section.have")} note={t("goals.section.haveNote")}>
          <div className="grid gap-4 lg:grid-cols-12">
            <Deferred className="lg:col-span-6 xl:col-span-7" estimate={380}>
              <NetWorthCard ds={ds} className="h-full" />
            </Deferred>
            <Deferred className="lg:col-span-6 xl:col-span-5" estimate={380}>
              <AccountsCard ds={ds} className="h-full" onAdd={() => open({ kind: "account", account: null })} onEdit={(id) => open({ kind: "account", account: ds.accounts.find((a) => a.id === id) ?? null })} />
            </Deferred>
          </div>
        </Section>
      </Stagger>

      <GoalDialog key={`g${nonce}`} ds={ds} open={dialog?.kind === "goal"} goal={dialog?.kind === "goal" ? dialog.goal : null} simulate={dialog?.kind === "goal" && dialog.simulate} onClose={close} />
      <AddMoneyDialog key={`m${nonce}`} open={dialog?.kind === "addMoney"} goal={dialog?.kind === "addMoney" ? dialog.goal : null} onClose={close} />
      <AccountDialog key={`a${nonce}`} ds={ds} open={dialog?.kind === "account"} account={dialog?.kind === "account" ? dialog.account : null} onClose={close} />
      {hasAccounts && <CheckInDialog key={`c${nonce}`} ds={ds} open={dialog?.kind === "checkin"} onClose={close} />}
      {/* a loan tried out: a new commitment, turned over */}
      <PlanDialog key={`l${nonce}`} ds={ds} plan={null} simulate open={dialog?.kind === "loan"} onClose={close} />
    </div>
  );
}

/** A part of the page: its title, a few words, and a hairline running to the edge, with room above it */
function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="mt-10 first:mt-0 sm:mt-12">
      <div className="mb-4 flex items-center gap-3">
        <h2 className="shrink-0 text-base font-semibold tracking-tight text-ink sm:text-[17px]">{title}</h2>
        {note && <p className="hidden min-w-0 shrink truncate text-[13px] text-ink-3 sm:block">{note}</p>}
        <span aria-hidden className="h-px min-w-6 flex-1 bg-gradient-to-r from-white/[0.14] to-transparent" />
      </div>
      {children}
    </section>
  );
}
