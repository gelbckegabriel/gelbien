"use client";

import { CalendarDays, SlidersHorizontal } from "lucide-react";
import { Suspense, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { CategoryBars } from "@/components/budget/category-bars";
import { MonthHead } from "@/components/budget/month-head";
import { PlanTicket, type Draft } from "@/components/budget/plan-ticket";
import { Recurring } from "@/components/budget/recurring";
import { useSkippedBills } from "@/components/dashboard/bills";
import { CoinSwitch, LILAC } from "@/components/entry-switch";
import { PageGate } from "@/components/shell/page-gate";
import { slideOver } from "@/components/slide-over";
import { Section, Stagger } from "@/components/ui/card";
import { Deferred } from "@/components/ui/deferred";
import { SaveBar } from "@/components/ui/save-bar";
import { committedBills } from "@/lib/bills";
import { BRAND } from "@/lib/brand";
import { budgetRows } from "@/lib/budget-view";
import { useDataset, useMutate } from "@/lib/data/hooks";
import { categoryPace, coverOverspending, effectiveBudget, effectiveIncome, expectedPace, moneyInFor, suggestBudget, summarizeMonth } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import type { Dataset } from "@/lib/types";
import { useUi, useView } from "@/lib/ui-store";
import { stashDraft, useStashedDraft, useUnsavedChanges } from "@/lib/unsaved";
import { useLinkParams } from "@/lib/use-link-params";
import { useMediaQuery } from "@/lib/use-media";
import { addMonths, currentMonth, parseAmount, round2, sum, todayISO } from "@/lib/utils";

/** The month as it goes, or the plan behind it */
type Side = "month" | "plan";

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

/** Down to the commitments (the dashboard's link): they're at the end of a card that's drawn once it's near the screen. */
function showCommitments(tries = 40) {
  // after the page itself was put at its top (template.tsx)
  requestAnimationFrame(() => {
    const el = document.getElementById("plans");
    (el ?? document.getElementById("recurring"))?.scrollIntoView({ block: "start" });
    if (!el && tries > 0) setTimeout(() => showCommitments(tries - 1), 50);
  });
}

export default function BudgetPage() {
  return (
    <PageGate>
      <Suspense>
        <Budget />
      </Suspense>
    </PageGate>
  );
}

function Budget() {
  const { t, f } = useI18n();
  const ds = useDataset().data as Dataset;
  const month = useUi((s) => s.month);
  // nothing planned yet: that's where to start
  const [side, setSide] = useState<Side>(() => (Object.values(effectiveBudget(ds.budgets, month).lines).some((n) => n > 0) ? "month" : "plan"));
  // /budget?side=plan ("set a budget", the month review) or side=month (the dashboard's bills) opens on that side
  useLinkParams((params) => {
    const linked = params.get("side");
    if (linked === "plan" || linked === "month") setSide(linked);
    if (window.location.hash === "#plans") showCommitments();
  });
  // the save bar's place, outside what changes from side to side: it stays where it is
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const turn = (to: Side) => {
    setSide(to);
    // the other side starts at its top
    window.scrollTo({ top: 0 });
  };
  // Remount the editor when the month or the underlying data changes.
  const version = `${month}|${JSON.stringify(ds.budgets)}|${JSON.stringify(ds.incomes)}|${ds.categories.length}`;
  return (
    <>
      <div className="mb-5 grid items-center gap-y-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">{t("budget.title")}</h1>
        <div className="mx-auto w-full max-w-80 lg:w-80">
          <CoinSwitch
            label={t("budget.side.label")}
            value={side}
            onChange={turn}
            sides={[
              { value: "month", label: month === currentMonth() ? t("month.thisMonth") : f.monthName(month), icon: CalendarDays, color: BRAND.gold },
              { value: "plan", label: t("budget.side.plan"), icon: SlidersHorizontal, color: LILAC },
            ]}
          />
        </div>
      </div>
      {/* what the coin changes. It outlives the editor, which a save remounts as it changes. */}
      <div className="relative isolate">
        <div data-sides data-by-month>
          <BudgetEditor key={version} ds={ds} month={month} side={side} onSide={(to) => slideOver(() => turn(to), to === "plan" ? 1 : -1)} bar={bar} />
        </div>
      </div>
      <div ref={setBar} />
    </>
  );
}

function BudgetEditor({ ds, month, side, onSide, bar }: { ds: Dataset; month: string; side: Side; onSide: (side: Side) => void; /** where the save bar goes */ bar: HTMLElement | null }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const initial = useMemo(() => draftFor(ds, month), [ds, month]);
  const draftId = `budget:${month}`;
  const [draft, setDraft] = useStashedDraft<Draft>(draftId, () => initial);
  const [order, setOrder] = useView("budget.limits", "spent", ["spent", "category"] as const);
  // the plan's own save is beside it from here up; below, it's in the bar at the bottom
  const wide = useMediaQuery("(min-width: 1024px)");

  const today = todayISO();
  const summary = useMemo(() => summarizeMonth(ds, month), [ds, month]);
  // against each limit: without installments and loans, which are the Commitments'
  const spentBy = useMemo(() => new Map(summary.byCategory.map((c) => [c.name, c.own])), [summary]);
  const committedBy = useMemo(() => new Map(summary.byCategory.map((c) => [c.name, c.committed])), [summary]);
  const skipped = useSkippedBills();
  const committed = useMemo(() => committedBills(ds, month, today, skipped), [ds, month, today, skipped]);
  const billsBy = useMemo(() => {
    const by = new Map<string, number>();
    for (const c of committed) if (!c.plan) by.set(c.sub.category, round2((by.get(c.sub.category) ?? 0) + c.sub.amount));
    return by;
  }, [committed]);
  const usual = useMemo(() => suggestBudget(ds, month), [ds, month]);

  const categories = ds.categories.filter((c) => !c.archived || parseAmount(draft.lines[c.name]) > 0);
  // biggest spending first (ties keep the category order); spending doesn't change while limits are typed, so rows stay put
  const ordered = order === "spent" ? [...categories].sort((a, b) => (spentBy.get(b.name) ?? 0) - (spentBy.get(a.name) ?? 0)) : categories;

  // everything below follows the plan as it's being typed, saved or not
  const limits = Object.fromEntries(categories.map((c) => [c.name, parseAmount(draft.lines[c.name])]));
  const net = parseAmount(draft.net);
  // what installments and loans take this month is planned already: it counts without being typed in
  const planned = round2(sum(Object.values(limits), (n) => n) + summary.commitments.planned);
  // the month's money in covers what went over, the biggest first
  const cover = coverOverspending(
    categories.filter((c) => limits[c.name] > 0).map((c) => ({ name: c.name, over: round2((spentBy.get(c.name) ?? 0) - limits[c.name]) })),
    summary.extra,
  );

  const { isOverride } = effectiveBudget(ds.budgets, month);
  const hasIncomeOverride = ds.incomes.some((i) => i.month === month);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);

  const save = () => {
    const target = draft.scope === "month" ? month : "default";
    const lines = ds.categories
      .map((c) => ({ month: target, category: c.name, amount: round2(parseAmount(draft.lines[c.name])) }))
      .filter((l) => l.amount > 0);
    const onFailure = () => stashDraft(draftId, draft);
    mutate.mutate({ op: "saveBudget", month: target, lines, income: { month: target, gross: round2(parseAmount(draft.gross)), net: round2(net), note: "" } }, { onFailure });
    // Saving to "every month" drops this month's overrides so the default actually applies here.
    if (draft.scope === "default" && (isOverride || hasIncomeOverride)) {
      mutate.mutate({ op: "saveBudget", month, lines: [], income: null, clearIncome: true }, { onFailure });
    }
    toast.success(t("budget.saved"));
  };
  const reset = () => setDraft(initial);
  useUnsavedChanges(dirty, { save, discard: reset, monthScoped: true });

  // saved from the plan: the coin turns back to the month
  const saveAndTurn = () => {
    save();
    onSide("month");
  };

  const left = round2(net - planned);
  const onPlan = side === "plan";
  const saveBar =
    bar &&
    createPortal(
      <SaveBar
        show={dirty && !(onPlan && wide)}
        label={
          onPlan && net > 0 ? (
            <>
              <span className="block text-xs text-ink-3">{t(left < 0 ? "budget.plan.more" : "budget.plan.left")}</span>
              <span className={left < 0 ? "tabular block text-lg font-semibold leading-tight tracking-tight text-bad" : "tabular block text-lg font-semibold leading-tight tracking-tight text-gold-bright"}>{f.amount(Math.abs(left))}</span>
            </>
          ) : (
            t("budget.unsaved")
          )
        }
        onSave={onPlan ? saveAndTurn : save}
        onReset={reset}
      />,
      bar,
    );

  if (onPlan) {
    return (
      <>
        <Stagger key="plan">
          <Section title={t("budget.plan.title")} note={t("budget.plan.note")}>
            <PlanTicket
              ds={ds}
              month={month}
              draft={draft}
              setDraft={setDraft}
              categories={ordered}
              spentBy={spentBy}
              billsBy={billsBy}
              committedBy={committedBy}
              covered={cover.covered}
              usual={usual}
              planned={planned}
              commitments={summary.commitments.planned}
              order={order}
              setOrder={setOrder}
              custom={isOverride || hasIncomeOverride}
              dirty={dirty}
              onUseDefault={() => {
                mutate.mutate({ op: "saveBudget", month, lines: [], income: null, clearIncome: true });
                toast.success(t("budget.saved"));
              }}
              onSuggest={() => setDraft((d) => ({ ...d, lines: Object.fromEntries(ds.categories.map((c) => [c.name, str(usual[c.name] ?? 0)])) }))}
              onCopy={() => {
                const prev = draftFor(ds, addMonths(month, -1));
                setDraft((d) => ({ ...d, gross: prev.gross, net: prev.net, lines: prev.lines }));
              }}
              onSave={saveAndTurn}
              onReset={reset}
            />
          </Section>
        </Stagger>
        {saveBar}
      </>
    );
  }

  const rows = budgetRows({
    categories,
    limits,
    spent: spentBy,
    committed,
    covered: cover.covered,
    planned,
    pace: summary.isCurrent ? categoryPace(ds, month, limits, summary.elapsed, today) : undefined,
    warnAt: ds.settings.warnAt || 0.85,
  });
  const hasPlan = rows.look.length + rows.fine.length > 0;
  return (
    <>
      <Stagger key="month">
        <MonthHead
          s={summary}
          planned={planned}
          net={net}
          unplanned={round2(sum(rows.open, (r) => r.spent))}
          committed={committed}
          extra={summary.extra}
          cover={cover}
          paceByDay={expectedPace(ds, month, limits)}
          onPlan={() => onSide("plan")}
        />
        {/* with no limits at all, the card above already offers to make a plan */}
        <CategoryBars
          ds={ds}
          month={month}
          rows={hasPlan ? rows : { ...rows, empty: [] }}
          committedBy={committedBy}
          sources={moneyInFor(ds.moneyIn, month).map((m) => m.description || m.from || t(`in.kind.${m.kind}`))}
          income={net}
          past={summary.isPast}
          onPlan={() => onSide("plan")}
        />
        {/* under the month: drawn once the page is up (see Deferred) */}
        <div id="recurring" className="mt-10 scroll-mt-20 sm:mt-12">
          <Deferred estimate={760}>
            <Recurring ds={ds} month={month} />
          </Deferred>
        </div>
      </Stagger>
      {saveBar}
    </>
  );
}
