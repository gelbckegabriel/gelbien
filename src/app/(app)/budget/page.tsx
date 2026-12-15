"use client";

import { AlertTriangle, CalendarClock, ChevronRight, CircleCheck, ClipboardCheck, Copy, Gauge, Gift, PiggyBank, Plus, Receipt, Repeat, RotateCcw, Wand2 } from "lucide-react";
import { motion } from "motion/react";
import { useMemo } from "react";
import { toast } from "sonner";
import { BillCheck, useSkippedBills } from "@/components/dashboard/bills";
import { AllocationBar } from "@/components/allocation-bar";
import { CategoryPeek } from "@/components/category-peek";
import { CoveredBadge, CoveredHatch } from "@/components/covered-badge";
import { CategoryIcon } from "@/components/icons";
import { PageGate } from "@/components/shell/page-gate";
import { IncomeSide } from "@/components/income-side";
import { GuardedLink } from "@/components/shell/unsaved";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader, Stagger } from "@/components/ui/card";
import { Deferred } from "@/components/ui/deferred";
import { FactIcon, FactLine } from "@/components/ui/fact-line";
import { MoneyInput, Segmented } from "@/components/ui/form";
import { AnimatedNumber, Badge, EmptyState, fitFont, Progress, STATUS_TONE } from "@/components/ui/misc";
import { SaveBar } from "@/components/ui/save-bar";
import { committedBills, monthCharges, type BillCharge } from "@/lib/bills";
import { useDataset, useMutate } from "@/lib/data/hooks";
import { budgetStatus, coverOverspending, effectiveBudget, effectiveIncome, expectedPace, moneyInFor, monthlyCost, subscriptionTotals, suggestBudget, summarizeMonth } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { SUB_KINDS, type Dataset, type Subscription } from "@/lib/types";
import { useUi, useView } from "@/lib/ui-store";
import { Commitments } from "@/components/plans/commitments";
import { stashDraft, useStashedDraft, useUnsavedChanges } from "@/lib/unsaved";
import { addMonths, cn, parseAmount, round2, todayISO } from "@/lib/utils";
import { COMMITMENTS_STYLE } from "@/lib/defaults";

type Scope = "month" | "default";

const TONE_TEXT = { good: "text-good", warn: "text-warn", bad: "text-bad", gold: "text-gold" } as const;

interface Draft {
  scope: Scope;
  gross: string;
  net: string;
  lines: Record<string, string>;
}

const str = (n: number) => (n ? String(round2(n)) : "");

function draftFor(ds: Dataset, month: string): Draft {
  const { lines, isOverride } = effectiveBudget(ds.budgets, month);
  const income = effectiveIncome(ds.incomes, month);
  const hasIncomeOverride = ds.incomes.some((i) => i.month === month);
  return {
    scope: isOverride || hasIncomeOverride ? "month" : "default",
    gross: str(income.gross),
    net: str(income.net),
    lines: Object.fromEntries(ds.categories.map((c) => [c.name, str(lines[c.name] ?? 0)])),
  };
}

export default function BudgetPage() {
  return (
    <PageGate>
      <Budget />
    </PageGate>
  );
}

function Budget() {
  const ds = useDataset().data as Dataset;
  const month = useUi((s) => s.month);
  // Remount the editor when the month or the underlying data changes.
  const version = `${month}|${JSON.stringify(ds.budgets)}|${JSON.stringify(ds.incomes)}|${ds.categories.length}`;
  return (
    <Stagger className="space-y-4">
      <BudgetEditor key={version} ds={ds} month={month} />
      {/* under the editor: drawn once the page is up (see Deferred) */}
      <Deferred estimate={420}>
        <Subscriptions ds={ds} month={month} />
      </Deferred>
      <Deferred estimate={320}>
        <Commitments ds={ds} />
      </Deferred>
    </Stagger>
  );
}

function BudgetEditor({ ds, month }: { ds: Dataset; month: string }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const initial = useMemo(() => draftFor(ds, month), [ds, month]);
  const draftId = `budget:${month}`;
  const [draft, setDraft] = useStashedDraft<Draft>(draftId, () => initial);
  const summary = summarizeMonth(ds, month);
  // against each limit: without installments and loans, which are a line of their own (Commitments)
  const spentBy = new Map(summary.byCategory.map((c) => [c.name, c.own]));
  const committedBy = new Map(summary.byCategory.map((c) => [c.name, c.committed]));
  const plans = summary.commitments;
  const skipped = useSkippedBills();
  const committed = useMemo(() => committedBills(ds, month, todayISO(), skipped), [ds, month, skipped]);
  const { isOverride } = effectiveBudget(ds.budgets, month);
  const hasIncomeOverride = ds.incomes.some((i) => i.month === month);
  const categories = ds.categories.filter((c) => !c.archived || parseAmount(draft.lines[c.name]) > 0);
  const [order, setOrder] = useView("budget.limits", "spent", ["spent", "category"] as const);
  // biggest spending first (ties keep the category order); spending doesn't change while limits are typed, so rows stay put
  const rows = order === "spent" ? [...categories].sort((a, b) => (spentBy.get(b.name) ?? 0) - (spentBy.get(a.name) ?? 0)) : categories;
  const extraNames = moneyInFor(ds.moneyIn, month).map((m) => m.description || m.from || t(`in.kind.${m.kind}`));
  // the month's money in covers what went over (against the limits as typed), the biggest first
  const cover = coverOverspending(
    categories.map((c) => ({ name: c.name, limit: parseAmount(draft.lines[c.name]) })).filter((c) => c.limit > 0).map((c) => ({ name: c.name, over: round2((spentBy.get(c.name) ?? 0) - c.limit) })),
    summary.extra,
  );

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const gross = parseAmount(draft.gross);
  const net = parseAmount(draft.net);
  const limits = categories.reduce((a, c) => a + parseAmount(draft.lines[c.name]), 0);
  // what installments and loans take this month is planned already: it counts without being typed in
  const planned = round2(limits + plans.planned);
  const unallocated = net - planned;

  const setLine = (name: string, v: string) => setDraft((d) => ({ ...d, lines: { ...d.lines, [name]: v } }));

  const save = () => {
    const target = draft.scope === "month" ? month : "default";
    const lines = ds.categories
      .map((c) => ({ month: target, category: c.name, amount: round2(parseAmount(draft.lines[c.name])) }))
      .filter((l) => l.amount > 0);
    const onFailure = () => stashDraft(draftId, draft);
    mutate.mutate({ op: "saveBudget", month: target, lines, income: { month: target, gross: round2(gross), net: round2(net), note: "" } }, { onFailure });
    // Saving to "every month" drops this month's overrides so the default actually applies here.
    if (draft.scope === "default" && (isOverride || hasIncomeOverride)) {
      mutate.mutate({ op: "saveBudget", month, lines: [], income: null, clearIncome: true }, { onFailure });
    }
    toast.success(t("budget.saved"));
  };
  useUnsavedChanges(dirty, { save, discard: () => setDraft(initial), monthScoped: true });

  const useDefault = () => {
    mutate.mutate({ op: "saveBudget", month, lines: [], income: null, clearIncome: true });
    toast.success(t("budget.saved"));
  };

  const suggest = () => {
    const s = suggestBudget(ds, month);
    setDraft((d) => ({ ...d, lines: Object.fromEntries(ds.categories.map((c) => [c.name, str(s[c.name] ?? 0)])) }));
  };

  const copyPrev = () => {
    const prev = draftFor(ds, addMonths(month, -1));
    setDraft((d) => ({ ...d, gross: prev.gross, net: prev.net, lines: prev.lines }));
  };

  // allocation bar: each category's share of net income (what's left to save comes last, see AllocationBar)
  const segments = [
    // commitments first: they're spoken for before any limit is set
    ...(plans.planned > 0 ? [{ name: t("plans.c.title"), color: COMMITMENTS_STYLE.color, value: plans.planned }] : []),
    ...categories
      .map((c) => ({ name: c.name, color: c.color, value: parseAmount(draft.lines[c.name]) }))
      .filter((s) => s.value > 0)
      .sort((a, b) => b.value - a.value),
  ];

  return (
    <>
      <PageHeader
        title={t("budget.title")}
        subtitle={t("budget.subtitle", { month: f.monthLong(month) })}
        action={
          <>
            <Button size="sm" variant="outline" onClick={copyPrev}>
              <Copy className="h-4 w-4" /> {t("budget.copyPrev")}
            </Button>
            <Button size="sm" variant="outline" onClick={suggest}>
              <Wand2 className="h-4 w-4" /> {t("budget.suggest")}
            </Button>
          </>
        }
      />

      {/* Income and the plan it funds share one card. Side by side they share its three rows too (the
          numbers, the bars, the details), so the bars are always on one line. */}
      <Card className="p-6">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,5fr)] xl:gap-x-8 xl:gap-y-4">
          <IncomeSide
            gross={draft.gross}
            net={draft.net}
            onGross={(v) => setDraft((d) => ({ ...d, gross: v }))}
            onNet={(v) => setDraft((d) => ({ ...d, net: v }))}
            className="xl:row-span-3 xl:grid-rows-subgrid xl:border-r xl:border-line xl:pr-8"
          />

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 border-t border-line pt-6 xl:row-span-3 xl:grid-rows-subgrid xl:border-t-0 xl:pt-0">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <p className="text-xs text-ink-3 xl:leading-5">{t("dash.kpi.income")}</p>
                <AnimatedNumber smallCents value={net} format={f.amount} className="mt-1 block text-2xl font-semibold text-good xl:mt-1.5 xl:leading-[2.75rem]" />
              </div>
              <div>
                <p className="text-xs text-ink-3 xl:leading-5">{t("budget.plan.planned")}</p>
                <AnimatedNumber smallCents value={planned} format={f.amount} className="mt-1 block text-2xl font-semibold text-ink xl:mt-1.5 xl:leading-[2.75rem]" />
              </div>
              <div>
                <p className="text-xs text-ink-3 xl:leading-5">{unallocated >= 0 ? t("budget.plan.savings") : t("budget.plan.overAllocated")}</p>
                <AnimatedNumber smallCents value={Math.abs(unallocated)} format={f.amount} className={cn("mt-1 block text-2xl font-semibold xl:mt-1.5 xl:leading-[2.75rem]", unallocated >= 0 ? "text-gold-bright" : "text-bad")} />
              </div>
              <div>
                <p className="text-xs text-ink-3 xl:leading-5">{t("dash.kpi.savingsRate")}</p>
                <AnimatedNumber value={net > 0 ? unallocated / net : 0} format={f.pct} className="mt-1 block text-2xl font-semibold text-ink xl:mt-1.5 xl:leading-[2.75rem]" />
              </div>
            </div>

            <AllocationBar segments={segments} net={net} planned={planned} />

            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
                <CalendarClock className="h-3.5 w-3.5" />
                {isOverride || hasIncomeOverride ? t("budget.hasOverride") : t("budget.usingDefault")}
                {(isOverride || hasIncomeOverride) && (
                  <button onClick={useDefault} className="inline-flex items-center gap-1 text-gold hover:underline">
                    <RotateCcw className="h-3 w-3" /> {t("budget.resetDefault")}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-ink-3">{t("budget.scope.label")}</span>
                <Segmented
                  value={draft.scope}
                  onChange={(scope) => setDraft((d) => ({ ...d, scope }))}
                  options={[
                    { value: "month" as Scope, label: t("budget.scope.month", { month: f.monthName(month) }) },
                    { value: "default" as Scope, label: t("budget.scope.default") },
                  ]}
                />
              </div>
            </div>
          </div>
        </div>
      </Card>

      <PlanVsActual
        s={summary}
        planned={planned}
        net={net}
        // spending the plan doesn't cover: categories without a limit
        unplanned={round2(summary.byCategory.filter((c) => !(parseAmount(draft.lines[c.name]) > 0)).reduce((a, c) => a + c.own, 0))}
        warnAt={ds.settings.warnAt}
        committed={committed}
        extra={summary.extra}
        cover={cover}
        // the limits as they're being edited
        paceByDay={expectedPace(ds, month, Object.fromEntries(categories.map((c) => [c.name, parseAmount(draft.lines[c.name])])))}
      />

      <Card>
        <CardHeader
          title={t("budget.plan.title")}
          subtitle={`${t("budget.plan.planned")}: ${f.amount(planned)}${plans.planned > 0 ? ` (${t("budget.plan.inclCommitments", { amount: f.amount(plans.planned) })})` : ""} · ${unallocated >= 0 ? t("budget.plan.unallocated") : t("budget.plan.overAllocated")}: ${f.amount(Math.abs(unallocated))}`}
          action={
            <Segmented
              size="sm"
              value={order}
              onChange={setOrder}
              options={[
                { value: "spent" as const, label: t("budget.plan.order.spent") },
                { value: "category" as const, label: t("budget.plan.order.category") },
              ]}
            />
          }
        />
        <ul className="grid grid-cols-1 gap-x-10 xl:grid-cols-2">
          {(plans.planned > 0 || plans.paid > 0) && <CommitmentsRow planned={plans.planned} paid={plans.paid} extra={plans.extra} />}
          {rows.map((c, i) => {
            const limit = parseAmount(draft.lines[c.name]);
            const spent = spentBy.get(c.name) ?? 0;
            const status = budgetStatus(spent, limit, ds.settings.warnAt);
            const covered = cover.covered.get(c.name) ?? 0;
            // all of what went over is paid by extra money: no longer a warning
            const isCovered = status === "over" && covered >= round2(spent - limit);
            return (
              // Phones: two lines — name and limit, then the progress bar across the card. Larger screens:
              // the bar under the name, the limit beside both (a grid, so it's one set of elements for both).
              <li
                key={c.name}
                className="group relative isolate grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-line/50 py-3 sm:gap-y-1.5"
              >
                {/* hover highlight behind everything but the limit field */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-y-1.5 -left-1.5 right-[calc(6rem+0.75rem)] -z-10 rounded-xl bg-white/[0.04] opacity-0 transition-opacity group-has-[a:hover]:opacity-100 sm:right-[calc(8rem+0.75rem)]"
                />
                {/* the icon opens a small card of what went into it; the rest of the row, its expenses */}
                <CategoryPeek ds={ds} month={month} category={c} limit={limit} committed={committedBy.get(c.name) ?? 0} covered={covered} className="row-span-2" />
                <div className="flex min-w-0 items-center gap-2">
                  {/* the whole row (but the limit field and icon) opens this month's expenses for the category */}
                  <GuardedLink
                    href={`/expenses?category=${encodeURIComponent(c.name)}`}
                    title={t("budget.plan.viewExpenses", { category: c.name })}
                    className="truncate text-sm text-ink outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-gold/60"
                  >
                    {c.name}
                  </GuardedLink>
                  {limit > 0 && isCovered ? (
                    <CoveredBadge
                      category={c.name}
                      month={month}
                      spent={spent}
                      limit={limit}
                      covered={covered}
                      sources={extraNames}
                      badgeClassName="px-1.5 sm:px-2"
                      iconClassName="sm:hidden"
                      labelClassName="sr-only sm:not-sr-only"
                    />
                  ) : (
                    limit > 0 &&
                    status !== "within" && (
                      // Icon-only on phones so long names fit; the coloured % below carries the same status
                      <Badge tone={STATUS_TONE[status]} className="px-1.5 sm:px-2">
                        <span title={t(`budgetStatus.${status}`)} className="sm:hidden">
                          {status === "exact" ? <CircleCheck className="h-3 w-3" aria-hidden /> : <AlertTriangle className="h-3 w-3" aria-hidden />}
                        </span>
                        <span className="sr-only sm:not-sr-only">{t(`budgetStatus.${status}`)}</span>
                      </Badge>
                    )
                  )}
                </div>
                <div className="relative z-10 w-24 sm:row-span-2 sm:w-32">
                  <MoneyInput value={draft.lines[c.name] ?? ""} onChange={(v) => setLine(c.name, v)} placeholder="0" className="h-10 text-right" aria-label={c.name} />
                </div>
                <div className="col-span-2 col-start-2 flex items-center gap-2 sm:col-span-1">
                  {limit > 0 ? (
                    <div className="relative min-w-0 flex-1">
                      <Progress value={spent / limit} tone={STATUS_TONE[status]} className="h-1.5" delay={i * 0.03} />
                      <CoveredHatch spent={spent} covered={covered} />
                    </div>
                  ) : (
                    <div className="h-1.5 flex-1 rounded-full bg-white/5" />
                  )}
                  <span className="tabular min-w-20 shrink-0 whitespace-nowrap text-right text-[11px] text-ink-3 sm:min-w-28">
                    {limit > 0 ? (
                      <>
                        <span className={cn("font-semibold", isCovered ? "text-ink-2" : TONE_TEXT[STATUS_TONE[status]])}>{f.pct(spent / limit)}</span> · {f.amount(spent)}
                      </>
                    ) : (
                      t("budget.plan.spent", { amount: f.amount(spent) })
                    )}
                  </span>
                  <ChevronRight className="-ml-1 h-3.5 w-3.5 shrink-0 text-ink-3" />
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      <SaveBar show={dirty} label={t("budget.unsaved")} onSave={save} onReset={() => setDraft(initial)} />
    </>
  );
}

/**
 * The plan's Commitments line: what installments and loans take this month, filled in from the plans (so
 * not typed), with what's been logged for them. Paying them is what's meant to happen, so the bar only
 * fills up — never a warning — and an extra payment shows as the good news it is. The row opens the
 * Commitments card below.
 */
function CommitmentsRow({ planned, paid, extra }: { planned: number; paid: number; extra: number }) {
  const { t, f } = useI18n();
  return (
    <li className="group relative isolate grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-line/50 py-3 sm:gap-y-1.5">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-1.5 -left-1.5 right-[calc(6rem+0.75rem)] -z-10 rounded-xl bg-white/[0.04] opacity-0 transition-opacity group-has-[a:hover]:opacity-100 sm:right-[calc(8rem+0.75rem)]"
      />
      <CategoryIcon icon={COMMITMENTS_STYLE.icon} color={COMMITMENTS_STYLE.color} className="row-span-2" />
      <div className="flex min-w-0 items-center gap-2">
        <a
          href="#commitments"
          className="truncate text-sm text-ink outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-gold/60"
        >
          {t("plans.c.title")}
        </a>
        <Badge tone="neutral" className="px-1.5 sm:px-2">
          {t("budget.plan.auto")}
        </Badge>
      </div>
      {/* filled in by the plans, so it reads like the limit fields but isn't one */}
      <div
        className="relative z-10 flex h-10 w-24 items-center justify-end rounded-xl border border-dashed border-line px-3.5 text-base text-ink-2 tabular-nums sm:row-span-2 sm:w-32"
        title={t("budget.plan.autoHint")}
      >
        {f.amount(planned)}
      </div>
      <div className="col-span-2 col-start-2 flex items-center gap-2 sm:col-span-1">
        {planned > 0 ? <Progress value={Math.min(1, paid / planned)} tone="good" className="h-1.5" /> : <div className="h-1.5 flex-1 rounded-full bg-white/5" />}
        <span className="tabular min-w-20 shrink-0 whitespace-nowrap text-right text-[11px] text-ink-3 sm:min-w-28">
          {t("budget.plan.paidOf", { paid: f.amount(paid) })}
          {extra > 0 && <span className="text-good"> · {t("budget.plan.extraPaid", { amount: f.amount(extra) })}</span>}
        </span>
        <ChevronRight className="-ml-1 h-3.5 w-3.5 shrink-0 text-ink-3" />
      </div>
    </li>
  );
}

// the part of the plan already spoken for by bills
const BILL_STRIPES = { background: "repeating-linear-gradient(135deg, #d9b45fb3 0 3px, #d9b45f40 3px 6px)" };

/**
 * How the month is going against the plan: what's free to spend next to what was planned, the bar, then a line for
 * each thing behind it (spent, bills still to pay, pace, extra money, and what was saved once it's over).
 */
function PlanVsActual({
  s,
  planned,
  net,
  unplanned,
  warnAt,
  committed,
  extra,
  cover,
  paceByDay,
}: {
  s: ReturnType<typeof summarizeMonth>;
  planned: number;
  net: number;
  unplanned: number;
  warnAt: number;
  /** bills this month with nothing logged yet */
  committed: BillCharge[];
  /** money in this month, what of it covers overspending and what's saved (coverOverspending) */
  extra: number;
  cover: { used: number; saved: number };
  /** spending on plan by day, cumulative (expectedPace) */
  paceByDay: number[];
}) {
  const { t, f } = useI18n();
  const openReview = useUi((st) => st.openReview);
  const spent = s.total;
  const bills = round2(committed.reduce((a, c) => a + c.sub.amount, 0));
  // what's free once the bills still to pay are set aside
  const left = round2(planned - spent - bills);
  const tone = STATUS_TONE[budgetStatus(spent + bills, planned, warnAt)];
  const at = (amount: number) => Math.min(100, (amount / planned) * 100);
  // without a plan's "· 15/57": this is just to say which ones
  const names = [...new Set(committed.map((c) => c.sub.name.replace(/ · \d+\/\d+$/, "")))];
  // bills on their day and the rest spread evenly, same as the dashboard's pace chart
  const expected = s.isCurrent && planned > 0 ? (paceByDay[s.elapsed - 1] ?? null) : null;
  const pace = expected === null ? 0 : round2(expected - spent);
  const month = f.monthName(s.month);
  // a month that hasn't started has nothing to compare yet (unless something was already logged in it)
  const compare = planned > 0 && (!s.isFuture || spent > 0 || bills > 0);
  const saved = round2(net + extra - spent);
  const subtitle = s.isCurrent
    ? t("budget.vs.soFar", { month, day: s.elapsed, days: s.days })
    : s.isPast
      ? t("budget.vs.closed", { month })
      : t("budget.vs.notStarted", { month });

  const headline = !(planned > 0)
    ? { value: spent, label: t("budget.vs.spent") }
    : !compare
      ? { value: planned, label: t("budget.vs.plannedFor", { month }) }
      : // the same words the dashboard uses for this amount
        { value: Math.abs(left), label: t(left < 0 ? "budget.vs.overBy" : s.isPast ? "budget.vs.leftOver" : "dash.hero.free") };
  const status = !compare
    ? null
    : left < 0
      ? { tone: "bad" as const, text: t("budget.vs.over") }
      : s.isPast
        ? { tone: "good" as const, text: t("budget.vs.under") }
        : expected !== null
          ? pace >= 0
            ? { tone: "good" as const, text: t("budget.vs.onPace") }
            : { tone: "warn" as const, text: t("budget.vs.fast") }
          : null;

  return (
    <Card className="@container">
      <CardHeader title={t("budget.vs.title")} subtitle={subtitle} action={status && <Badge tone={status.tone}>{status.text}</Badge>} />
      {/* what's free and what was planned, one at each end of the bar */}
      <div className="flex items-end justify-between gap-4">
        <div className="@container min-w-0 flex-1">
          <p className="text-sm font-medium text-ink-2">{headline.label}</p>
          <AnimatedNumber
            smallCents
            value={headline.value}
            format={f.amount}
            style={{ fontSize: fitFont(f.amount(headline.value), "1.875rem") }}
            className={cn("mt-0.5 block whitespace-nowrap font-semibold leading-tight tracking-tight", compare && left < 0 ? "text-bad" : "text-ink")}
          />
        </div>
        {compare && (
          <div className="shrink-0 pb-1 text-right">
            <p className="text-xs text-ink-3">{t("budget.vs.planned")}</p>
            <p className="tabular mt-0.5 text-base font-medium text-ink-2">{f.amount(planned)}</p>
          </div>
        )}
      </div>
      {!(planned > 0) && <p className="mt-1 text-[13px] text-ink-3">{t("budget.vs.noPlan", { month })}</p>}

      {compare && (
        <div className={cn("relative mt-4", expected !== null && "mb-7")}>
          <Progress value={spent / planned} tone={tone} className="h-2.5" />
          {bills > 0 && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
              <span className="absolute inset-y-0" style={{ left: `${at(spent)}%`, width: `${Math.max(0, at(spent + bills) - at(spent))}%`, ...BILL_STRIPES }} />
            </div>
          )}
          {expected !== null && (
            <span title={t("budget.vs.todayMarker")} className="absolute -bottom-1 -top-1 w-0.5 -translate-x-1/2 rounded-full bg-ink/80" style={{ left: `${at(expected)}%` }}>
              {/* kept inside the card when the mark is near an end */}
              <span
                className={cn("absolute top-full mt-0.5 text-[11px] leading-4 text-ink-3", at(expected) < 8 ? "left-0" : at(expected) > 92 ? "right-0" : "left-1/2 -translate-x-1/2")}
              >
                {t("budget.vs.today")}
              </span>
            </span>
          )}
        </div>
      )}

      <ul className="mt-4 grid gap-x-10 *:border-t *:border-line @[44rem]:grid-cols-2">
        {compare && (
          <FactLine
            icon={
              <FactIcon tone={tone}>
                <Receipt />
              </FactIcon>
            }
            label={t("budget.vs.spent")}
            note={`${t("budget.vs.ofPlan", { pct: f.pct(spent / planned) })}${unplanned > 0 ? ` · ${t("budget.vs.noLimit", { amount: f.amount(unplanned) })}` : ""}`}
            value={f.amount(spent)}
          />
        )}
        {bills > 0 && (
          <FactLine
            icon={
              // hatched like its part of the bar, fainter so the icon reads
              <FactIcon tone="gold" style={{ background: "repeating-linear-gradient(135deg, #d9b45f3d 0 3px, #d9b45f14 3px 6px)" }}>
                <CalendarClock className="text-gold-bright" />
              </FactIcon>
            }
            label={t("budget.vs.bills")}
            note={`${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2}` : ""}`}
            value={f.amount(bills)}
          />
        )}
        {expected !== null && (
          <FactLine
            icon={
              <FactIcon>
                <Gauge />
              </FactIcon>
            }
            label={t("budget.vs.pace")}
            note={t("budget.vs.paceNote", { expected: f.amount(expected) })}
            value={t(pace >= 0 ? "budget.vs.paceUnder" : "budget.vs.paceOver", { amount: f.amount(Math.abs(pace)) })}
            valueClassName={pace >= 0 ? "text-good" : "text-warn"}
          />
        )}
        {extra > 0 && (
          <FactLine
            icon={
              <FactIcon tone="extra">
                <Gift />
              </FactIcon>
            }
            label={t("dash.extra")}
            note={
              cover.used > 0 && cover.saved > 0
                ? t("budget.vs.extraSplit", { covers: f.amount(cover.used), saved: f.amount(cover.saved) })
                : cover.used > 0
                  ? t("budget.vs.extraAllCovers")
                  : t("budget.vs.extraAllSaved")
            }
            value={`+${f.amount(extra)}`}
            valueClassName="text-extra"
          />
        )}
        {s.isPast && net + extra > 0 && (
          <FactLine
            icon={
              <FactIcon tone="gold">
                <PiggyBank />
              </FactIcon>
            }
            label={t("in.split.saved")}
            note={planned > 0 ? t("budget.vs.savedNote", { planned: f.amount(round2(net - planned)) }) : undefined}
            value={f.amount(saved)}
            valueClassName={saved < 0 ? "text-bad" : "text-gold-bright"}
          />
        )}
      </ul>
      {s.isPast && s.count > 0 && (
        <button onClick={() => openReview(s.month)} className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-gold hover:underline">
          <ClipboardCheck className="h-4 w-4" /> {t("review.openFull")}
        </button>
      )}
    </Card>
  );
}

function Subscriptions({ ds, month }: { ds: Dataset; month: string }) {
  const { t, f } = useI18n();
  const open = useUi((s) => s.openSubscription);
  // this month's charge of each one, logged or not — ticked off right here
  const charges = useMemo(() => monthCharges(ds, month), [ds, month]);
  const totals = subscriptionTotals(ds.subscriptions);
  const order: Record<Subscription["status"], number> = { trial: 0, active: 1, paused: 2, cancelled: 3 };
  const sorted = [...ds.subscriptions].sort((a, b) => order[a.status] - order[b.status] || monthlyCost(b) - monthlyCost(a));
  const groups = SUB_KINDS.map((kind) => ({ kind, items: sorted.filter((s) => s.kind === kind) })).filter((g) => g.items.length);
  const cats = new Map(ds.categories.map((c) => [c.name, c]));
  const perMonth = (n: number) => t("budget.subs.perMonth", { amount: f.money(n) });

  return (
    <Card>
      <CardHeader
        title={t("budget.subs.title")}
        subtitle={t("budget.subs.subtitle")}
        action={
          <Button size="sm" variant="outline" onClick={() => open()}>
            <Plus className="h-4 w-4" /> {t("budget.subs.add")}
          </Button>
        }
      />
      <div className="mb-5 grid gap-2 sm:grid-cols-3 sm:gap-3">
        {[
          { label: `${t("budget.subs.active")} · ${t("budget.subs.monthly")}`, value: totals.activeMonthly, cls: "text-ink" },
          { label: `${t("budget.subs.active")} · ${t("budget.subs.yearly")}`, value: totals.activeYearly, cls: "text-gold-bright" },
          {
            // the part that's easiest to cut
            label: `${t("budget.subs.group.subscription")} · ${t("budget.subs.monthly")}`,
            value: totals.subscriptionsMonthly,
            cls: "text-ink",
            note: totals.trialCount ? t("budget.subs.trialExtra", { amount: f.money(totals.trialMonthly) }) : undefined,
          },
        ].map((k) => (
          <div key={k.label} className="flex items-baseline justify-between gap-3 rounded-xl border border-line bg-surface-2/50 px-3 py-2.5 sm:block sm:p-3">
            <p className="text-xs text-ink-3 sm:text-[11px]">{k.label}</p>
            <span className="text-right sm:text-left">
              <AnimatedNumber smallCents value={k.value} format={f.money} className={cn("block whitespace-nowrap text-lg font-semibold sm:mt-1", k.cls)} />
              {k.note && <span className="block text-[11px] text-warn">{k.note}</span>}
            </span>
          </div>
        ))}
      </div>
      {groups.length === 0 ? (
        <EmptyState icon={<Repeat className="h-6 w-6" />} title={t("budget.subs.empty")} />
      ) : (
        <div className="-mx-2 space-y-3">
          {groups.map((g) => (
            <section key={g.kind}>
              {/* headed only when both kinds are there */}
              {groups.length > 1 && (
                <h3 className="flex items-baseline justify-between px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-ink-3">
                  <span>{t(`budget.subs.group.${g.kind}`)}</span>
                  <span className="tabular normal-case tracking-normal">{perMonth(g.kind === "bill" ? totals.billsMonthly : totals.subscriptionsMonthly)}</span>
                </h3>
              )}
              <ul className="space-y-0.5">
                {g.items.map((s, i) => {
                  const c = cats.get(s.category);
                  const tone = s.status === "trial" ? "warn" : "neutral";
                  const charge = charges.get(s.id);
                  return (
                    <motion.li key={s.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className="flex items-center gap-1 pr-2">
                      <button
                        onClick={() => open(s)}
                        className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-white/[0.04]", s.status === "cancelled" && "opacity-50")}
                      >
                        <CategoryIcon icon={c?.icon ?? "Repeat"} color={c?.color ?? "#6f7fe0"} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm text-ink">{s.name}</span>
                            {/* active is the norm; only the exceptions get a badge */}
                            {s.status !== "active" && <Badge tone={tone}>{t(`status.${s.status}`)}</Badge>}
                          </span>
                          <span className="block truncate text-[11px] text-ink-3">
                            {t(`cycle.${s.cycle}`)}
                            {s.billingDay && s.cycle === "monthly" ? ` · ${t("budget.subs.dayN", { day: s.billingDay })}` : ""}
                            {s.cycle !== "monthly" && s.nextCharge ? ` · ${t("budget.subs.nextCharge")} ${f.dateShort(s.nextCharge)}` : ""}
                            {s.status === "trial" && s.trialEnd ? ` · ${t("budget.subs.trialEnd")} ${f.dateShort(s.trialEnd)}` : ""}
                            {s.kind === "subscription" && s.worthIt !== "yes" ? ` · ${t("budget.subs.worth")} ${t(`worth.${s.worthIt}`)}` : ""}
                            {charge?.paid && <span className="text-good"> · {t("bills.loggedOn", { date: f.dateShort(charge.paid.date) })}</span>}
                          </span>
                        </span>
                        <span className="text-right">
                          <span className="tabular block text-sm font-medium text-ink">{f.money(s.amount)}</span>
                          {s.cycle !== "monthly" && <span className="tabular block text-[11px] text-ink-3">{perMonth(monthlyCost(s))}</span>}
                        </span>
                      </button>
                      {/* nothing to tick when it isn't charged this month (paused, yearly, no billing day…) */}
                      {charge ? <BillCheck ds={ds} charge={charge} /> : <span aria-hidden className="w-8 shrink-0" />}
                    </motion.li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Card>
  );
}
