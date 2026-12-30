"use client";

import { Gift } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { ExtraSource } from "@/lib/money-goes";
import type { MoneyIn } from "@/lib/types";
import { cn, round2, sum } from "@/lib/utils";
import type { CardBodyProps } from "./charts/chart-card";
import { Explained, type ExplainedProps } from "./explained";
import { Badge } from "./ui/misc";

/** What a record is called, and when it came in: enough to find it among the expenses */
function useRecord() {
  const { t, f } = useI18n();
  return { nameOf: (m: MoneyIn) => m.description || m.from || t(`in.kind.${m.kind}`), dateOf: (m: MoneyIn) => f.dateShort(m.date) };
}

/**
 * "+$200" beside a category: the extra money it has this month, over its limit or not. Pointing at it (or tapping it, on a
 * phone) says which records it came from and how much each one gave: the ones said to go to it, and the automatic ones
 * that covered what it went over.
 */
export function ExtraChip({ category, month, spent, limit, sources = [], className, amountClassName }: { category: string; month: string; spent: number; /** with what it was given */ limit: number; sources?: ExtraSource[] } & ChipLook) {
  const { t, f } = useI18n();
  const { nameOf, dateOf } = useRecord();
  if (!sources.length) return null;
  const total = round2(sum(sources, (x) => x.amount));
  const covered = round2(sum(sources, (x) => (x.auto ? x.amount : 0)));
  const given = round2(total - covered);
  const over = round2(spent - limit);
  const usual = round2(limit - given);
  const [one] = sources;
  const vars = { category, month: f.monthName(month) };
  return (
    <Extra
      // a finger-sized target around a small badge
      className="inline-flex shrink-0 rounded-full align-middle after:absolute after:-inset-2.5 after:content-['']"
      amount={total}
      label={t("extra.open", vars)}
      card={{
        // a single one is said by its name; several are listed
        ...(sources.length === 1
          ? { title: nameOf(one.entry), what: `${t("dash.extra")}, ${dateOf(one.entry)}` }
          : { title: t("dash.extra"), rows: sources.map((x) => ({ key: `${x.entry.id} ${x.auto}`, label: `${nameOf(x.entry)}, ${dateOf(x.entry)}`, value: f.amount(x.amount) })) }),
        note: (
          <>
            {given > 0 && <p>{usual > 0 ? t("extra.room", { ...vars, from: f.amount(usual), to: f.amount(limit) }) : t("extra.only", vars)}</p>}
            {covered > 0 && (
              <p className={cn(given > 0 && "mt-1.5")}>
                {t("extra.auto")} {over > covered ? t("extra.stillOver", { ...vars, amount: f.amount(round2(over - covered)) }) : t("extra.allCovered", { amount: f.amount(covered) })}
              </p>
            )}
          </>
        ),
      }}
    >
      <Badge tone="extra" className={cn("tabular px-1.5 py-0", className)}>
        <Gift className="h-3 w-3 shrink-0" aria-hidden />
        <span className={amountClassName}>+{f.amount(total)}</span>
      </Badge>
    </Extra>
  );
}

/**
 * The same for the whole month, from whatever says it (`children`): every record that went to a category, and to which.
 * `planned`: the plan without it; `paid`: how much of it was spent.
 */
export function MonthExtra({ sources, planned, paid, ...trigger }: { sources: ReadonlyMap<string, ExtraSource[]>; planned: number; paid: number } & Trigger) {
  const { t, f } = useI18n();
  const { nameOf } = useRecord();
  const by = new Map<string, { entry: MoneyIn; amount: number; to: string[] }>();
  for (const [name, list] of sources)
    for (const { entry, amount } of list) {
      const had = by.get(entry.id) ?? { entry, amount: 0, to: [] };
      by.set(entry.id, { entry, amount: round2(had.amount + amount), to: had.to.includes(name) ? had.to : [...had.to, name] });
    }
  if (!by.size) return null;
  const records = [...by.values()].sort((a, b) => b.amount - a.amount);
  const total = round2(sum(records, (r) => r.amount));
  return (
    <Extra
      {...trigger}
      amount={total}
      label={t("extra.openMonth")}
      card={{
        title: t("dash.extra"),
        rows: records.map((r) => ({ key: r.entry.id, label: `${nameOf(r.entry)} → ${r.to.join(", ")}`, value: f.amount(r.amount) })),
        note: `${t("extra.added", { amount: f.amount(planned) })} ${paid < total ? t("extra.spent", { amount: f.amount(paid) }) : t("extra.spentAll")}`,
      }}
    />
  );
}

interface ChipLook {
  className?: string;
  /** where the amount gives way to the icon, when there's little room */
  amountClassName?: string;
}

type Trigger = Pick<ExplainedProps, "className" | "style" | "mouseOnly" | "children">;

/** An amount of extra money that says where it came from */
function Extra({ amount, label, card, ...trigger }: { amount: number; label: string; card: Omit<CardBodyProps, "total" | "tone"> } & Trigger) {
  const { f } = useI18n();
  const written = `+${f.amount(amount)}`;
  return <Explained {...trigger} label={`${written}. ${label}`} card={{ ...card, total: written, tone: "extra" }} />;
}
