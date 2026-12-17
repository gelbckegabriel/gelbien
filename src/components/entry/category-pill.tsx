"use client";

import { useMemo } from "react";
import { rankSubcategories } from "@/lib/entry";
import { useI18n } from "@/lib/i18n";
import type { Category, Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SubcategoryChips } from "./chips";
import { arrowKeys, NamedDisc } from "./picker";
import { PillPanel } from "./pills";

/** A category that's usually right already, beside the form's title: all of them, and the subcategories of the one picked. */
export function CategoryPill({ categories, transactions, category, subcategory, onChange, phone }: { categories: Category[]; transactions: Transaction[]; category: string; subcategory: string; onChange: (category: string, subcategory: string) => void; phone: boolean }) {
  const { t } = useI18n();
  const items = categories.map((c) => ({ value: c.name, name: c.name, icon: c.icon, color: c.color }));
  const current = categories.find((c) => c.name === category);
  const ranked = useMemo(() => (current ? rankSubcategories(transactions, current) : []), [transactions, current]);
  return (
    <PillPanel size="sm" phone={phone} label={t("form.category")} shown={subcategory || category || t("form.requiredCategory")} panelClass="w-[27rem] p-4">
      {() => (
        <div style={{ ["--entry-tint" as string]: current?.color }}>
          <div role="radiogroup" aria-label={t("form.category")} onKeyDown={(e) => arrowKeys(e, items, category, (v) => onChange(v, ""))} className={cn("grid gap-y-4 pt-1.5", phone ? "grid-cols-4" : "grid-cols-5")}>
            {items.map((item, i) => (
              <NamedDisc key={item.value} item={item} on={item.value === category} tabbable={item.value === category || (!current && i === 0)} onPick={(v) => v !== category && onChange(v, "")} />
            ))}
          </div>
          {ranked.length > 0 && <SubcategoryChips key={category} ranked={ranked} value={subcategory} onChange={(s) => onChange(category, s)} className="mt-4 border-t border-line pt-3" />}
        </div>
      )}
    </PillPanel>
  );
}
