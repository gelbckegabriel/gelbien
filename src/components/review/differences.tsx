"use client";

import { ArrowRight, ChevronDown, Gift } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import type { Difference, MonthReview } from "@/lib/review";
import type { ExtraSource } from "@/lib/money-goes";
import { cn } from "@/lib/utils";
import { ExtraChip } from "../extra-chip";
import { CategoryIcon } from "../icons";
import { Collapse } from "../ui/collapse";

const rowId = (d: Difference) => (d.commitments ? "commitments" : d.name);

/**
 * What made the difference: how far each category ended from its limit, over it to the right, left over to the left, from
 * the same middle. They add up to the month's own. One opens in place on its why: what's usual, and what the most went on.
 */
export function ReviewDifferences({ r, onExpenses, className }: { r: MonthReview; onExpenses: (category: string) => void; className?: string }) {
  const { t, f } = useI18n();
  const { rows, others } = r.differences;
  // the one that went furthest over is open: that's the first thing to ask about
  const [open, setOpen] = useState<string | null>(() => {
    const first = rows.find((d) => !d.commitments);
    return first && first.diff > 0 ? rowId(first) : null;
  });
  // what came in counts whole in what was saved; in what was spent, only what it covered: either way, it all adds up
  const saved = r.verdict.kind === "saved";
  const extra = saved ? r.ungiven : r.covered;
  if (!rows.length) return null;
  const most = Math.max(...rows.map((d) => Math.abs(d.diff)));
  const signed = (n: number) => `${n > 0 ? "+" : "−"}${f.amount(Math.abs(n))}`;
  return (
    <section className={className}>
      <Title note={t(r.planned > 0 ? "review.d.limits" : "review.d.usual")}>{t("review.d.title")}</Title>
      <ul className="-mx-2">
        {rows.map((d) => (
          <Row key={rowId(d)} d={d} month={r.month} sources={d.commitments ? undefined : r.sources.get(d.name)} most={most} planned={r.planned > 0} signed={signed(d.diff)} open={open === rowId(d)} onToggle={() => setOpen((now) => (now === rowId(d) ? null : rowId(d)))} onExpenses={() => onExpenses(d.name)} />
        ))}
        {others && (
          <li className="tabular flex items-center justify-between gap-3 py-2.5 pl-12 pr-2 text-[13px] text-ink-3">
            {t("review.d.others", { n: others.count })}
            <span>{signed(others.diff)}</span>
          </li>
        )}
        {extra > 0 && r.planned > 0 && (
          <li className="tabular flex min-h-[52px] items-center gap-3 border-t border-line/70 px-2 text-sm">
            <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-extra-soft text-extra">
              <Gift className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 text-ink">{t("dash.extra")}</span>
            <span className="font-medium text-extra">{t(saved ? "review.d.in" : "review.d.covered", { amount: f.amount(extra) })}</span>
          </li>
        )}
      </ul>
    </section>
  );
}

export function Title({ note, children }: { note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-3">
      <h3 className="shrink-0 text-[15px] font-semibold tracking-tight text-ink">{children}</h3>
      {note && <p className="min-w-0 truncate text-[12.5px] text-ink-3">{note}</p>}
    </div>
  );
}

function Row({ d, month, sources, most, planned, signed, open, onToggle, onExpenses }: { d: Difference; month: string; sources?: ExtraSource[]; most: number; planned: boolean; signed: string; open: boolean; onToggle: () => void; onExpenses: () => void }) {
  const { t, f } = useI18n();
  const over = d.diff > 0;
  // more paid on installments and loans than was due isn't overspending
  const tone = over && !d.commitments ? "var(--color-bad)" : "var(--color-good)";
  const name = d.commitments ? t("plans.c.title") : d.name;
  const against = d.limit > 0 ? t(planned ? "review.d.of" : "review.d.usually", { spent: f.amount(d.spent), limit: f.amount(d.limit) }) : t("review.d.noLimit", { spent: f.amount(d.spent) });
  const more = !d.commitments;
  return (
    <li>
      <button
        type="button"
        aria-expanded={more ? open : undefined}
        disabled={!more}
        onClick={onToggle}
        className={cn("tabular flex min-h-[54px] w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/60", more && "hover:bg-white/[0.05]", open && "bg-white/[0.04]")}
      >
        <CategoryIcon icon={d.icon} color={d.color} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-sm leading-snug text-ink">
            <span className="truncate">{name}</span>
            {more && <ChevronDown aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-ink-3 transition-[rotate] duration-300", open && "rotate-180")} />}
          </span>
          <span className="block truncate text-[12.5px] leading-snug text-ink-3">{against}</span>
        </span>
        <span className="grid w-[104px] shrink-0 justify-items-end gap-1.5 sm:w-[128px]">
          <span className={cn("text-sm font-medium leading-none", over && !d.commitments ? "text-bad" : "text-ink")}>{signed}</span>
          {/* from the same middle in every line: over it to the right, left over to the left */}
          <span aria-hidden className="relative block h-[5px] w-full">
            <span className="absolute inset-0 rounded-full bg-white/[0.06]" />
            <span className="absolute inset-y-0 rounded-full" style={{ background: tone, width: `max(3px, ${(Math.abs(d.diff) / most) * 50}%)`, ...(over ? { left: "50%" } : { right: "50%" }) }} />
            <span className="absolute -inset-y-[3px] left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-ink-3" />
          </span>
        </span>
      </button>
      {more && (
        <Collapse show={open}>
          <div className="relative pb-3 pl-12 pr-2 pt-1.5">
            <span aria-hidden className="absolute bottom-3 left-[21px] top-1.5 w-0.5 rounded-full opacity-60" style={{ background: d.color }} />
            {planned && (d.usual !== null || sources) && (
              <p className="tabular flex min-h-5 items-center justify-between gap-3 text-[13px] text-ink-2">
                {d.usual !== null && t("review.d.usualIs", { amount: f.amount(d.usual) })}
                <ExtraChip category={d.name} month={month} spent={d.spent} limit={d.limit} sources={sources} />
              </p>
            )}
            {d.biggest.length > 0 && (
              <ul className="tabular mt-1.5 space-y-1.5 text-[13px]">
                {d.biggest.map((x) => (
                  <li key={x.id} className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-ink">
                      {x.description || x.merchant || x.subcategory || x.category} <span className="text-ink-3">{f.dateShort(x.date)}</span>
                    </span>
                    <span className="shrink-0 text-ink-2">{f.money(x.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
            {d.spent > 0 && (
              <button type="button" onClick={onExpenses} className="mt-2 inline-flex min-h-8 items-center gap-1 rounded-lg text-[13px] font-medium text-gold outline-none transition-colors hover:text-gold-bright focus-visible:ring-2 focus-visible:ring-gold/60">
                {t("review.a.expenses")} <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </Collapse>
      )}
    </li>
  );
}
