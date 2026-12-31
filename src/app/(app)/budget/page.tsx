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
import { OTHER_COLOR } from "@/lib/defaults";
import { categoryPace, coverOverspending, effectiveBudget, effectiveIncome, expectedPace, moneyInFor, monthLimits, paidByExtra, suggestBudget, summarizeMonth } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { extraSources } from "@/lib/money-goes";
import { EVERY_MONTH, everyMonthFrom, laterPlan, limitsToKeep, ONWARDS } from "@/lib/plan-months";
import type { Category, Dataset } from "@/lib/types";
import { useUi, useView } from "@/lib/ui-store";
import { stashDraft, useStashedDraft, useUnsavedChanges } from "@/lib/unsaved";
import { useLinkParams } from "@/lib/use-link-params";
import { useMediaQuery } from "@/lib/use-media";
import { addMonths, amountText, currentMonth, parseAmount, round2, sum, todayISO } from "@/lib/utils";

/** The month as it goes, or the plan behind it */
type Side = "month" | "plan";

const str = (n: number) => (n ? amountText(n) : "");

/** Where a plan for every month is saved from `month`: the limits and the income each start where there's one before them to keep (plan-months.ts) */
function savedFor(ds: Dataset, month: string) {
  const limits = everyMonthFrom(ds.budgets, month, (b) => b.amount > 0);
  const income = everyMonthFrom(ds.incomes, month, (i) => i.net > 0 || i.gross > 0);
  return { limits, income, goesOn: limits !== EVERY_MONTH || income !== EVERY_MONTH };
}

/** The categories, and the ones since removed that the month's plan still had a limit for: without them it wouldn't add up */
function plannedCategories(ds: Dataset, month: string): Category[] {
  const named = new Set([...Object.keys(effectiveBudget(ds.budgets, month).lines), ...Object.keys(monthLimits(ds, month).given)]);
  const gone = [...named].filter((name) => !ds.categories.some((c) => c.name === name));
  return [...ds.categories, ...gone.map((name, i) => ({ name, color: OTHER_COLOR, icon: "Package", order: ds.categories.length + i, subcategories: [], archived: true, formerly: [], subsFormerly: {} }))];
}

function draftFor(ds: Dataset, month: string): Draft {
  const { lines, isOverride } = effectiveBudget(ds.budgets, month);
  const income = effectiveIncome(ds.incomes, month);
  const hasIncomeOverride = ds.incomes.some((i) => i.month === month);
  return {
    // a finished month is only corrected by itself, unless it's asked for more: what came after went by its own plan
    scope: isOverride || hasIncomeOverride || (month < currentMonth() && savedFor(ds, month).goesOn) ? "month" : "default",
    gross: str(income.gross),
    net: str(income.net),
    payday: ds.settings.payday,
    lines: Object.fromEntries(plannedCategories(ds, month).map((c) => [c.name, str(lines[c.name] ?? 0)])),
  };
}

/** Down to the commitments, or to a bill (the dashboard's links), which lights up: they're in a card that's drawn once it's near the screen. */
function showLinked(hash: string, tries = 40) {
  const bill = hash.startsWith("#bill-") ? decodeURIComponent(hash.slice(6)) : null;
  if (hash !== "#plans" && bill === null) return;
  // after the page itself was put at its top (template.tsx)
  requestAnimationFrame(() => {
    const all = document.getElementById("recurring");
    const el = bill === null ? document.getElementById("plans") : [...(all?.querySelectorAll<HTMLElement>("[data-home]") ?? [])].find((x) => x.dataset.home === bill);
    if (el) el.scrollIntoView({ block: bill === null ? "start" : "center" });
    else {
      all?.scrollIntoView({ block: "start" });
      if (tries > 0) setTimeout(() => showLinked(hash, tries - 1), 50);
    }
    if (el && bill !== null) {
      el.dataset.found = "";
      el.addEventListener("animationend", (e) => e.animationName === "found" && delete el.dataset.found);
    }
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
    showLinked(window.location.hash);
  });
  // the save bar's place, outside what changes from side to side: it stays where it is
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const turn = (to: Side) => {
    setSide(to);
    // the other side starts at its top
    window.scrollTo({ top: 0 });
  };
  // Remount the editor when the month or the underlying data changes.
  const version = `${month}|${JSON.stringify(ds.budgets)}|${JSON.stringify(ds.incomes)}|${ds.categories.length}|${ds.settings.payday}`;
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

  const known = plannedCategories(ds, month);
  // one that was hidden or removed is still here while the month has a limit for it, or money in that was for it
  const categories = known.filter((c) => !c.archived || parseAmount(draft.lines[c.name]) > 0 || summary.given[c.name] > 0);
  // biggest spending first (ties keep the category order); spending doesn't change while limits are typed, so rows stay put
  const inOrder = (list: Category[]) => (order === "spent" ? [...list].sort((a, b) => (spentBy.get(b.name) ?? 0) - (spentBy.get(a.name) ?? 0)) : list);

  // On the plan, a hidden one with a limit keeps its line while that's typed over: erased first, it would be gone from
  // under the cursor.
  const limited = known.filter((c) => c.archived && parseAmount(draft.lines[c.name]) > 0).map((c) => c.name);
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set(limited));
  if (limited.some((name) => !kept.has(name))) setKept(new Set([...kept, ...limited]));
  const onTicket = known.filter((c) => !c.archived || kept.has(c.name));

  // everything below follows the plan as it's being typed, saved or not
  const limits = Object.fromEntries(categories.map((c) => [c.name, parseAmount(draft.lines[c.name])]));
  const net = parseAmount(draft.net);
  // what installments and loans take this month is planned already: it counts without being typed in
  const planned = round2(sum(Object.values(limits), (n) => n) + summary.commitments.planned);
  // what the month's money in was said to go to is room in those categories, this month; the rest of it covers what
  // went over, the biggest first
  const given = Object.values(limits).some((n) => n > 0) ? summary.given : {};
  const room = Object.fromEntries(categories.map((c) => [c.name, round2(limits[c.name] + (given[c.name] ?? 0))]));
  const overOf = (by: Record<string, number>, name: string) => round2((spentBy.get(name) ?? 0) - by[name]);
  const cover = coverOverspending(categories.filter((c) => room[c.name] > 0).map((c) => ({ name: c.name, over: overOf(room, c.name) })), summary.pool, summary.kept);
  // what extra money adds to the plan: what it paid for was never over it
  const fromExtra = round2(sum(categories, (c) => given[c.name] ?? 0) + cover.used);
  const sources = extraSources(moneyInFor(ds.moneyIn, month), given, cover.covered);
  // on the plan, which has the usual limits, both paid for what's past them
  const paidFor = new Map(categories.map((c) => [c.name, round2((cover.covered.get(c.name) ?? 0) + Math.min(given[c.name] ?? 0, Math.max(0, overOf(limits, c.name))))]));

  const { isOverride } = effectiveBudget(ds.budgets, month);
  const hasIncomeOverride = ds.incomes.some((i) => i.month === month);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const everyMonth = savedFor(ds, month);
  // the soonest plan already made for later, of either
  const later = [laterPlan(ds.budgets, month), laterPlan(ds.incomes, month)].filter((m) => m !== null).sort()[0] ?? null;

  // typed for this month only: what the next ones count on, when that's another amount
  const goesOn = effectiveIncome(ds.incomes.filter((i) => i.month === EVERY_MONTH || ONWARDS.test(i.month)), month).net;
  const incomeAfter = draft.scope === "month" && month >= currentMonth() && net > 0 && Math.abs(net - goesOn) >= 0.005 ? goesOn : null;

  const save = () => {
    const only = draft.scope === "month";
    // the limits are this month's only, the income goes on: this month's own would stand before it
    const keeps = only && incomeAfter !== null && !!draft.keepIncome;
    const target = only ? month : everyMonth.limits;
    const lines = limitsToKeep(target, known.map((c) => ({ month: target, category: c.name, amount: round2(parseAmount(draft.lines[c.name])) })));
    const onFailure = () => stashDraft(draftId, draft);
    if (draft.payday !== initial.payday) mutate.mutate({ op: "saveSettings", settings: { ...ds.settings, payday: draft.payday } }, { onFailure });
    // when pay comes in isn't part of any month's plan: changed on its own, there's no plan to save
    if (JSON.stringify({ ...draft, payday: "" }) === JSON.stringify({ ...initial, payday: "" })) {
      toast.success(t("budget.saved"));
      return;
    }
    mutate.mutate({ op: "saveBudget", month: target, lines, income: { month: only && !keeps ? month : everyMonth.income, gross: round2(parseAmount(draft.gross)), net: round2(net), note: "" }, ...(keeps && { clearIncome: true }) }, { onFailure });
    // Saving to "every month" drops this month's own plan, so that one actually applies here.
    if (!only && (isOverride || hasIncomeOverride)) {
      mutate.mutate({ op: "saveBudget", month, lines: [], income: null, clearIncome: true }, { onFailure });
    }
    toast.success(t("budget.saved"));
  };
  const reset = () => {
    setDraft(initial);
    setKept(new Set());
  };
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
              categories={inOrder(onTicket)}
              spentBy={spentBy}
              billsBy={billsBy}
              committedBy={committedBy}
              covered={paidFor}
              usual={usual}
              planned={planned}
              commitments={summary.commitments.planned}
              order={order}
              setOrder={setOrder}
              custom={isOverride || hasIncomeOverride}
              goesOn={everyMonth.goesOn}
              replaced={!dirty ? null : draft.scope === "default" ? later : incomeAfter !== null && draft.keepIncome ? laterPlan(ds.incomes, month) : null}
              incomeAfter={incomeAfter}
              dirty={dirty}
              onUseDefault={() => {
                mutate.mutate({ op: "saveBudget", month, lines: [], income: null, clearIncome: true });
                toast.success(t("budget.saved"));
              }}
              // a hidden one was put away: it keeps the limit it has, and doesn't get one
              onSuggest={() => setDraft((d) => ({ ...d, lines: Object.fromEntries(ds.categories.map((c) => [c.name, c.archived ? (d.lines[c.name] ?? "") : str(usual[c.name] ?? 0)])) }))}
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
    limits: room,
    spent: spentBy,
    committed,
    covered: cover.covered,
    planned: round2(planned + fromExtra),
    pace: summary.isCurrent ? categoryPace(ds, month, room, summary.elapsed, today) : undefined,
    warnAt: ds.settings.warnAt || 0.85,
  });
  const hasPlan = rows.look.length + rows.fine.length > 0;
  return (
    <>
      <Stagger key="month">
        <MonthHead
          s={summary}
          planned={round2(planned + fromExtra)}
          fromExtra={fromExtra}
          paid={paidByExtra(categories.map((c) => ({ name: c.name, own: spentBy.get(c.name) ?? 0 })), given, cover.covered)}
          given={given}
          net={net}
          unplanned={round2(sum(rows.open, (r) => r.spent))}
          committed={committed}
          extra={summary.extra}
          cover={cover}
          paceByDay={expectedPace(ds, month, Object.fromEntries(categories.map((c) => [c.name, round2(room[c.name] + (cover.covered.get(c.name) ?? 0))])))}
          onPlan={() => onSide("plan")}
        />
        {/* with no limits at all, the card above already offers to make a plan */}
        <CategoryBars
          ds={ds}
          month={month}
          rows={hasPlan ? rows : { ...rows, empty: [] }}
          given={given}
          committedBy={committedBy}
          sources={sources}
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
