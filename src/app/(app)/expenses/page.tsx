"use client";

import { Search } from "lucide-react";
import { Suspense, useDeferredValue, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { Agenda, dayId } from "@/components/expenses/agenda";
import { DayStrip } from "@/components/expenses/day-strip";
import { ExportMenu } from "@/components/expenses/export";
import { FilterBar, FilterPanel, SearchBox, type FilterProps } from "@/components/expenses/filters";
import { PageGate } from "@/components/shell/page-gate";
import { Button } from "@/components/ui/button";
import { AnimatedNumber, EmptyState, fitFont } from "@/components/ui/misc";
import { toCsv } from "@/lib/csv";
import { useDataset, useMode } from "@/lib/data/hooks";
import { countPicked, dailyTotals, expenseList, NOTHING_PICKED, togglePicked, type Picked } from "@/lib/expense-list";
import { useI18n } from "@/lib/i18n";
import { buildStatement } from "@/lib/statement";
import type { Dataset } from "@/lib/types";
import { useExpenseScope, useUi, useView } from "@/lib/ui-store";
import { useLinkParams } from "@/lib/use-link-params";
import { useMediaQuery } from "@/lib/use-media";
import { addMonths, monthOf, newestFirst, normalize, round2, todayISO } from "@/lib/utils";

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

function Expenses() {
  const ds = useDataset().data as Dataset;
  const month = useUi((s) => s.month);
  const openExpense = useUi((s) => s.openExpense);
  const { t, f } = useI18n();
  const { session } = useMode();
  // the month, or all time: chosen in the month picker at the top
  const [scope, setScope] = useExpenseScope();
  const allTime = scope === "all";
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Picked>(NOTHING_PICKED);
  const [sort, setSort] = useView("expenses.sort", "date", ["date", "amount"] as const);
  const [limit, setLimit] = useState(PAGE);
  const q = useDeferredValue(normalize(query));
  const filtered = countPicked(picked) > 0 || query !== "";
  // computers have the room for the filters beside the list
  const wide = useMediaQuery("(min-width: 1024px)");

  const clearFilters = () => {
    setQuery("");
    setPicked(NOTHING_PICKED);
  };
  // /expenses?category=… (from the budget page) opens with just that filter; ?q=… with just that search (a
  // merchant on the dashboard). Either is about the month it was clicked in.
  useLinkParams((params) => {
    const linked = params.get("category") ?? "";
    setQuery(params.get("q") ?? "");
    setPicked({ ...NOTHING_PICKED, categories: ds.categories.some((c) => c.name === linked) ? [linked] : [] });
    setScope("month");
    setLimit(PAGE);
  });

  const looks = useMemo(() => new Map(ds.categories.map((c) => [c.name, c])), [ds.categories]);
  const list = useMemo(
    () => expenseList(ds.transactions, { month: allTime ? null : month, q, ...picked }),
    [ds.transactions, allTime, month, q, picked],
  );
  const rows = useMemo(() => [...list.rows].sort(sort === "amount" ? (a, b) => b.amount - a.amount : newestFirst), [list.rows, sort]);
  // Money in (gifts, side jobs…) shows in its day, in its own colour, and never counts in the totals of
  // spending. It has no category, priority or payment method, so those filters leave it out.
  const ins = useMemo(
    () =>
      countPicked(picked) > 0
        ? []
        : (ds.moneyIn ?? []).filter(
            (m) => (allTime || monthOf(m.date) === month) && (!q || normalize(`${m.description} ${m.from} ${m.notes} ${t(`in.kind.${m.kind}`)}`).includes(q)),
          ),
    [ds.moneyIn, allTime, month, picked, q, t],
  );
  // the strip is gold, or the category's colour while it's the only one picked
  const tint = picked.categories.length === 1 ? looks.get(picked.categories[0])?.color : undefined;
  const days = useMemo(() => (allTime ? [] : dailyTotals(rows, month)), [allTime, rows, month]);

  const goToDay = (date: string) => {
    if (![...rows, ...ins].some((x) => x.date === date)) return;
    // it may still be waiting behind "show more"
    flushSync(() => setLimit((l) => Math.max(l, rows.length)));
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(dayId(date))?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  };

  const summary = (
    <Summary
      total={round2(rows.reduce((a, r) => a + r.amount, 0))}
      count={rows.length}
      of={filtered ? list.all : null}
      moneyIn={round2(ins.reduce((a, m) => a + m.amount, 0))}
      onClear={filtered ? clearFilters : undefined}
      menu={
        <ExportMenu
          count={rows.length}
          name={`gelbien-${allTime ? "all" : month}`}
          csv={() => toCsv(rows)}
          statement={() => buildStatement({ rows, ins, month: allTime ? null : month, picked, query, looks, name: session?.user?.name ?? "", today: todayISO(), t, f })}
        />
      }
    />
  );
  const filters: FilterProps = {
    picked,
    onToggle: (filter, value) => setPicked((p) => togglePicked(p, filter, value)),
    sort,
    onSort: setSort,
    categories: list.categories,
    payments: list.payments,
    looks,
    paymentStyles: ds.settings.paymentStyles,
  };
  // a month with nothing in it has nothing to filter
  const blank = list.all === 0 && ins.length === 0 && !filtered;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start lg:gap-8 xl:gap-12">
      <div className="min-w-0">
        <h1 className="sr-only">{t("exp.title")}</h1>
        {!wide && summary}
        {!allTime && !blank && (
          <div className="pt-5 lg:pt-4">
            <DayStrip month={month} totals={days} color={tint} onPick={sort === "date" ? goToDay : undefined} />
          </div>
        )}
        {!wide && !blank && (
          <div className="pt-4">
            <FilterBar {...filters} query={query} onQuery={setQuery} count={rows.length} onClear={clearFilters} />
          </div>
        )}
        <div className="pt-4">
          {rows.length === 0 && ins.length === 0 ? (
            <EmptyState
              icon={<Search className="h-6 w-6" />}
              title={filtered ? t("exp.empty") : t("exp.emptyMonth")}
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
                      <Button variant="ghost" onClick={() => useUi.getState().setMonth(addMonths(month, -1))}>
                        ← {f.monthShort(addMonths(month, -1))}
                      </Button>
                      <Button variant="primary" onClick={() => openExpense()}>
                        {t("nav.add")}
                      </Button>
                    </>
                  )}
                </div>
              }
            />
          ) : (
            <Agenda rows={rows} ins={ins} transactions={ds.transactions} categories={looks} byAmount={sort === "amount"} allTime={allTime} limit={limit} onMore={setLimit} />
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
function Summary({ total, count, of, moneyIn, onClear, menu }: { total: number; count: number; /** how many before filtering, while it's filtered */ of: number | null; moneyIn: number; onClear?: () => void; menu: React.ReactNode }) {
  const { t, f } = useI18n();
  return (
    <div>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 @container">
          <AnimatedNumber value={total} format={f.money} smallCents className="block font-semibold leading-none tracking-tight text-ink" style={{ fontSize: fitFont(f.money(total), "clamp(2rem, 11vw, 2.5rem)") }} />
        </div>
        {menu}
      </div>
      <div className="mt-1.5 flex min-h-5 items-center justify-between gap-2 text-[13px] text-ink-3">
        <p>
          {of !== null ? t("exp.countOf", { count, total: of }) : count === 1 ? t("exp.countOne") : t("exp.count", { count })}
          {moneyIn > 0 && (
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
