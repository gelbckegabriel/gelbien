"use client";

import { ChevronDown, Search, Undo2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { refundCandidates } from "@/lib/entry";
import { useI18n } from "@/lib/i18n";
import type { Category, Transaction } from "@/lib/types";
import { cn, todayISO } from "@/lib/utils";
import { CategoryIcon } from "../icons";
import { Panel } from "./panel";

/** What a purchase is called in the list and on the pill */
const nameOf = (t: Transaction) => t.description || t.merchant || t.subcategory || t.category;

/**
 * The refund's line on the ticket. Nothing picked: what a refund does, and a button to pick the purchase it's
 * for (optional). Picked: "Refund of" and that purchase, to open the list again or ✕ to let it go (the form
 * puts back what it filled in: see `onClear`). The list is the purchases of the last year, most recent first,
 * with a search: beside the line on computers, a drawer on phones.
 */
export function RefundOf({
  wide,
  phone,
  transactions,
  categories,
  picked,
  onPick,
  onClear,
}: {
  wide: boolean;
  phone: boolean;
  transactions: Transaction[];
  categories: Category[];
  picked: Transaction | null;
  onPick: (tx: Transaction) => void;
  onClear: () => void;
}) {
  const { t, f } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const list = useMemo(() => (open ? refundCandidates(transactions, query) : []), [open, transactions, query]);
  const looks = useMemo(() => new Map(categories.map((c) => [c.name, c])), [categories]);
  const year = todayISO().slice(0, 4);
  // this year's dates without the year, older ones with it
  const when = (iso: string) => (iso.startsWith(year) ? f.dateShort(iso) : f.date(iso));
  const icon = (tx: Transaction) => {
    const c = looks.get(tx.category);
    return <CategoryIcon icon={c?.icon ?? "Package"} color={c?.color ?? "#6b6a72"} size="sm" />;
  };
  const toggle = (o: boolean) => {
    setOpen(o);
    if (!o) setQuery("");
  };

  // picked, it reads like the ticket's other cells: the purchase as the value, a tap to pick another
  const trigger = picked ? (
    <button
      type="button"
      className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-[background-color,scale] hover:bg-white/[0.04] active:scale-[0.99]"
    >
      {icon(picked)}
      {wide ? (
        <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
          <span className="min-w-0 truncate text-[17px] font-medium tracking-tight text-ink">{nameOf(picked)}</span>
          <span className="min-w-0 truncate text-[13px] text-ink-3">{[picked.merchant, when(picked.date), f.money(picked.amount)].filter(Boolean).join(" · ")}</span>
        </span>
      ) : (
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15.5px] font-medium leading-snug text-ink">{nameOf(picked)}</span>
          <span className="block truncate text-[12.5px] leading-snug text-ink-3">{[picked.merchant, when(picked.date), f.money(picked.amount)].filter(Boolean).join(" · ")}</span>
        </span>
      )}
      <ChevronDown className="h-4 w-4 shrink-0 text-ink-3" />
    </button>
  ) : (
    <button
      type="button"
      className={cn(
        "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 px-3.5 text-sm text-ink-2 transition-[border-color,color,background-color,scale] hover:border-white/35 hover:bg-white/[0.03] hover:text-ink active:scale-[0.98]",
        phone && "h-11 w-full",
      )}
    >
      <Search className="h-4 w-4" />
      {t("form.refundPick")}
      <span className="text-ink-3">· {t("form.refundOptional")}</span>
    </button>
  );

  const panel = (
    <Panel
      phone={phone}
      open={open}
      onOpenChange={toggle}
      title={t("form.refundListTitle")}
      // it opens over the ticket: from the button's right edge when it's on the right, its left edge once picked
      align={picked ? "start" : "end"}
      className="w-[26rem] p-2.5"
      trigger={trigger}
    >
      <label className="flex h-11 items-center gap-2.5 rounded-xl border border-line bg-surface px-3 text-ink-3 transition-colors focus-within:border-gold/60">
        <Search className="h-4 w-4 shrink-0" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("form.refundSearch")}
          aria-label={t("form.refundSearch")}
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
        />
      </label>
      <p className="px-2.5 pb-1 pt-3 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">{t("form.refundRecent")}</p>
      {list.length === 0 ? (
        <p className="px-2.5 py-4 text-sm text-ink-3">{t("form.refundNone")}</p>
      ) : (
        <ul className={cn(!phone && "max-h-[19rem] overflow-y-auto")}>
          {list.map((tx) => (
            <li key={tx.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(tx);
                  toggle(false);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-2.5 text-left transition-colors hover:bg-white/[0.06] focus-visible:bg-white/[0.06] focus-visible:outline-none",
                  phone ? "h-14" : "h-[3.25rem]",
                  picked?.id === tx.id && "bg-white/[0.06]",
                )}
              >
                {icon(tx)}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-medium text-ink">{nameOf(tx)}</span>
                  <span className="block truncate text-xs text-ink-3">{[tx.merchant, when(tx.date)].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="tabular shrink-0 text-sm text-ink">{f.money(tx.amount)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );

  // the line's label, like the ticket's other cells: small, above what it's about
  const label = (text: string) => (
    <span className="flex items-center gap-1.5 text-[13px] leading-[17px] text-ink-3">
      <Undo2 className="h-3.5 w-3.5 text-good" />
      {text}
    </span>
  );

  if (!picked) {
    // what a refund does, as before, and the purchase to pick beside it (under it, on a phone)
    return (
      <div className={cn("flex gap-x-8 gap-y-3", phone ? "flex-col" : "items-center")}>
        <div className="min-w-0 flex-1">
          {label(t("exp.refund"))}
          <p className="mt-1.5 text-[14px] leading-snug text-ink-2">{t("form.refundDesc")}</p>
        </div>
        {panel}
      </div>
    );
  }
  return (
    <div className="min-w-0">
      {label(t("form.refundOf"))}
      <div className="mt-1 flex min-w-0 items-center gap-2">
        {panel}
        <button
          type="button"
          onClick={onClear}
          aria-label={t("form.refundUnlink")}
          title={t("form.refundUnlink")}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-3 transition hover:bg-white/5 hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
