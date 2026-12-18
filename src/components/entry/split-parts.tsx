"use client";

import { Plus, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { newItem, partTotal, type SplitItem, type SplitPart } from "@/lib/split";
import type { Category } from "@/lib/types";
import { cn, parseAmount } from "@/lib/utils";
import { Collapse, Fold } from "../ui/collapse";
import { Disc } from "./picker";
import { NO_TINT } from "./ticket";

/**
 * A purchase split across categories: one line each, what it was and how much of the total. The line
 * that's on is the one the categories and subcategories above belong to, so a part is picked the same way
 * as any expense. One part can take whatever the others leave (`rest`).
 */
export function SplitParts({
  wide,
  parts,
  active,
  rest,
  looks,
  missing,
  onActive,
  onChange,
  onAmount,
  onRemove,
  onAdd,
  onMerge,
}: {
  wide: boolean;
  parts: SplitPart[];
  active: string;
  /** the part that takes the rest of the total */
  rest: string | null;
  looks: Map<string, Category>;
  /** with an amount but no category, after trying to save */
  missing: Set<string>;
  onActive: (key: string) => void;
  onChange: (key: string, patch: Partial<SplitPart>) => void;
  onAmount: (part: string, item: string, amount: string) => void;
  onRemove: (key: string) => void;
  onAdd: () => void;
  onMerge: () => void;
}) {
  const { t } = useI18n();
  const pad = wide ? "px-[34px]" : "px-[18px]";
  const colorOf = (p: SplitPart) => looks.get(p.category)?.color ?? NO_TINT;

  return (
    <div role="group" aria-label={t("split.title")} className="text-left">
      {/* how the total divides, in their colours */}
      <div aria-hidden className={cn("flex h-1.5 gap-[3px]", pad)}>
        {parts.map((p) => (
          <span key={p.key} className={cn("h-full rounded-full transition-opacity", p.key !== active && "opacity-60")} style={{ background: colorOf(p), flexGrow: partTotal(p), flexBasis: partTotal(p) ? 6 : 0 }} />
        ))}
        {parts.every((p) => !partTotal(p)) && <span className="h-full flex-1 rounded-full bg-white/10" />}
      </div>
      {/* a part added unfolds, one taken away folds up */}
      <div role="list" className="mt-3 border-t border-white/[0.12]">
        <AnimatePresence initial={false}>
          {parts.map((p, i) => (
            <Fold key={p.key} role="listitem">
              <PartRow
                wide={wide}
                pad={pad}
                part={p}
                index={i}
                look={looks.get(p.category)}
                on={p.key === active}
                rest={p.key === rest}
                bad={missing.has(p.key)}
                onActive={() => onActive(p.key)}
                onChange={(patch) => onChange(p.key, patch)}
                onAmount={(item, amount) => onAmount(p.key, item, amount)}
                onRemove={() => onRemove(p.key)}
              />
            </Fold>
          ))}
        </AnimatePresence>
      </div>
      <div className={cn("flex items-center justify-between gap-3 py-2 text-[13px]", pad)}>
        <button type="button" onClick={onAdd} className="-ml-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-2 font-medium text-gold outline-none transition-colors hover:bg-gold-soft/60 focus-visible:ring-2 focus-visible:ring-gold/60">
          <Plus className="h-4 w-4" /> {t("split.addPart")}
        </button>
        <button type="button" onClick={onMerge} className="-mr-2 h-9 rounded-lg px-2 text-ink-3 outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60">
          {t("split.merge")}
        </button>
      </div>
    </div>
  );
}

function PartRow({
  wide,
  pad,
  part,
  index,
  look,
  on,
  rest,
  bad,
  onActive,
  onChange,
  onAmount,
  onRemove,
}: {
  wide: boolean;
  pad: string;
  part: SplitPart;
  index: number;
  look?: Category;
  on: boolean;
  rest: boolean;
  bad: boolean;
  onActive: () => void;
  onChange: (patch: Partial<SplitPart>) => void;
  onAmount: (item: string, amount: string) => void;
  onRemove: () => void;
}) {
  const { t, f } = useI18n();
  const name = part.category || t("form.requiredCategory");
  const color = look?.color ?? NO_TINT;
  const listed = part.items.length > 1;
  const setItem = (item: SplitItem, patch: Partial<SplitItem>) => onChange({ items: part.items.map((x) => (x.key === item.key ? { ...x, ...patch } : x)) });
  const addItem = () => onChange({ items: [...part.items, newItem()] });

  const what = (item: SplitItem) => (
    <input
      value={item.name}
      onChange={(e) => setItem(item, { name: e.target.value })}
      onFocus={onActive}
      placeholder={t("split.itemPh")}
      aria-label={t("form.what")}
      autoComplete="off"
      maxLength={80}
      className="h-9 w-full min-w-0 border-b border-white/[0.12] bg-transparent text-base text-ink caret-gold outline-none transition-colors placeholder:text-ink-3/60 focus:border-gold sm:text-[15px]"
    />
  );
  const amount = (item: SplitItem, className?: string) => (
    <PartAmount value={item.amount} onChange={(v) => onAmount(item.key, v)} onFocus={onActive} label={`${name}, ${t("form.amount")}`} className={className} />
  );

  return (
    <div className={cn("relative border-b border-white/[0.12] transition-colors duration-200", on ? "bg-white/[0.045]" : "hover:bg-white/[0.02]")}>
      {/* the one that's on, in its category's colour like the ticket's edge */}
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-[3px] origin-center transition-[scale,opacity] duration-300", !on && "scale-y-0 opacity-0")} style={{ background: color }} />
      <div className={cn("flex items-center gap-3 py-2.5", pad)}>
        <button type="button" onClick={onActive} aria-pressed={on} aria-label={`${t("split.category", { n: index + 1 })}: ${name}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-gold/60">
          <Disc item={{ value: part.category, name, icon: look?.icon ?? "", color }} on={on && !!part.category} className="h-9 w-9 shrink-0 max-[359px]:hidden" />
          <span className="min-w-0">
            <span className={cn("line-clamp-2 text-[15px] font-medium leading-tight", bad ? "text-bad" : part.category ? "text-ink" : "text-ink-3")}>{name}</span>
            <span className="mt-0.5 block truncate text-xs text-ink-3">
              {rest && <span className="text-gold">{t("split.rest")}</span>}
              {rest && part.subcategory && " · "}
              {part.subcategory || (listed && t("split.items", { n: part.items.length }))}
            </span>
          </span>
        </button>
        {wide && !listed && (
          <>
            <span className="w-[30%] shrink-0">{what(part.items[0])}</span>
            <AddItem onClick={addItem} short />
          </>
        )}
        {listed ? <span className="w-[6.75rem] shrink-0 pr-2.5 text-right text-base font-semibold tabular-nums text-ink">{f.money(partTotal(part))}</span> : amount(part.items[0])}
        <button type="button" onClick={onRemove} aria-label={t("split.removePart")} className="-mx-2 grid h-9 w-8 shrink-0 place-items-center rounded-lg text-ink-3 outline-none transition-colors hover:text-bad focus-visible:ring-2 focus-visible:ring-gold/60">
          <X className="h-4 w-4" />
        </button>
      </div>
      {/* what was bought: on phones for the part that's on; a list of things for any that has one (one
          closes as another opens, at the same pace) */}
      <Collapse show={on && (!wide || listed)} swap>
        <div className={cn("space-y-1.5 pb-3", pad, wide ? "pl-[82px]" : "pl-[66px] max-[359px]:pl-[18px]")}>
          {listed
            ? part.items.map((item) => (
                <div key={item.key} className="flex items-center gap-3">
                  {what(item)}
                  {amount(item, "h-9")}
                  <button type="button" onClick={() => onChange({ items: part.items.filter((x) => x.key !== item.key) })} aria-label={t("split.removeItem")} className="-mx-2 grid h-9 w-8 shrink-0 place-items-center rounded-lg text-ink-3 transition-colors hover:text-bad">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            : what(part.items[0])}
          <AddItem onClick={addItem} />
        </div>
      </Collapse>
    </div>
  );
}

/** One part's amount: the plain text while it's typed, written in full otherwise */
function PartAmount({ value, onChange, onFocus, label, className }: { value: string; onChange: (value: string) => void; onFocus: () => void; label: string; className?: string }) {
  const { f } = useI18n();
  const [typing, setTyping] = useState(false);
  const n = parseAmount(value);
  const written = n ? n.toLocaleString(f.intl, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : value;
  return (
    <label className={cn("flex h-10 w-[6.75rem] shrink-0 cursor-text items-center gap-1 rounded-[10px] bg-white/[0.06] px-2.5 transition-shadow focus-within:shadow-[0_0_0_1.5px_var(--color-gold)] sm:w-[7.25rem]", className)}>
      <span className="text-sm text-ink-3">{f.currencySymbol}</span>
      <input
        value={typing ? value : written}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,\-]/g, ""))}
        onFocus={(e) => {
          const el = e.currentTarget;
          setTyping(true);
          onFocus();
          // typed over, not after
          requestAnimationFrame(() => el.select());
        }}
        onBlur={() => setTyping(false)}
        inputMode="decimal"
        autoComplete="off"
        placeholder={(0).toLocaleString(f.intl, { minimumFractionDigits: 2 })}
        aria-label={label}
        className="w-full min-w-0 bg-transparent text-right text-base font-semibold tabular-nums text-ink caret-gold outline-none placeholder:font-normal placeholder:text-ink-3/60"
      />
    </label>
  );
}

/** More than one thing in the same category: each with its amount, added up */
function AddItem({ onClick, short }: { onClick: () => void; /** only its sign */ short?: boolean }) {
  const { t } = useI18n();
  return (
    <button type="button" onClick={onClick} aria-label={t("split.addItem")} title={short ? t("split.addItem") : undefined} className={cn("rounded-lg text-[13px] text-ink-3 outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60", short ? "grid h-9 w-8 shrink-0 place-items-center" : "-ml-2 inline-flex h-8 items-center gap-1 px-2")}>
      <Plus className="h-3.5 w-3.5" />
      {!short && t("split.addItem")}
    </button>
  );
}
