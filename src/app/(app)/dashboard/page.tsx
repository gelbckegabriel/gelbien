"use client";

import { CalendarCheck, CalendarRange, Flame, Gauge, PiggyBank, Receipt, ShieldCheck, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { CategoryDonut } from "@/components/charts/category-donut";
import { FlowSankey } from "@/components/charts/flow-sankey";
import { StatTile } from "@/components/charts/kit";
import { PaceChart } from "@/components/charts/pace-chart";
import { IncomeSplit } from "@/components/charts/income-split";
import { TrendChart } from "@/components/charts/trend-chart";
import { WeekRhythm } from "@/components/charts/week-rhythm";
import { YearMatrix } from "@/components/charts/year-matrix";
import { CommitmentsAhead, GoalsAhead, underWay } from "@/components/dashboard/ahead";
import { Biggest } from "@/components/dashboard/biggest";
import { DueBills, UpcomingBills, useSkippedBills } from "@/components/dashboard/bills";
import { Budgets } from "@/components/dashboard/budgets";
import { DayCalendar, DayLine } from "@/components/dashboard/day-by-day";
import { CoinTile } from "@/components/dashboard/day-coin";
import { Hero } from "@/components/dashboard/hero";
import { NetWorth, type Span } from "@/components/dashboard/net-worth";
import { YearReview } from "@/components/dashboard/year-review";
import { CheckInBanner } from "@/components/goals/checkin-banner";
import { ReviewPrompt } from "@/components/month-review";
import { gatherPage } from "@/components/slide-over";
import { PageGate } from "@/components/shell/page-gate";
import { Button } from "@/components/ui/button";
import { Card, Section, Stagger } from "@/components/ui/card";
import { Deferred } from "@/components/ui/deferred";
import { Segmented } from "@/components/ui/form";
import { Delta, EmptyState } from "@/components/ui/misc";
import { budgetStreak, expectedPace, limitsOf, moneyInFor, monthForecast, runway, runwayCost, RUNWAY_MARGIN, summarizeMonth, yearMatrix, type MonthForecast, type MonthSummary } from "@/lib/finance";
import { committedBills } from "@/lib/bills";
import { dayCoin } from "@/lib/day-coin";
import { commitments } from "@/lib/plans";
import { accountsReserve } from "@/lib/goals";
import { useDataset, useMode } from "@/lib/data/hooks";
import { useI18n } from "@/lib/i18n";
import { daySpots, type DaySpot } from "@/lib/day-line";
import { extraSources, type ExtraSource } from "@/lib/money-goes";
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
  // phones have an order of their own, the days as a calendar and the bills in a list
  const wide = useMediaQuery("(min-width: 640px)");
  const roomy = useMediaQuery("(min-width: 768px)");

  // the month's numbers, worked out once per change of data or month — not on every render
  const { s, sources, prev, streak, year, reserve, run, runPlanned, bills, coin, forecast, planToday, spots, hasPlans, hasGoals } = useMemo(() => {
    const s = summarizeMonth(ds, month);
    const today = todayISO();
    // the reserve is what's across the accounts (Goals), not a number typed in by hand — at the end of
    // the month shown, or today for this one
    const end = lastDayOf(month);
    const reserve = accountsReserve(ds, end < today ? end : today);
    const cost = runwayCost(ds, month, s);
    // this month's with nothing logged yet — taken out of what's left to spend
    const bills = round2(sum(committedBills(ds, month, today, skipped), (c) => c.sub.amount));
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
      bills,
      // what there is to spend today (this month only)
      coin: dayCoin(ds, s, bills, today),
      // where this month is heading (the current month only)
      forecast: monthForecast(ds, month, today, skipped),
      // where the planned pace (the pace chart's) is by today: the hero's coin
      planToday: s.isCurrent ? (expectedPace(ds, month, limitsOf(s), today)[s.elapsed - 1] ?? null) : null,
      spots: daySpots(ds, month, today, skipped),
      // installments and loans still being paid: their card shows only while there are some
      hasPlans: commitments(ds).lines.length > 0,
      // some on their way, or none at all yet (then it says what they're for): not once they're all reached
      hasGoals: ds.goals.length === 0 || underWay(ds).length > 0,
    };
  }, [ds, month, skipped]);
  const some = s.count > 0;
  const parts: MonthParts = { ds, month, s, sources, spots, forecast };
  const change = (a: number, b: number) => (b ? (a - b) / Math.abs(b) : NaN);
  // December and January: the year in a few numbers, unless it was hidden this month (in this browser): it's back the next
  const [yearHidden, setYearHidden] = useView<string>("dash.yearReview.hidden", "");
  const hiddenNow = yearHidden === currentMonth();
  const reviewYear = reviewYearFor(month);
  const review = useMemo(() => (reviewYear === null || hiddenNow ? null : yearReview(ds, reviewYear)), [ds, reviewYear, hiddenNow]);

  return (
    <>
      {/* the page starts with what needs doing, not with a title: this one is for screen readers */}
      <h1 className="sr-only">{t("nav.dashboard")}</h1>
      <CheckInBanner ds={ds} className="mb-4" />
      <ReviewPrompt ds={ds} className="mb-4" />
      <DueBills ds={ds} className="mb-4" />
      <Stagger data-by-month>
        <Section className="first:mt-2" title={s.isCurrent ? t("month.thisMonth") : f.monthLong(month)} note={s.isCurrent && t("dash.section.monthNote", { month: f.monthName(month), n: s.elapsed, total: s.days })}>
          <div className="flex flex-col gap-4">
            <Hero s={s} sources={sources} prevTotal={prev.total} name={session?.user?.name} bills={bills} forecast={forecast} planToday={planToday} />
            {/* eight: the day's coin first, in Fixed costs' place. In other months there's none: then that one is there */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {coin && <CoinTile coin={coin} days={s.daysLeft} />}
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
              {!coin && <StatTile label={t("dash.kpi.fixed")} value={s.fixed} format={f.amount} icon={<Wallet className="h-4 w-4" />} detail={{ label: t("dash.kpi.variable"), value: f.amount(s.variable) }} />}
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
                label={t("dash.kpi.runway")}
                value={run ?? 0}
                // rounded down: 2.97 months isn't three
                format={(n) => (run === null ? "—" : t("dash.kpi.runwayValue", { n: f.num(Math.floor(n * 10) / 10) }))}
                tone={run === null ? undefined : run < 3 ? "bad" : run < 6 ? "warn" : "good"}
                icon={<ShieldCheck className="h-4 w-4" />}
                detail={
                  reserve === null
                    ? {
                        label: t("dash.kpi.reserve"),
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
              <StatTile
                label={t("dash.kpi.count")}
                value={s.count}
                format={(n) => String(Math.round(n))}
                icon={<Receipt className="h-4 w-4" />}
                detail={{ label: t("dash.kpi.largest"), value: s.largest ? f.amount(s.largest.amount) : "—" }}
              />
              <StatTile
                label={t("dash.kpi.yearTotal", { year: month.slice(0, 4) })}
                value={year.yearTotal}
                format={f.amount}
                icon={<CalendarRange className="h-4 w-4" />}
                detail={{ label: t("dash.kpi.monthlyAvg"), value: f.amount(year.monthlyAverage) }}
              />
            </div>
            {some ? null : (
              <Card>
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
            )}
            <div className={ROWS}>{wide ? <MonthWide {...parts} /> : <MonthPhone {...parts} />}</div>
          </div>
        </Section>

        {(!wide || hasGoals || hasPlans) && (
          <Section title={t("dash.section.ahead")} note={t("dash.section.aheadNote")}>
            <div className="flex flex-col gap-4">
              {/* wider, they're on the month's line */}
              {!wide && (
                <Deferred>
                  <UpcomingBills ds={ds} />
                </Deferred>
              )}
              {hasGoals && (
                <Deferred estimate={360}>
                  <GoalsAhead ds={ds} />
                </Deferred>
              )}
              {hasPlans && (
                <Deferred estimate={320}>
                  <CommitmentsAhead ds={ds} />
                </Deferred>
              )}
            </div>
          </Section>
        )}

        <OverTime ds={ds} month={month}>
          <Deferred className="lg:col-span-7" estimate={420}>
            <IncomeSplit ds={ds} month={month} className="h-full" />
          </Deferred>
          <Deferred className="lg:col-span-5" estimate={340}>
            <WeekRhythm ds={ds} month={month} className="h-full" />
          </Deferred>
          {review && (
            <Deferred className="lg:col-span-12" estimate={320}>
              <YearReview review={review} onHide={() => setYearHidden(currentMonth())} />
            </Deferred>
          )}
          {/* a twelve-month grid needs the width: not even built on phones */}
          {roomy && (
            <Deferred className="lg:col-span-12" estimate={300}>
              <YearMatrix ds={ds} month={month} />
            </Deferred>
          )}
        </OverTime>

        <p className="flex items-center justify-center gap-1.5 pt-6 text-center text-xs text-ink-3">
          <TrendingUp className="h-3.5 w-3.5" /> {t("app.tagline")}
        </p>
      </Stagger>
    </>
  );
}

/** What the month's cards are drawn from */
interface MonthParts {
  ds: Dataset;
  month: string;
  s: MonthSummary;
  sources: ReadonlyMap<string, ExtraSource[]>;
  spots: DaySpot[];
  forecast: MonthForecast | null;
}

/** What Over time can show, in months */
const SPANS = ["3", "6", "12"] as const;

/** The last months and the next ones. Which ones is kept here, not by the page: another number of months only draws the two charts it's about. */
function OverTime({ ds, month, children }: { ds: Dataset; month: string; children: React.ReactNode }) {
  const { t } = useI18n();
  const [months, setMonths] = useView("dash.over.months", "12", SPANS);
  const span = Number(months) as Span;
  return (
    <Section
      title={t("dash.section.over")}
      note={t("dash.section.overNote")}
      asideBeside
      aside={
        <Segmented
          size="sm"
          ariaLabel={t("dash.over.pick")}
          value={months}
          onChange={(m) => m !== months && gatherPage(() => setMonths(m), Number(m) > span ? -1 : 1, "[data-span]")}
          options={SPANS.map((n) => ({ value: n, label: t("dash.over.months", { n }) }))}
        />
      }
    >
      <div className={ROWS}>
        {/* what the months picked are about */}
        <div data-span className="grid min-w-0 gap-4 lg:col-span-12">
          <Deferred estimate={380}>
            <TrendChart ds={ds} month={month} count={span} />
          </Deferred>
          <Deferred estimate={480}>
            <NetWorth ds={ds} month={month} span={span} />
          </Deferred>
        </div>
        {children}
      </div>
    </Section>
  );
}

/* Each row pairs a card whose height comes from what it lists with one that can take any height (a chart): the chart
   grows to match, so no card is left with an empty strip at the bottom. Nothing narrower than a third of the page (on a
   laptop the narrow side gets a little more). */
const ROWS = "grid grid-cols-1 gap-4 lg:grid-cols-12";
const WIDE = "lg:col-span-7 xl:col-span-8";
const NARROW = "lg:col-span-5 xl:col-span-4";

/** Whether there's anything on the month's days: one far ahead may not have any */
const hasDays = (spots: DaySpot[]) => spots.some((x) => x.free || x.fixed || x.ahead.length);

function MonthWide({ ds, month, s, sources, spots, forecast }: MonthParts) {
  // one ahead has only what installments logged in it: nothing to look into yet
  const some = s.count > 0 && !s.isFuture;
  return (
    <>
      {hasDays(spots) && (
        <Deferred className="lg:col-span-12" estimate={300}>
          <DayLine ds={ds} month={month} spots={spots} />
        </Deferred>
      )}
      <Deferred className={some ? WIDE : "lg:col-span-12"} estimate={400}>
        <PaceChart ds={ds} month={month} forecast={forecast} budget={s.budgetTotal} className="h-full" />
      </Deferred>
      {some && (
        <Deferred className={NARROW} estimate={400}>
          <CategoryDonut ds={ds} summary={s} className="h-full" />
        </Deferred>
      )}
      <Deferred className="lg:col-span-12">
        <Budgets ds={ds} summary={s} sources={sources} />
      </Deferred>
      {some && (
        <>
          <Deferred className={WIDE} estimate={360}>
            <FlowSankey summary={s} className="h-full" />
          </Deferred>
          <Deferred className={NARROW} estimate={360}>
            <Biggest ds={ds} month={month} className="h-full" />
          </Deferred>
        </>
      )}
    </>
  );
}

/** Phones: what it went on and what needs a look first, then the days, as a calendar */
function MonthPhone({ ds, month, s, sources, spots, forecast }: MonthParts) {
  const some = s.count > 0 && !s.isFuture;
  return (
    <>
      {some && (
        <Deferred estimate={210}>
          <CategoryDonut ds={ds} summary={s} compact />
        </Deferred>
      )}
      <Deferred>
        <Budgets ds={ds} summary={s} sources={sources} />
      </Deferred>
      <Deferred estimate={470}>
        <PaceChart ds={ds} month={month} forecast={forecast} budget={s.budgetTotal} />
      </Deferred>
      {hasDays(spots) && (
        <Deferred estimate={400}>
          <DayCalendar ds={ds} month={month} spots={spots} />
        </Deferred>
      )}
      {some && (
        <Deferred estimate={420}>
          <Biggest ds={ds} month={month} />
        </Deferred>
      )}
    </>
  );
}
