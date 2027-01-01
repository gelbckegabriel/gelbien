"use client";

import { StickyNote } from "lucide-react";
import { useMemo, useState, type Ref } from "react";
import { MONEY_IN_LOOK } from "@/lib/defaults";
import { summarizeMonth } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { AUTO, goesOf, SAVED } from "@/lib/money-goes";
import { MONEY_IN_KINDS, type Dataset, type MoneyIn, type MoneyInKind } from "@/lib/types";
import { cn, isValidISODate, monthOf, parseAmount, round2, sum, todayISO } from "@/lib/utils";
import { ExtraSplit } from "../extra-split";
import { Textarea } from "../ui/form";
import { DateField, TextField } from "./cells";
import { Detail, Extras } from "./extras";
import { GoesField, GoesLines } from "./goes-to";
import { Picker, type StripHandle } from "./picker";
import { SumAmount } from "./sum-amount";
import { Ticket } from "./ticket";
import type { MoneyInDraft } from "./use-money-in";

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
  // one that was hidden since stays while it's the one picked
  const categories = ds.categories.filter((c) => !c.archived || value.goes.lines.some((l) => l.category === c.name));

  const goes = useMemo(() => goesOf(value.goes, round2(amount)), [value.goes, amount]);
  // what this entry does in its month, on top of the money in already there: the month without it, and with it
  const preview = useMemo(() => {
    if (!(amount > 0)) return null;
    const others = ds.moneyIn.filter((m) => m.id !== editingId);
    const entry: MoneyIn = { id: "preview", date: `${month}-01`, amount: round2(amount), kind: "other", from: "", description: "", notes: "", createdAt: "", updatedAt: "", goes, prices: [] };
    const [before, after] = [others, [...others, entry]].map((moneyIn) => {
      const s = summarizeMonth({ ...ds, moneyIn }, month);
      return { s, ...s.cover };
    });
    const covers = after.s.byCategory
      .map((c) => {
        const had = before.covered.get(c.name) ?? 0;
        return { name: c.name, icon: c.icon, color: c.color, over: round2(c.own - c.budget - had), amount: round2((after.covered.get(c.name) ?? 0) - had) };
      })
      .filter((c) => c.amount > 0)
      .sort((a, b) => b.amount - a.amount);
    return { before, covers, saved: round2(after.saved - before.saved) };
  }, [ds, month, amount, editingId, goes]);
  const auto = value.goes.to === AUTO;

  const covered = preview && auto ? round2(sum(preview.covers, (c) => c.amount)) : 0;
  const saved = sum(goes.filter((g) => !g.category), (g) => g.amount);
  const named = goes.filter((g) => g.category);
  const said = () => {
    if (value.goes.to === SAVED) return t("in.goes.saved");
    // to categories, with no amount yet: which ones
    if (!auto) {
      if (!named.length) return value.goes.lines.map((l) => l.category).join(", ");
      if (named.length === 1 && !saved) return named[0].category;
      return [...named.map((g) => t("in.goes.part", { amount: f.amount(g.amount), name: g.category })), ...(saved ? [t("in.goes.savedPart", { amount: f.amount(saved) })] : [])].join(", ");
    }
    if (!preview) return t("in.goes.hint");
    if (!covered) return t("in.goes.saved");
    return preview.saved > 0 ? t("in.goes.both", { covered: f.amount(covered), saved: f.amount(preview.saved) }) : t("in.goes.covers");
  };
  /** what an amount does to a category's month: covers what it went over, or makes room */
  const noteOf = (name: string, given: number) => {
    const s = preview?.before.s;
    if (!s) return null;
    if (!s.budgetTotal) return t("in.goes.noPlan");
    const c = s.byCategory.find((x) => x.name === name);
    const limit = c?.budget ?? 0;
    const over = limit > 0 ? round2((c?.own ?? 0) - limit) : 0;
    if (over > 0) return given >= over ? t("in.split.covered", { over: f.amount(over) }) : t("in.split.partly", { over: f.amount(over), left: f.amount(round2(over - given)) });
    return t("in.goes.room", { from: f.amount(limit), to: f.amount(round2(limit + given)) });
  };
  const picker = {
    items: MONEY_IN_KINDS.map((k) => ({ value: k, name: t(`in.kind.${k}`), ...MONEY_IN_LOOK[k] })),
    value: value.kind,
    onPick: (kind: string) => onChange({ kind: kind as MoneyInKind }),
    label: t("in.kindLabel"),
  };

  // from grandma for Christmas, except for the ones that never are
  const own = value.kind === "bonus" || value.kind === "taxRefund" ? value.kind : null;
  const like = own ? { from: t(`in.${own}.fromPh`), what: t(`in.${own}.descriptionPh`, { year: Number(todayISO().slice(0, 4)) - 1 }) } : { from: t("in.fromPh"), what: t("in.descriptionPh") };

  return (
    <div data-entry style={{ ["--entry-tint" as string]: MONEY_IN_LOOK[value.kind].color }}>
      <Picker swipe={swipe} strip={strip} {...picker} moreLabel={{ more: t("form.more"), all: t("in.kindLabel") }} />
      <Ticket
        wide={wide}
        name={t(`in.kind.${value.kind}`)}
        amount={
          <SumAmount
            ref={amountRef}
            id="in-amount"
            value={value.amount}
            prices={value.prices}
            onChange={onChange}
            item={{ value: value.kind, name: t(`in.kind.${value.kind}`), ...MONEY_IN_LOOK[value.kind] }}
            wide={wide}
            phone={swipe}
            size={wide ? "5.75rem" : "3.25rem"}
            invalid={!!error}
            className="text-extra"
            autoFocus={autoFocus}
          />
        }
        notes={error && <p className={cn("text-xs text-bad", wide ? "pt-4" : "pt-2.5")}>{error}</p>}
        words={
          <>
            <TextField wide={wide} title={t("in.from")} value={value.from} placeholder={like.from} onChange={(e) => onChange({ from: e.target.value })} maxLength={160} />
            <TextField wide={wide} title={t("form.what")} value={value.description} placeholder={like.what} onChange={(e) => onChange({ description: e.target.value })} maxLength={200} />
          </>
        }
        factsClassName={wide ? undefined : "grid-cols-[1fr_2fr]"}
        facts={
          <>
            <DateField wide={wide} phone={swipe} title={t("form.when")} value={value.date} max={todayISO()} onChange={(date) => onChange({ date })} />
            <GoesField wide={wide} className={wide ? "col-span-2" : undefined} categories={categories} value={value.goes} onChange={(to) => onChange({ goes: to })}>
              {said()}
            </GoesField>
          </>
        }
        extras={<Extras wide={wide} items={[{ key: "note", label: t("form.x.note"), icon: <StickyNote strokeWidth={1.8} />, on: noting || !!value.notes, onToggle: () => setNoting((n) => !n) }]} />}
        details={
          <>
            <Detail wide={wide} show={value.goes.to === "categories"}>
              <GoesLines categories={categories} lines={value.goes.lines} total={round2(amount)} noteOf={noteOf} onChange={(lines) => onChange({ goes: { to: "categories", lines } })} />
            </Detail>
            {/* each category it covers by itself; nothing to add when all of it is saved */}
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
