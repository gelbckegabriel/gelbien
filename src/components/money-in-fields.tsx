"use client";

import { motion } from "motion/react";
import { useMemo, type Ref } from "react";
import { MONEY_IN_LOOK } from "@/lib/defaults";
import { coverOverspending, moneyInFor, summarizeMonth } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { MONEY_IN_KINDS, type Dataset, type MoneyIn, type MoneyInKind } from "@/lib/types";
import { cn, isValidISODate, monthOf, parseAmount, round2, todayISO } from "@/lib/utils";
import { ExtraSplit } from "./extra-split";
import { CategoryIcon } from "./icons";
import { Collapse } from "./ui/collapse";
import { Field, Input, MoneyInput, Textarea } from "./ui/form";

export interface MoneyInDraft {
  amount: string;
  date: string;
  kind: MoneyInKind;
  from: string;
  description: string;
  notes: string;
}

export function moneyInDraft(entry: MoneyIn | null): MoneyInDraft {
  return entry
    ? { amount: String(entry.amount), date: entry.date, kind: entry.kind, from: entry.from, description: entry.description, notes: entry.notes }
    : { amount: "", date: todayISO(), kind: "gift", from: "", description: "", notes: "" };
}

/**
 * The "Money in" side of the add sheet: the same fields as an expense (amount, date, chips like the
 * categories), and a card showing where the money goes in its month before it's saved.
 */
export function MoneyInFields({
  ds,
  value,
  onChange,
  editingId,
  currency,
  amountError,
  amountRef,
}: {
  ds: Dataset;
  value: MoneyInDraft;
  onChange: (patch: Partial<MoneyInDraft>) => void;
  /** the entry being edited: its old amount isn't counted twice in the preview */
  editingId?: string;
  currency: string;
  amountError?: string;
  amountRef?: Ref<HTMLInputElement>;
}) {
  const { t } = useI18n();
  const amount = parseAmount(value.amount);
  const month = monthOf(isValidISODate(value.date) ? value.date : todayISO());

  // what this entry covers in its month, on top of the money in already there
  const preview = useMemo(() => {
    if (!(amount > 0)) return null;
    const s = summarizeMonth(ds, month);
    const others = round2(moneyInFor(ds.moneyIn, month).filter((m) => m.id !== editingId).reduce((a, m) => a + m.amount, 0));
    const overs = s.byCategory.filter((c) => c.budget > 0).map((c) => ({ name: c.name, over: round2(c.own - c.budget) }));
    const before = coverOverspending(overs, others);
    const after = coverOverspending(overs, others + amount);
    const covers = s.byCategory
      .map((c) => {
        const had = before.covered.get(c.name) ?? 0;
        return { name: c.name, icon: c.icon, color: c.color, over: round2(c.own - c.budget - had), amount: round2((after.covered.get(c.name) ?? 0) - had) };
      })
      .filter((c) => c.amount > 0)
      .sort((a, b) => b.amount - a.amount);
    return { covers, saved: round2(after.saved - before.saved) };
  }, [ds, month, amount, editingId]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <Field label={t("form.amount")} htmlFor="in-amount">
            <MoneyInput
              ref={amountRef}
              id="in-amount"
              prefix={currency}
              value={value.amount}
              onChange={(v) => onChange({ amount: v })}
              placeholder="0.00"
              data-autofocus=""
              className="h-14 text-2xl font-semibold text-extra"
            />
          </Field>
          {amountError && <p className="mt-1.5 text-xs text-bad">{amountError}</p>}
        </div>
        <Field label={t("form.date")} htmlFor="in-date">
          <Input id="in-date" type="date" value={value.date} max={todayISO()} onChange={(e) => onChange({ date: e.target.value })} className="h-14" />
        </Field>
      </div>

      <div>
        <p className="mb-2 text-[13px] font-medium text-ink-2">{t("in.kindLabel")}</p>
        {/* laid out like the category chips: three to a row, six on wider screens */}
        <div role="radiogroup" aria-label={t("in.kindLabel")} className="flex flex-wrap justify-center gap-2 *:basis-[calc((100%-1rem)/3)] sm:*:basis-[calc((100%-2.5rem)/6)]">
          {MONEY_IN_KINDS.map((k) => {
            const look = MONEY_IN_LOOK[k];
            const active = k === value.kind;
            return (
              <motion.button
                key={k}
                type="button"
                role="radio"
                aria-checked={active}
                whileTap={{ scale: 0.95 }}
                onClick={() => onChange({ kind: k })}
                className={cn(
                  "relative flex flex-col items-center gap-1.5 rounded-2xl border px-1.5 py-2.5 text-center transition-colors",
                  active ? "border-transparent" : "border-line bg-surface-2/60 hover:border-line-strong",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="money-in-kind"
                    className="absolute inset-0 rounded-2xl"
                    style={{ background: `${look.color}26`, boxShadow: `inset 0 0 0 1.5px ${look.color}` }}
                    transition={{ type: "spring", stiffness: 480, damping: 34 }}
                  />
                )}
                <motion.span
                  className="relative"
                  animate={active ? { scale: [1, 1.22, 1], rotate: [0, -8, 0] } : { scale: 1, rotate: 0 }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                >
                  <CategoryIcon icon={look.icon} color={look.color} size="sm" />
                </motion.span>
                <span className={cn("relative line-clamp-2 text-[11px] leading-tight", active ? "text-ink" : "text-ink-2")}>{t(`in.kind.${k}`)}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("in.from")} htmlFor="in-from">
          <Input id="in-from" value={value.from} placeholder={t("in.fromPh")} onChange={(e) => onChange({ from: e.target.value })} maxLength={160} />
        </Field>
        <Field label={t("form.description")} htmlFor="in-desc">
          <Input id="in-desc" value={value.description} placeholder={t("in.descriptionPh")} onChange={(e) => onChange({ description: e.target.value })} maxLength={200} />
        </Field>
      </div>

      <Field label={t("form.notes")} htmlFor="in-notes">
        <Textarea id="in-notes" value={value.notes} placeholder={t("form.notesPh")} onChange={(e) => onChange({ notes: e.target.value })} maxLength={1000} />
      </Field>

      <Collapse show={!!preview}>{preview && <ExtraSplit month={month} amount={amount} covers={preview.covers} saved={preview.saved} />}</Collapse>
    </div>
  );
}
