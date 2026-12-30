"use client";

import { Repeat, Sparkles, Store } from "lucide-react";
import { motion } from "motion/react";
import { topExpenses, topMerchants, type MerchantSpend } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { growX } from "@/lib/motion";
import type { Category, Dataset, Transaction } from "@/lib/types";
import { useUi, useView } from "@/lib/ui-store";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "../icons";
import { GuardedLink } from "../shell/unsaved";
import { Card, CardHeader } from "../ui/card";
import { Segmented } from "../ui/form";

const SHOWN = 6;

/** Where the month's day-to-day money went: the merchants it added up at, or the expenses one by one. Rent would top both every month, so bills are left out. */
export function Biggest({ ds, month, className }: { ds: Dataset; month: string; className?: string }) {
  const { t, f } = useI18n();
  const [by, setBy] = useView("dash.biggest", "merchants", ["merchants", "expenses"] as const);
  const merchants = topMerchants(ds, month);
  const expenses = topExpenses(ds, month, SHOWN);
  const cats = new Map(ds.categories.map((c) => [c.name, c]));
  // nobody writes down every merchant: with none this month there's still what was spent
  const which = merchants.length === 0 && expenses.length > 0 ? "expenses" : by;
  return (
    // a size container: in a narrow column the category icons step aside so the names have room
    <Card className={cn("flex flex-col @container", className)}>
      <CardHeader
        title={t("dash.biggest.title", { month: f.monthName(month) })}
        subtitle={t("dash.biggest.subtitle")}
        action={
          merchants.length > 0 &&
          expenses.length > 0 && (
            <Segmented
              size="sm"
              value={which}
              onChange={setBy}
              options={[
                { value: "merchants" as const, label: t("dash.biggest.merchants") },
                { value: "expenses" as const, label: t("dash.biggest.expenses") },
              ]}
            />
          )
        }
      />
      {expenses.length === 0 ? (
        <p className="flex items-start gap-2 text-sm text-ink-3">
          <Store className="mt-0.5 h-4 w-4 shrink-0" /> {t("dash.biggest.empty")}
        </p>
      ) : which === "merchants" ? (
        <Merchants list={merchants} cats={cats} />
      ) : (
        <Expenses list={expenses} cats={cats} />
      )}
    </Card>
  );
}

type Cats = ReadonlyMap<string, Category>;
const ROW = "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white/[0.04] @min-[17rem]:grid-cols-[auto_minmax(0,1fr)_auto]";

/** What's in a line: its category's icon, its name over a bar of how much it is beside the biggest, and what it comes to */
function Line({ cat, name, mark, share, note, amount, aside, i }: { cat?: Category; name: string; mark?: string; share: number; note: string; amount: string; aside?: string; i: number }) {
  const color = cat?.color ?? "#6b6a72";
  return (
    <>
      <CategoryIcon icon={cat?.icon ?? "Package"} color={color} size="sm" className="@max-[17rem]:hidden" />
      <span className="min-w-0">
        <span className="flex items-baseline gap-1.5">
          <span className="truncate text-[13px] text-ink">{name}</span>
          {mark && <span className="shrink-0 text-[11px] text-gold">{mark}</span>}
        </span>
        <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/[0.05]">
          <motion.span className="block h-full origin-left rounded-full" style={{ width: `${share * 100}%`, background: color }} {...growX(0.05 + i * 0.04, 90, 20)} />
        </span>
        <span className="mt-1 block truncate text-[11px] text-ink-3">{note}</span>
      </span>
      <span className="text-right">
        <span className="tabular block text-[13px] text-ink">{amount}</span>
        {aside && <span className="tabular block text-[11px] text-ink-3">{aside}</span>}
      </span>
    </>
  );
}

function Merchants({ list, cats }: { list: MerchantSpend[]; cats: Cats }) {
  const { t, f } = useI18n();
  const regular = [...list].sort((a, b) => b.visits - a.visits || b.amount - a.amount)[0];
  const fresh = list.filter((m) => m.isNew).map((m) => m.name);
  const visits = (n: number) => (n === 1 ? t("dash.merchants.visit") : t("dash.merchants.visits", { n }));
  return (
    <>
      <ul className="-mx-2 space-y-0.5">
        {list.slice(0, SHOWN).map((m, i) => (
          <li key={m.name}>
            {/* opens this month's expenses there */}
            <GuardedLink href={`/expenses?q=${encodeURIComponent(m.name)}`} className={ROW}>
              <Line
                i={i}
                cat={cats.get(m.category)}
                name={m.name}
                mark={m.isNew ? t("dash.merchants.new") : undefined}
                share={m.amount / list[0].amount}
                note={`${m.category} · ${visits(m.visits)}`}
                amount={f.amount(m.amount)}
                aside={m.visits > 1 ? t("dash.merchants.each", { amount: f.amount(m.amount / m.visits) }) : undefined}
              />
            </GuardedLink>
          </li>
        ))}
      </ul>
      {/* pushed to the bottom when the card is stretched to its row */}
      <div className="flex-1" />
      {(regular?.visits >= 3 || fresh.length > 0) && (
        <div className="mt-4 space-y-1 border-t border-line/70 pt-3 text-xs text-ink-3">
          {regular?.visits >= 3 && (
            <p className="flex items-start gap-1.5">
              <Repeat className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{t("dash.merchants.regular", { name: regular.name, n: regular.visits, avg: f.amount(regular.amount / regular.visits) })}</span>
            </p>
          )}
          {fresh.length > 0 && (
            <p className="flex items-start gap-1.5">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{t("dash.merchants.fresh", { names: `${fresh.slice(0, 3).join(", ")}${fresh.length > 3 ? ` +${fresh.length - 3}` : ""}` })}</span>
            </p>
          )}
        </div>
      )}
    </>
  );
}

function Expenses({ list, cats }: { list: Transaction[]; cats: Cats }) {
  const { f } = useI18n();
  const openExpense = useUi((s) => s.openExpense);
  return (
    <ul className="-mx-2 space-y-0.5">
      {list.map((x, i) => {
        const name = x.description || x.merchant || x.subcategory || x.category;
        return (
          <li key={x.id}>
            <button type="button" onClick={() => openExpense({ editing: x })} className={ROW}>
              <Line i={i} cat={cats.get(x.category)} name={name} share={x.amount / list[0].amount} note={[f.dateShort(x.date), x.merchant && x.merchant !== name ? x.merchant : x.category].join(" · ")} amount={f.amount(x.amount)} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
