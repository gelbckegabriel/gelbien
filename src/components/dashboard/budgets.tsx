"use client";

import { useMemo } from "react";
import { committedBills } from "@/lib/bills";
import { savedRows, type BudgetRow } from "@/lib/budget-view";
import { effectiveIncome, type MonthSummary } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import type { ExtraSource } from "@/lib/money-goes";
import type { Category, Dataset } from "@/lib/types";
import { clamp, cn, todayISO } from "@/lib/utils";
import { Bars } from "../budget/category-bars";
import { tightStripes } from "../budget/ink";
import { CategoryPeek } from "../category-peek";
import { ChartCard, DataTable } from "../charts/kit";
import { GuardedLink } from "../shell/unsaved";
import { useSkippedBills } from "./bills";

/** how many are bars here: past these, the Budget page */
const SHOWN = 4;

/**
 * The categories that went off their budget, as the Budget page's bars, and all the others in a line: each one's icon and
 * what's left of it.
 */
export function Budgets({ ds, summary: s, sources, className }: { ds: Dataset; summary: MonthSummary; /** the records each category's extra money came from */ sources: ReadonlyMap<string, ExtraSource[]>; className?: string }) {
  const { t, f } = useI18n();
  const skipped = useSkippedBills();
  const today = todayISO();
  const rows = useMemo(() => savedRows(ds, s, committedBills(ds, s.month, today, skipped), today), [ds, s, skipped, today]);
  const income = effectiveIncome(ds.incomes, s.month).net;
  const committedBy = useMemo(() => new Map(s.byCategory.map((c) => [c.name, c.committed])), [s]);
  const planned = rows.look.length + rows.fine.length > 0;
  const limits = t(s.isPast ? "dash.budgets.leftPast" : "dash.budgets.left");
  const shared = { ds, month: s.month, committedBy, given: s.given, sources, income, past: s.isPast };
  return (
    <ChartCard
      viewKey="dash.budgets"
      snug
      className={className}
      title={t("dash.budgets.title")}
      subtitle={rows.look.length > 0 && (rows.look.length === 1 ? t("dash.budgets.lookOne") : t("dash.budgets.look", { n: rows.look.length }))}
      action={
        <GuardedLink href="/budget" className="px-1 text-xs text-gold hover:underline">
          {t("nav.budget")} →
        </GuardedLink>
      }
      table={
        <DataTable
          head={[t("exp.col.category"), t("budget.plan.spent", { amount: "" }).trim(), t("nav.budget"), limits]}
          rows={[...rows.look, ...rows.fine, ...rows.open].map((r) => [r.name, f.money(r.spent), r.limit ? f.money(r.limit) : "—", r.limit ? f.money(r.left) : "—"])}
        />
      }
    >
      {!planned && (
        <p className={cn("text-sm text-ink-3", rows.open.length > 0 && "mb-5")}>
          {t("dash.budgets.none")}{" "}
          <GuardedLink href="/budget?side=plan" className="whitespace-nowrap text-gold hover:underline">
            {t("dash.setBudget")} →
          </GuardedLink>
        </p>
      )}
      <div className="space-y-5">
        {rows.look.length > 0 && (
          <div>
            <Bars {...shared} list={rows.look.slice(0, SHOWN)} tall />
            {rows.look.length > SHOWN && (
              <GuardedLink href="/budget?side=month" className="mt-2.5 inline-block text-[13px] text-gold hover:underline">
                {t("dash.budgets.more", { n: rows.look.length - SHOWN })} →
              </GuardedLink>
            )}
          </div>
        )}
        {rows.fine.length > 0 && <Icons {...shared} rows={rows.fine} dot="bg-good" title={t("dash.budgets.onTrack", { n: rows.fine.length })} note={limits} />}
        {rows.open.length > 0 && <Icons {...shared} rows={rows.open} dot="bg-white/25" title={t("dash.budgets.open", { n: rows.open.length })} note={t("dash.budgets.spent")} />}
      </div>
    </ChartCard>
  );
}

interface IconsProps {
  ds: Dataset;
  month: string;
  committedBy: ReadonlyMap<string, number>;
  given: Record<string, number>;
  income: number;
  past: boolean;
  rows: BudgetRow[];
  dot: string;
  title: string;
  note: string;
}

/** Categories side by side, only their icons: how much of each is used, and what's left of it (or what was spent, without a limit) */
function Icons({ ds, month, committedBy, given, income, past, rows, dot, title, note }: IconsProps) {
  const { f } = useI18n();
  const cats = new Map(ds.categories.map((c) => [c.name, c]));
  return (
    <div>
      <p className="flex items-center gap-2 text-[13px] text-ink-2">
        <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", dot)} /> {title} <span className="text-ink-3">· {note}</span>
      </p>
      <ul className="mt-3 grid grid-cols-5 gap-x-1 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-2">
        {rows.map((r) => {
          const used = clamp(r.spent / Math.max(r.limit, 0.01), 0, 1);
          const bills = past ? 0 : clamp(r.bills / Math.max(r.limit, 0.01), 0, 1 - used);
          return (
            <li key={r.name} className="flex min-w-0 flex-col items-center sm:max-w-32 sm:flex-[1_0_4.5rem]">
              <CategoryPeek
                ds={ds}
                month={month}
                category={cats.get(r.name) ?? ({ name: r.name, icon: r.icon, color: r.color } as Category)}
                limit={r.limit}
                committed={committedBy.get(r.name) ?? 0}
                covered={r.covered}
                given={given[r.name] ?? 0}
                income={income}
                size="md"
              />
              {r.limit > 0 && (
                <span aria-hidden className="mt-2 flex h-[3px] w-9 overflow-hidden rounded-full bg-white/10">
                  <span className="h-full" style={{ width: `${used * 100}%`, background: r.color }} />
                  <span className="h-full" style={{ width: `${bills * 100}%`, background: tightStripes(r.color) }} />
                </span>
              )}
              <span className={cn("tabular mt-1.5 whitespace-nowrap text-xs", r.limit > 0 && r.left < 0 ? (r.note === "covered" ? "text-extra" : "text-warn") : "text-ink-2")}>
                {r.limit > 0 ? `${r.left < 0 ? "−" : ""}${f.amount(Math.abs(r.left))}` : f.amount(r.spent)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
