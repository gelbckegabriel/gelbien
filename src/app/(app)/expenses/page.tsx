"use client";

import { Search } from "lucide-react";
import { Suspense, useDeferredValue, useMemo, useRef, useState } from "react";
import { Agenda, dayId } from "@/components/expenses/agenda";
import { DayStrip, YearStrip } from "@/components/expenses/day-strip";
import { ExportButton } from "@/components/expenses/export";
import { FilterBar, FilterPanel, SearchBox, type FilterProps } from "@/components/expenses/filters";
import { EXTRA } from "@/components/charts/kit";
import { PageGate } from "@/components/shell/page-gate";
import { Button } from "@/components/ui/button";
import { AnimatedNumber, EmptyState, fitFont } from "@/components/ui/misc";
import { atOnce, gatherPage, slideMonth } from "@/components/slide-over";
import { useDataset } from "@/lib/data/hooks";
import { countPicked, dailyTotals, expenseList, isYear, listedMoneyIn, MONEY_IN, moneyInChoice, monthlyTotals, NOTHING_PICKED, onlyMoneyIn, scopeOf, togglePicked, type Picked } from "@/lib/expense-list";
import { useI18n } from "@/lib/i18n";
import type { Dataset, MoneyIn } from "@/lib/types";
import { useExpenseScope, useUi, useView } from "@/lib/ui-store";
import { useLinkParams } from "@/lib/use-link-params";
import { useMediaQuery } from "@/lib/use-media";
import { addMonths, cn, newestFirst, normalize, round2, sum } from "@/lib/utils";

const PAGE = 120;

export default function ExpensesPage() {
  return (
    <PageGate>
      <Suspense>
        <Expenses />
      </Suspense>
    </PageGate>
  );
}

/** The part of the page with what's listed: the filters beside it aren't in it */
const LISTED = "[data-listed]";
/** Phones: how long the filters take to be out of the way, in ms. The list changes once it can be seen to. */
const PANEL_LEAVES = 170;

/** The largest first; by date they go in their day as they are */
const inOrder = (ins: MoneyIn[], byAmount: boolean) => (byAmount ? [...ins].sort((a, b) => b.amount - a.amount) : ins);

function Expenses() {
  const ds = useDataset().data as Dataset;
  const month = useUi((s) => s.month);
  const openExpense = useUi((s) => s.openExpense);
  const { t, f } = useI18n();
  // the month, a whole year, or all time: chosen in the month picker at the top
  const [scope, setScope] = useExpenseScope();
  const allTime = scope === "all";
  const year = isYear(scope) ? scope : null;
  const period = useMemo(() => scopeOf(scope, month), [scope, month]);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Picked>(NOTHING_PICKED);
  const [sort, setSort] = useView("expenses.sort", "date", ["date", "amount"] as const);
  const [limit, setLimit] = useState(PAGE);
  // Phones: what the list keeps showing behind the filters while they're open. It changes once, as they close.
  const [behind, setBehind] = useState<{ picked: Picked; sort: typeof sort } | null>(null);
  const leaving = useRef(0);
  const q = useDeferredValue(normalize(query));
  const filtered = countPicked(picked) > 0 || query !== "";
  // computers have the room for the filters beside the list
  const wide = useMediaQuery("(min-width: 1024px)");

  /** With other filters what's listed is another list: it gathers out of the one there was, from its top */
  const show = (change: () => void) =>
    gatherPage(() => {
      change();
      window.scrollTo(0, 0);
    }, 1, LISTED);
  const refilter = (change: () => void) => (behind ? change() : show(change));
  const clearFilters = () =>
    refilter(() => {
      setQuery("");
      setPicked(NOTHING_PICKED);
    });
  // /expenses?category=… (from the budget page) opens with just that filter; ?q=… with just that search (a
  // merchant on the dashboard). Either is about the month it was clicked in.
  useLinkParams((params) => {
    const linked = params.get("category") ?? "";
    setQuery(params.get("q") ?? "");
    setPicked({ ...NOTHING_PICKED, categories: ds.categories.some((c) => c.name === linked) ? [linked] : [] });
    setScope("month");
    setLimit(PAGE);
  });

  // the Expenses tab tapped again, on this page: back to everything
  const again = useUi((s) => s.again);
  const [tappedAgain, setTappedAgain] = useState(again.n);
  if (tappedAgain !== again.n) {
    setTappedAgain(again.n);
    if (again.href === "/expenses") {
      setQuery("");
      setPicked(NOTHING_PICKED);
      setLimit(PAGE);
    }
  }

  const looks = useMemo(() => new Map(ds.categories.map((c) => [c.name, c])), [ds.categories]);
  const list = useMemo(
    () => expenseList(ds.transactions, { ...period, q, ...picked }),
    [ds.transactions, period, q, picked],
  );
  const rows = useMemo(() => [...list.rows].sort(sort === "amount" ? (a, b) => b.amount - a.amount : newestFirst), [list.rows, sort]);
  // Money in (gifts, side jobs…) shows in its day, in its own colour, and never counts in the totals of spending.
  const ins = useMemo(
    () => inOrder(listedMoneyIn(ds.moneyIn, { ...period, q, ...picked }, (m) => t(`in.kind.${m.kind}`)), sort === "amount"),
    [ds.moneyIn, period, picked, q, sort, t],
  );
  const shown = useMemo(() => {
    if (!behind) return { rows, ins, picked, byAmount: sort === "amount" };
    const was = { ...period, q, ...behind.picked };
    const byAmount = behind.sort === "amount";
    return {
      rows: [...expenseList(ds.transactions, was).rows].sort(byAmount ? (a, b) => b.amount - a.amount : newestFirst),
      ins: inOrder(listedMoneyIn(ds.moneyIn, was, (m) => t(`in.kind.${m.kind}`)), byAmount),
      picked: behind.picked,
      byAmount,
    };
  }, [behind, rows, ins, picked, sort, period, q, ds.transactions, ds.moneyIn, t]);
  const inOnly = onlyMoneyIn(picked);
  // the strip is gold, or the category's colour while it's the only one picked; with only money in, it's about that
  const drawn = onlyMoneyIn(shown.picked) ? shown.ins : shown.rows;
  const spentOn = shown.picked.categories.filter((c) => c !== MONEY_IN);
  const tint = drawn === shown.ins ? EXTRA : spentOn.length === 1 ? looks.get(spentOn[0])?.color : undefined;
  const totals = useMemo(() => (allTime ? [] : year ? monthlyTotals(drawn, year) : dailyTotals(drawn, month)), [allTime, year, drawn, month]);

  const goToDay = (date: string) => {
    if (![...shown.rows, ...shown.ins].some((x) => x.date === date)) return;
    // it may still be waiting behind "show more"
    atOnce(() => setLimit((l) => Math.max(l, shown.rows.length)));
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(dayId(date))?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  };
  /** From the year, one of its months: the same as picking it in the calendar */
  const openMonth = (m: string) =>
    gatherPage(() => {
      useUi.getState().setMonth(m);
      setScope("month");
    });

  const summary = (
    <Summary
      total={round2(sum(rows, (r) => r.amount))}
      count={rows.length}
      of={filtered ? list.all : null}
      entries={inOnly ? ins.length : null}
      moneyIn={round2(sum(ins, (m) => m.amount))}
      onClear={filtered ? clearFilters : undefined}
      menu={<ExportButton ds={ds} start={{ months: allTime ? null : year ? [`${year}-01`, `${year}-12`] : [month, month], picked, query, byAmount: sort === "amount" }} />}
    />
  );
  const filters: FilterProps = {
    picked,
    onToggle: (filter, value) => refilter(() => setPicked((p) => togglePicked(p, filter, value))),
    sort,
    onSort: (by) => by !== sort && refilter(() => setSort(by)),
    categories: list.categories,
    moneyIn: useMemo(() => moneyInChoice(ds.moneyIn, { ...period, q, ...picked }, (m) => t(`in.kind.${m.kind}`)), [ds.moneyIn, period, q, picked, t]),
    subcategories: list.subcategories,
    payments: list.payments,
    looks,
    paymentStyles: ds.settings.paymentStyles,
  };
  const onFilters = (open: boolean) => {
    window.clearTimeout(leaving.current);
    if (open) return setBehind({ picked, sort });
    // (the panel is seen on its way out first)
    if (behind && (behind.picked !== picked || behind.sort !== sort)) leaving.current = window.setTimeout(() => show(() => setBehind(null)), PANEL_LEAVES);
    else setBehind(null);
  };
  // a month with nothing in it has nothing to filter
  const blank = list.all === 0 && ins.length === 0 && !filtered;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start lg:gap-8 xl:gap-12">
      <div data-listed className="min-w-0">
        <h1 className="sr-only">{t("exp.title")}</h1>
        {!wide && summary}
        {!allTime && !blank && (
          <div data-by-month className="pt-5 lg:pt-4">
            {year ? (
              <YearStrip year={year} totals={totals} came={drawn === shown.ins} color={tint} onPick={openMonth} />
            ) : (
              <DayStrip month={month} totals={totals} came={drawn === shown.ins} color={tint} onPick={shown.byAmount ? undefined : goToDay} />
            )}
          </div>
        )}
        {!wide && !blank && (
          <div className="pt-4">
            <FilterBar {...filters} query={query} onQuery={setQuery} count={inOnly ? ins.length : rows.length} onClear={clearFilters} onOpen={onFilters} />
          </div>
        )}
        <div data-by-month className="pt-4">
          {shown.rows.length === 0 && shown.ins.length === 0 ? (
            <EmptyState
              icon={<Search className="h-6 w-6" />}
              title={filtered ? t("exp.empty") : year ? t("exp.emptyYear", { year }) : t("exp.emptyMonth")}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {filtered ? (
                    <>
                      <Button onClick={clearFilters}>{t("exp.clearFilters")}</Button>
                      {!allTime && (
                        <Button variant="outline" onClick={() => setScope("all")}>
                          {t("exp.searchAll")}
                        </Button>
                      )}
                    </>
                  ) : (
                    <>
                      {year ? (
                        <Button variant="ghost" onClick={() => slideMonth(() => setScope(`${Number(year) - 1}`), -1)}>
                          ← {Number(year) - 1}
                        </Button>
                      ) : (
                        <Button variant="ghost" onClick={() => slideMonth(() => useUi.getState().setMonth(addMonths(month, -1)), -1)}>
                          ← {f.monthShort(addMonths(month, -1))}
                        </Button>
                      )}
                      <Button variant="primary" onClick={() => openExpense()}>
                        {t("nav.add")}
                      </Button>
                    </>
                  )}
                </div>
              }
            />
          ) : (
            <Agenda rows={shown.rows} ins={shown.ins} transactions={ds.transactions} categories={looks} byAmount={shown.byAmount} scope={scope === "month" ? month : scope} limit={limit} onMore={setLimit} />
          )}
        </div>
      </div>

      {wide && (
        // scrolls on its own when it's taller than the window
        <aside aria-label={t("exp.filters")} className="scrollbar-none sticky top-20 max-h-[calc(100dvh-5rem)] space-y-6 overflow-y-auto border-l border-line pb-8 pl-6 pr-2.5 pt-4">
          {summary}
          {!blank && (
            <>
              <SearchBox value={query} onChange={setQuery} />
              <FilterPanel {...filters} />
            </>
          )}
        </aside>
      )}
    </div>
  );
}

/** What the list adds up to */
function Summary({ total, count, of, entries, moneyIn, onClear, menu }: { total: number; count: number; /** how many before filtering, while it's filtered */ of: number | null; /** how many times money came in, when that's all that's listed: then it's what this is about */ entries: number | null; moneyIn: number; onClear?: () => void; menu: React.ReactNode }) {
  const { t, f } = useI18n();
  const came = entries !== null;
  const shown = came ? moneyIn : total;
  const written = (n: number) => `${came ? "+" : ""}${f.money(n)}`;
  return (
    <div>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 @container">
          <AnimatedNumber value={shown} format={written} smallCents className={cn("block font-semibold leading-none tracking-tight", came ? "text-extra" : "text-ink")} style={{ fontSize: fitFont(written(shown), "clamp(2rem, 11vw, 2.5rem)") }} />
        </div>
        {menu}
      </div>
      <div className="mt-1.5 flex min-h-5 items-center justify-between gap-2 text-[13px] text-ink-3">
        <p>
          {came ? t(entries === 1 ? "exp.inOne" : "exp.inCount", { count: entries }) : of !== null ? t("exp.countOf", { count, total: of }) : count === 1 ? t("exp.countOne") : t("exp.count", { count })}
          {moneyIn > 0 && !came && (
            <>
              {" · "}
              <span className="text-extra">{t("exp.inTotal", { amount: f.amount(moneyIn) })}</span>
            </>
          )}
        </p>
        {onClear && (
          <button onClick={onClear} aria-label={t("exp.clearFilters")} className="-my-1 -mr-2 shrink-0 rounded-lg px-2 py-1 font-medium text-gold-bright outline-none hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-gold/60">
            {t("common.clear")}
          </button>
        )}
      </div>
    </div>
  );
}
