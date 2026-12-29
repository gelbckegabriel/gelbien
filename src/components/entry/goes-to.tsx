"use client";

import { ChevronDown, PiggyBank, Plus, Sparkles, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useI18n } from "@/lib/i18n";
import { AUTO, newLine, SAVED, shareOut, type GoesDraft, type GoesLine } from "@/lib/money-goes";
import type { Category } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "../icons";
import { MoneyInput } from "../ui/form";
import { Collapse, Fold } from "../ui/collapse";
import { FactIcon } from "../ui/fact-line";
import { Select, type Option } from "../ui/select";
import { NoteSelect } from "./cells";

const optionOf = (c: Category): Option => ({ value: c.name, label: c.name, icon: <CategoryIcon icon={c.icon} color={c.color} size="sm" /> });
/** the two that aren't categories, apart from any that may be called that */
const [AUTOMATIC, SAVINGS] = ["\n" + AUTO, "\n" + SAVED];

/** What says that the categories get more than came in, to go to when it can't be saved */
export const GOES_OVER = "goes-over";

/** Where money in goes, picked right where it's said: by itself, all saved, or to a category (more of them come with GoesLines) */
export function GoesField({ wide, className, categories, value, onChange, children }: { wide: boolean; className?: string; categories: Category[]; value: GoesDraft; onChange: (goes: GoesDraft) => void; /** what that comes to, in words */ children: React.ReactNode }) {
  const { t } = useI18n();
  const options: Option[] = [
    { value: AUTOMATIC, label: t("in.goes.auto"), note: t("in.goes.autoNote"), icon: <FactIcon tone="extra"><Sparkles /></FactIcon> },
    { value: SAVINGS, label: t("in.goes.savings"), icon: <FactIcon tone="gold"><PiggyBank /></FactIcon> },
    ...categories.map(optionOf),
  ];
  return (
    <NoteSelect
      wide={wide}
      title={t("in.goes")}
      className={className}
      options={options}
      value={value.to === AUTO ? AUTOMATIC : value.to === SAVED ? SAVINGS : (value.lines[0]?.category ?? "")}
      onChange={(to) =>
        onChange(
          to === AUTOMATIC
            ? { to: AUTO, lines: [] }
            : to === SAVINGS
              ? { to: SAVED, lines: [] }
              : // another first one keeps its amount, and the others
                { to: "categories", lines: value.to === "categories" ? [{ ...value.lines[0], category: to }, ...value.lines.slice(1).filter((l) => l.category !== to)] : [newLine(to)] },
        )
      }
    >
      {children}
    </NoteSelect>
  );
}

/**
 * The categories it goes to, a line each with its amount: one left empty takes what the others leave, so with a single
 * one there's nothing to type. With all of them typed, what's left is saved.
 */
export function GoesLines({ categories, lines, total, noteOf, onChange }: { categories: Category[]; lines: GoesLine[]; total: number; /** what that does to a category */ noteOf: (category: string, amount: number) => React.ReactNode; onChange: (lines: GoesLine[]) => void }) {
  const { t, f } = useI18n();
  const { amounts, saved, over } = shareOut(lines, total);
  const others = (own = "") => categories.filter((c) => c.name === own || !lines.some((l) => l.category === c.name));
  const change = (i: number, patch: Partial<GoesLine>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <div>
      <div role="list">
        <AnimatePresence initial={false}>
          {lines.map((l, i) => {
            const c = categories.find((x) => x.name === l.category);
            const note = amounts[i] > 0 && noteOf(l.category, amounts[i]);
            return (
              <Fold key={l.key} role="listitem">
                <div className="flex min-h-14 items-center gap-2.5 py-1.5">
                  <CategoryIcon icon={c?.icon ?? "Package"} color={c?.color ?? "#6b6a72"} size="sm" />
                  <div className="min-w-0 flex-1">
                    <Select value={l.category} onChange={(category) => change(i, { category })} options={others(l.category).map(optionOf)} label={t("form.category")} className="flex max-w-full items-center gap-1 rounded-md text-left text-[15px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-gold/60">
                      <span className="truncate">{l.category}</span>
                      <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0 text-ink-3" />
                    </Select>
                    {note && <p className="tabular text-[12.5px] leading-snug text-ink-3">{note}</p>}
                  </div>
                  <div className="w-[6.4rem] shrink-0">
                    <MoneyInput value={l.text} onChange={(text) => change(i, { text })} placeholder={amounts[i] > 0 ? String(amounts[i]) : "0"} aria-label={t("in.goes.amountOf", { category: l.category })} className="h-10" />
                  </div>
                  {lines.length > 1 && (
                    <button type="button" onClick={() => onChange(lines.filter((_, j) => j !== i))} aria-label={t("in.goes.remove", { category: l.category })} className="-mx-1 grid h-9 w-7 shrink-0 place-items-center rounded-lg text-ink-3 outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </Fold>
            );
          })}
        </AnimatePresence>
      </div>
      <Collapse show={saved > 0}>
        <div className="flex min-h-12 items-center gap-3 border-t border-white/[0.08] py-1.5">
          <FactIcon tone="gold">
            <PiggyBank />
          </FactIcon>
          <span className="min-w-0 flex-1 text-[15px] text-ink">{t("in.split.saved")}</span>
          <span className={cn("tabular text-[15px] font-medium text-gold-bright", lines.length > 1 && "mr-6")}>{f.amount(saved)}</span>
        </div>
      </Collapse>
      {over > 0 && <p id={GOES_OVER} className="pb-1 pt-0.5 text-xs text-bad">{t("in.goes.over", { amount: f.amount(over) })}</p>}
      {others().length > 0 && (
        <Select
          value=""
          onChange={(category) => onChange([...lines, newLine(category)])}
          options={others().map(optionOf)}
          label={t("in.goes.another")}
          className="mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-lg text-[13.5px] font-medium text-gold outline-none transition-colors hover:text-gold-bright focus-visible:ring-2 focus-visible:ring-gold/60"
        >
          <Plus aria-hidden className="h-4 w-4" /> {t("in.goes.another")}
        </Select>
      )}
    </div>
  );
}
