"use client";

import { CalendarCheck, CalendarRange, Flame, Gauge, PiggyBank, Receipt, ShieldCheck, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { CalendarHeatmap } from "@/components/charts/calendar-heatmap";
import { CategoryDonut } from "@/components/charts/category-donut";
import { FlowSankey } from "@/components/charts/flow-sankey";
import { StatTile } from "@/components/charts/kit";
import { PaceChart } from "@/components/charts/pace-chart";
import { IncomeSplit } from "@/components/charts/income-split";
import { ProjectionChart } from "@/components/charts/projection-chart";
import { TrendChart } from "@/components/charts/trend-chart";
import { WeekRhythm } from "@/components/charts/week-rhythm";
import { YearMatrix } from "@/components/charts/year-matrix";
import { DueBills, UpcomingBills, useSkippedBills } from "@/components/dashboard/bills";
import { BudgetBars, PaymentBreakdown, TopExpenses } from "@/components/dashboard/breakdowns";
import { GoalsSnapshot } from "@/components/dashboard/goals-snapshot";
import { Hero } from "@/components/dashboard/hero";
import { YearReview } from "@/components/dashboard/year-review";
import { CheckInBanner } from "@/components/goals/checkin-banner";
import { ReviewPrompt } from "@/components/month-review";
import { Commitments } from "@/components/plans/commitments";
import { TopMerchants } from "@/components/dashboard/merchants";
import { PageGate } from "@/components/shell/page-gate";
import { Button } from "@/components/ui/button";
import { Card, Stagger } from "@/components/ui/card";
import { Deferred } from "@/components/ui/deferred";
import { Delta, EmptyState } from "@/components/ui/misc";
import { budgetStreak, expectedPace, limitsOf, moneyInFor, monthForecast, runway, runwayCost, RUNWAY_MARGIN, summarizeMonth, yearMatrix } from "@/lib/finance";
import { committedBills } from "@/lib/bills";
import { commitments } from "@/lib/plans";
import { accountsReserve } from "@/lib/goals";
import { useDataset, useMode } from "@/lib/data/hooks";
import { useI18n } from "@/lib/i18n";
import { extraSources } from "@/lib/money-goes";
import type { Dataset } from "@/lib/types";
import { useUi, useView } from "@/lib/ui-store";
import { useMediaQuery } from "@/lib/use-media";
import { addMonths, currentMonth, lastDayOf, round2, sum, todayISO } from "@/lib/utils";
import { reviewYearFor, yearReview } from "@/lib/year-review";

export default function DashboardPage() {
  return (
    <PageGate>
      <Dashboard />
    </PageGate>
  );
}

function Dashboard() {
  const ds = useDataset().data as Dataset;
  const month = useUi((s) => s.month);
  const openExpense = useUi((s) => s.openExpense);
  const { session } = useMode();
  const { t, f } = useI18n();
  const skipped = useSkippedBills();
  // a twelve-month grid needs the width: not even built on phones and small tablets
  const wide = useMediaQuery("(min-width: 768px)");

  // the month's numbers, worked out once per change of data or month — not on every render
  const { s, sources, prev, streak, year, reserve, run, runPlanned, bills, forecast, planToday, hasPlans } = useMemo(() => {
    const s = summarizeMonth(ds, month);
    const today = todayISO();
    // the reserve is what's across the accounts (Goals), not a number typed in by hand — at the end of
    // the month shown, or today for this one
    const end = lastDayOf(month);
    const reserve = accountsReserve(ds, end < today ? end : today);
    const cost = runwayCost(ds, month, s);
    return {
      s,
      // which money in each category's extra came from
      sources: extraSources(moneyInFor(ds.moneyIn, month), s.given, s.cover.covered),
      prev: summarizeMonth(ds, addMonths(month, -1)),
      streak: budgetStreak(ds, month, today),
      year: yearMatrix(ds, Number(month.slice(0, 4))),
      reserve,
      // months of the budget (and a margin) it would cover if the income stopped
      run: reserve === null ? null : runway(reserve, cost.monthly),
      runPlanned: cost.planned,
      // bills this month with nothing logged yet — taken out of what's left to spend
      bills: round2(sum(committedBills(ds, month, today, skipped), (c) => c.sub.amount)),
      // where this month is heading (the current month only)
      forecast: monthForecast(ds, month, today, skipped),
      // where the planned pace (the pace chart's) is by today: the hero's coin
      planToday: s.isCurrent ? (expectedPace(ds, month, limitsOf(s), today)[s.elapsed - 1] ?? null) : null,
      // installments and loans still being paid: their card shows only while there are some
      hasPlans: commitments(ds).lines.length > 0,
    };
  }, [ds, month, skipped]);
  const change = (a: number, b: number) => (b ? (a - b) / Math.abs(b) : NaN);
  // December and January: the year in a few numbers, unless it was hidden this month (in this browser): it's back the next
  const [yearHidden, setYearHidden] = useView<string>("dash.yearReview.hidden", "");
  const hiddenNow = yearHidden === currentMonth();
  const reviewYear = reviewYearFor(month);
  const review = useMemo(() => (reviewYear === null || hiddenNow ? null : yearReview(ds, reviewYear)), [ds, reviewYear, hiddenNow]);

  return (
    <>
      <CheckInBanner ds={ds} className="mb-4" />
      <ReviewPrompt ds={ds} className="mb-4" />
      <DueBills ds={ds} className="mb-4" />
      {/* Every row is one grid row whose height comes from a "natural" block (text, lists, tiles);
          the cards beside it stretch to that height and their charts grow to fill it — no gaps. */}
      <Stagger data-by-month className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-12">
      {/* the page starts with what needs doing, not with a title: this one is for screen readers */}
      <h1 className="sr-only">{t("nav.dashboard")}</h1>
          <Hero s={s} sources={sources} prevTotal={prev.total} name={session?.user?.name} bills={bills} forecast={forecast} planToday={planToday} />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <StatTile
              label={s.saved >= 0 ? t("dash.kpi.saved") : t("dash.kpi.deficit")}
              value={s.received > 0 ? s.saved : 0}
              format={f.amount}
              tone={s.received > 0 ? (s.saved >= 0 ? "good" : "bad") : undefined}
              icon={<PiggyBank className="h-4 w-4" />}
              detail={
                s.received > 0
                  ? // what came in: the planned income and, this month, any money in on top
                    { label: t("dash.kpi.savingsRate"), value: t("dash.kpi.rateOf", { pct: f.pct(s.savingsRate), amount: f.amount(s.received) }) }
                  : { label: t("dash.kpi.income"), value: "—" }
              }
            />
            <StatTile
              label={t("dash.kpi.dailyAvg")}
              value={s.dailyAvg}
              format={f.amount}
              icon={<Gauge className="h-4 w-4" />}
              detail={{ label: t("dash.vsLast"), value: <Delta value={change(s.dailyAvg, prev.dailyAvg)} goodWhenUp={false} format={f.pct} /> }}
            />
            <StatTile
              label={t("dash.kpi.superfluous")}
              value={s.superfluousShare}
              format={f.pct}
              tone={s.superfluousShare >= 0.25 ? "warn" : undefined}
              icon={<Flame className="h-4 w-4" />}
              detail={{ label: t("dash.kpi.spent"), value: f.amount(s.byPriority.superfluous) }}
            />
            <StatTile
              label={t("dash.kpi.runway")}
              value={run ?? 0}
              // rounded down: 2.97 months isn't three
              format={(n) => (run === null ? "—" : t("dash.kpi.runwayValue", { n: f.num(Math.floor(n * 10) / 10) }))}
              tone={run === null ? undefined : run < 3 ? "bad" : run < 6 ? "warn" : "good"}
              icon={<ShieldCheck className="h-4 w-4" />}
              detail={
                reserve === null
                  ? {
                      label: t("dash.proj.reserve"),
                      value: (
                        <Link href="/goals" className="text-gold hover:underline">
                          {t("dash.kpi.addAccounts")}
                        </Link>
                      ),
                    }
                  : {
                      label: runPlanned ? t("dash.kpi.runwayPlan", { pct: f.pct(RUNWAY_MARGIN) }) : t("dash.kpi.runwayAvg"),
                      value: f.amount(reserve),
                    }
              }
            />
            <StatTile label={t("dash.kpi.fixed")} value={s.fixed} format={f.amount} icon={<Wallet className="h-4 w-4" />} detail={{ label: t("dash.kpi.variable"), value: f.amount(s.variable) }} />
            <StatTile
              label={t("dash.kpi.count")}
              value={s.count}
              format={(n) => String(Math.round(n))}
              icon={<Receipt className="h-4 w-4" />}
              detail={{ label: t("dash.kpi.largest"), value: s.largest ? f.amount(s.largest.amount) : "—" }}
            />
            <StatTile
              label={t("dash.kpi.streak")}
              value={streak.count}
              format={(n) => (!streak.judged ? "—" : Math.round(n) === 1 ? t("dash.kpi.streakOne") : t("dash.kpi.runwayValue", { n: String(Math.round(n)) }))}
              tone={streak.count > 0 ? "good" : undefined}
              icon={<CalendarCheck className="h-4 w-4" />}
              detail={{
                label: t("dash.kpi.streakPast"),
                value: streak.judged ? (
                  t("dash.kpi.streakKept", { n: streak.kept, total: streak.judged })
                ) : s.budgetTotal > 0 ? (
                  t("dash.kpi.streakNew")
                ) : (
                  <Link href="/budget?side=plan" className="text-gold hover:underline">
                    {t("dash.setBudget")}
                  </Link>
                ),
              }}
            />
            <StatTile
              label={t("dash.kpi.yearTotal", { year: month.slice(0, 4) })}
              value={year.yearTotal}
              format={f.amount}
              icon={<CalendarRange className="h-4 w-4" />}
              detail={{ label: t("dash.kpi.monthlyAvg"), value: f.amount(year.monthlyAverage) }}
            />
          </div>
        </div>
        {review && <YearReview review={review} onHide={() => setYearHidden(currentMonth())} className="lg:col-span-12" />}
        {s.count === 0 ? (
          <Card className="lg:col-span-12">
            <EmptyState
              icon={<Receipt className="h-6 w-6" />}
              title={t("dash.empty.title", { month: f.monthLong(month) })}
              body={t("dash.empty.body")}
              action={
                <Button variant="primary" onClick={() => openExpense()}>
                  {t("nav.add")}
                </Button>
              }
            />
          </Card>
        ) : null}

        {/* Below the hero, each row pairs a card whose height comes from what it lists (budgets, bills, a calendar)
            with one that can take any height (a chart): the chart grows to match, so no card is left with an empty
            strip at the bottom. Lists that end up a little shorter than their row spread their rows out a bit.
            Nothing narrower than a third of the page (on a laptop the narrow side gets a little more). */}
        <Deferred className="lg:col-span-7 xl:col-span-8" estimate={340}>
          <PaceChart ds={ds} month={month} forecast={forecast} budget={s.budgetTotal} className="h-full" />
        </Deferred>
        <Deferred className="lg:col-span-5 xl:col-span-4" estimate={340}>
          <CategoryDonut ds={ds} summary={s} className="h-full" />
        </Deferred>

        {/* the month's categories beside the week's habits (its chart takes the budgets' height) */}
        <Deferred className="lg:col-span-7 xl:col-span-8">
          <BudgetBars summary={s} sources={sources} className="h-full" />
        </Deferred>
        <Deferred className="lg:col-span-5 xl:col-span-4" estimate={340}>
          <WeekRhythm ds={ds} month={month} className="h-full" />
        </Deferred>

        {/* what's ahead: big screens, bills, goals and the projection side by side; a laptop, bills beside goals
            and the projection across */}
        <Deferred className="lg:col-span-6 xl:col-span-4">
          <UpcomingBills ds={ds} className="h-full" />
        </Deferred>
        <Deferred className="lg:col-span-6 xl:col-span-4">
          <GoalsSnapshot ds={ds} className="h-full" />
        </Deferred>
        <Deferred className="lg:col-span-12 xl:col-span-4" estimate={340}>
          <ProjectionChart ds={ds} month={month} className="h-full" />
        </Deferred>
        {hasPlans && (
          <Deferred className="lg:col-span-12">
            <Commitments ds={ds} />
          </Deferred>
        )}

        {/* patterns over time: the months, beside the days of this one */}
        <Deferred className="lg:col-span-7 xl:col-span-8" estimate={340}>
          <TrendChart ds={ds} month={month} className="h-full" />
        </Deferred>
        <Deferred className="lg:col-span-5 xl:col-span-4" estimate={340}>
          <CalendarHeatmap ds={ds} summary={s} className="h-full" />
        </Deferred>

        <Deferred className="lg:col-span-7 xl:col-span-8" estimate={360}>
          <FlowSankey summary={s} className="h-full" />
        </Deferred>
        <Deferred className="lg:col-span-5 xl:col-span-4">
          <TopMerchants ds={ds} month={month} className="h-full" />
        </Deferred>

        {/* the month's biggest expenses beside where the income goes (the wider side: its bars need the room) */}
        <Deferred className="lg:col-span-5">
          <TopExpenses summary={s} ds={ds} className="h-full" />
        </Deferred>
        {/* stacked cards are never squeezed below their content (cards clip overflow, so flex would otherwise shrink them past it) */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Deferred className="flex-auto shrink-0" estimate={420}>
            <IncomeSplit ds={ds} month={month} className="h-full" />
          </Deferred>
          <Deferred className="flex-auto shrink-0" estimate={200}>
            <PaymentBreakdown summary={s} styles={ds.settings.paymentStyles} className="h-full" />
          </Deferred>
        </div>

        {wide && (
          <Deferred className="lg:col-span-12" estimate={300}>
            <YearMatrix ds={ds} month={month} />
          </Deferred>
        )}

        <p className="flex items-center justify-center gap-1.5 pt-2 text-center text-xs text-ink-3 lg:col-span-12">
          <TrendingUp className="h-3.5 w-3.5" /> {t("app.tagline")}
        </p>
      </Stagger>
    </>
  );
}
