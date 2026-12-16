"use client";

import { StickyNote } from "lucide-react";
import { useMemo, useState, type Ref } from "react";
import { MONEY_IN_LOOK } from "@/lib/defaults";
import { coverOverspending, moneyInFor, summarizeMonth } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { MONEY_IN_KINDS, type Dataset, type MoneyIn, type MoneyInKind } from "@/lib/types";
import { cn, isValidISODate, monthOf, parseAmount, round2, todayISO } from "@/lib/utils";
import { ExtraSplit } from "../extra-split";
import { Textarea } from "../ui/form";
import { AmountField } from "./amount";
import { DateField, NoteField, TextField } from "./cells";
import { Detail, Extras } from "./extras";
import { PickRow, PickStrip, type StripHandle } from "./picker";
import { Ticket } from "./ticket";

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
 * The "Money in" side of the add sheet: the same ticket, with its kinds where the categories are, and where
 * the money goes in its month before it's saved.
 */
export function MoneyInTicket({
  ds,
  value,
  onChange,
  editingId,
  error,
  amountRef,
  wide,
  swipe,
  strip,
  actions,
  autoFocus,
}: {
  ds: Dataset;
  value: MoneyInDraft;
  onChange: (patch: Partial<MoneyInDraft>) => void;
  /** the entry being edited: its old amount isn't counted twice in the preview */
  editingId?: string;
  error?: string;
  amountRef?: Ref<HTMLInputElement>;
  wide: boolean;
  /** the kinds on a strip to swipe (phones) */
  swipe: boolean;
  strip: Ref<StripHandle>;
  actions?: React.ReactNode;
  autoFocus?: boolean;
}) {
  const { t, f } = useI18n();
  const [noting, setNoting] = useState(!!value.notes);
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


  const covered = preview ? round2(preview.covers.reduce((a, c) => a + c.amount, 0)) : 0;
  const goes = !preview
    ? t("in.goes.hint")
    : !covered
      ? t("in.goes.saved")
      : preview.saved > 0
        ? t("in.goes.both", { covered: f.amount(covered), saved: f.amount(preview.saved) })
        : t("in.goes.covers");
  const picker = {
    items: MONEY_IN_KINDS.map((k) => ({ value: k, name: t(`in.kind.${k}`), ...MONEY_IN_LOOK[k] })),
    value: value.kind,
    onPick: (kind: string) => onChange({ kind: kind as MoneyInKind }),
    label: t("in.kindLabel"),
  };

  return (
    <div data-entry style={{ ["--entry-tint" as string]: MONEY_IN_LOOK[value.kind].color }}>
      {swipe ? (
        <div className="-mx-5">
          <PickStrip ref={strip} {...picker} />
        </div>
      ) : (
        <PickRow {...picker} moreLabel={{ more: t("form.more"), all: t("in.kindLabel") }} />
      )}
      <Ticket
        wide={wide}
        name={t(`in.kind.${value.kind}`)}
        amount={
          <AmountField
            ref={amountRef}
            id="in-amount"
            aria-label={t("form.amount")}
            value={value.amount}
            onChange={(v) => onChange({ amount: v })}
            size={wide ? "5.75rem" : "3.25rem"}
            invalid={!!error}
            className="text-extra"
            data-autofocus={autoFocus ? "" : undefined}
          />
        }
        notes={error && <p className={cn("text-xs text-bad", wide ? "pt-4" : "pt-2.5")}>{error}</p>}
        words={
          <>
            <TextField wide={wide} title={t("in.from")} value={value.from} placeholder={t("in.fromPh")} onChange={(e) => onChange({ from: e.target.value })} maxLength={160} />
            <TextField wide={wide} title={t("form.what")} value={value.description} placeholder={t("in.descriptionPh")} onChange={(e) => onChange({ description: e.target.value })} maxLength={200} />
          </>
        }
        factsClassName={wide ? undefined : "grid-cols-[1fr_2fr]"}
        facts={
          <>
            <DateField wide={wide} phone={swipe} title={t("form.when")} value={value.date} max={todayISO()} onChange={(date) => onChange({ date })} />
            <NoteField wide={wide} title={t("in.goes")} className={wide ? "col-span-2" : undefined}>
              {goes}
            </NoteField>
          </>
        }
        extras={<Extras wide={wide} items={[{ key: "note", label: t("form.x.note"), icon: <StickyNote strokeWidth={1.8} />, on: noting || !!value.notes, onToggle: () => setNoting((n) => !n) }]} />}
        details={
          <>
            {/* each category it covers; nothing to add when all of it is saved */}
            <Detail wide={wide} show={covered > 0} onItsOwn>
              {preview && covered > 0 && <ExtraSplit month={month} amount={amount} covers={preview.covers} saved={preview.saved} />}
            </Detail>
            <Detail wide={wide} show={noting} title={t("form.notes")}>
              <Textarea value={value.notes} aria-label={t("form.notes")} placeholder={t("form.notesPh")} onChange={(e) => onChange({ notes: e.target.value })} maxLength={1000} />
            </Detail>
          </>
        }
        actions={actions}
      />
    </div>
  );
}
