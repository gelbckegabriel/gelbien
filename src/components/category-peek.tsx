"use client";

import { Popover } from "radix-ui";
import { useState } from "react";
import { REST_COLOR } from "@/lib/defaults";
import { budgetStatus, subcategorySpend } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import type { Category, Dataset } from "@/lib/types";
import { cn, round2, sum } from "@/lib/utils";
import { LILAC } from "./entry-switch";
import { CategoryIcon } from "./icons";
import { STATUS_TONE } from "./ui/misc";
import { Sweep } from "./ui/sweep";
import { TapAway } from "./ui/tap-away";

const TONE_TEXT = { good: "text-good", warn: "text-warn", bad: "text-bad", gold: "text-gold" } as const;
// the category's own colour, fainter for each smaller subcategory
export const SHADES = ["ff", "c8", "9a", "72", "52", "3a"];
const TOP = SHADES.length;

/**
 * A category's icon that opens a small card about its month: what each subcategory took, as one bar
 * against the limit, how far over or under the plan it is, and how much of the income it takes.
 */
export function CategoryPeek({
  ds,
  month,
  category,
  limit,
  committed,
  covered = 0,
  given = 0,
  income,
  size,
  className,
}: {
  ds: Pick<Dataset, "transactions" | "plans" | "settings">;
  month: string;
  category: Category;
  /** the limit as shown on the row (while it's being edited, too) */
  limit: number;
  /** installments and loan payments in this category: they're the Commitments line's */
  committed: number;
  /** what the month's money in paid of its overspending (coverOverspending) */
  covered?: number;
  /** what money in gave it this month: in `limit` already */
  given?: number;
  /** the take-home pay, for the share of it the limit takes (or what was spent, without one); 0 when it isn't set */
  income: number;
  /** the icon's */
  size?: "sm" | "md";
  className?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <TapAway open={open} onClose={() => setOpen(false)} />
      <Popover.Trigger
        aria-label={t("budget.peek.open", { category: category.name })}
        className={cn(
          "group/peek relative z-10 cursor-pointer rounded-xl outline-none transition-[scale] duration-200 ease-out hover:scale-110 active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60 data-[state=open]:ring-2 data-[state=open]:ring-white/20",
          className,
        )}
      >
        {/* a little shake on hover says it opens something (the row itself goes to the expenses) */}
        <span className="block group-hover/peek:motion-safe:animate-wiggle">
          <CategoryIcon icon={category.icon} color={category.color} size={size} />
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          className="z-[80] w-[min(17rem,calc(100vw-1.5rem))] origin-[var(--radix-popover-content-transform-origin)] rounded-2xl border border-line-strong bg-[#16161b] p-3.5 shadow-2xl shadow-black/60 data-[side=bottom]:animate-pop-in data-[side=top]:animate-pop-in-up motion-reduce:animate-none"
        >
          <Popover.Arrow width={14} height={7} className="fill-[#16161b]" />
          {/* only worked out while it's open */}
          <PeekBody ds={ds} month={month} category={category} limit={limit} committed={committed} covered={covered} given={given} income={income} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function PeekBody({
  ds,
  month,
  category,
  limit,
  committed,
  covered,
  given,
  income,
}: {
  ds: Pick<Dataset, "transactions" | "plans" | "settings">;
  month: string;
  category: Category;
  limit: number;
  committed: number;
  covered: number;
  given: number;
  income: number;
}) {
  const { t, f } = useI18n();
  const all = subcategorySpend(ds, month, category.name);
  const spent = round2(sum(all, (s) => s.amount));
  const count = sum(all, (s) => s.count);
  // refunds bigger than what was spent in a subcategory can't be drawn: listed, not in the bar
  const shown = all.filter((s) => s.amount > 0);
  const parts =
    shown.length > TOP
      ? [...shown.slice(0, TOP - 1), { name: t("common.rest"), amount: round2(sum(shown.slice(TOP - 1), (s) => s.amount)), rest: true }]
      : shown;
  const listed = [...parts, ...all.filter((s) => s.amount < 0)];
  const drawn = sum(parts, (s) => s.amount);
  const scale = Math.max(limit, drawn, 0.01);
  const status = budgetStatus(spent, limit, ds.settings.warnAt);
  const color = (i: number, rest?: boolean) => (rest ? REST_COLOR : `${category.color}${SHADES[i] ?? SHADES[TOP - 1]}`);

  // of the income: what the plan gives it, or without a limit what it took
  const share =
    income > 0 && limit > 0
      ? t("budget.peek.shareLimit", { pct: f.share(limit, income) })
      : income > 0 && spent > 0
        ? t("budget.peek.shareSpent", { pct: f.share(spent, income) })
        : null;

  return (
    <div className="text-xs">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 text-sm font-medium leading-snug text-ink [overflow-wrap:anywhere]">{category.name}</p>
        {limit > 0 ? (
          <span className={cn("shrink-0 whitespace-nowrap font-medium", TONE_TEXT[STATUS_TONE[status]])}>
            {spent > limit ? t("budget.peek.over", { amount: f.amount(round2(spent - limit)) }) : t("budget.peek.left", { amount: f.amount(round2(limit - spent)) })}
          </span>
        ) : (
          <span className="shrink-0 whitespace-nowrap text-ink-3">{t("budget.peek.noLimit")}</span>
        )}
      </div>

      {listed.length === 0 ? (
        <p className="mt-2 text-ink-3">{t("budget.peek.nothing", { month: f.monthName(month) })}</p>
      ) : (
        <>
          {/* one bar: each subcategory's share of the limit (or of the spending, past it) */}
          <div className="relative mt-2.5" role="img" aria-label={t("budget.peek.barLabel", { spent: f.amount(spent), limit: f.amount(limit) })}>
            <div className="h-2 overflow-hidden rounded-full bg-white/5">
              {drawn > 0 && (
                <Sweep delay={0.08} className="h-full rounded-full" contentClassName="flex gap-[2px]" style={{ width: `${(drawn / scale) * 100}%` }}>
                  {parts.map((s, i) => (
                    <span key={s.name || "-"} className="h-full" style={{ width: `${(s.amount / drawn) * 100}%`, background: color(i, "rest" in s) }} />
                  ))}
                </Sweep>
              )}
            </div>
            {limit > 0 && drawn > limit && (
              <span aria-hidden className="absolute -bottom-1 -top-1 w-0.5 -translate-x-1/2 rounded-full bg-ink" style={{ left: `${(limit / scale) * 100}%` }} />
            )}
          </div>

          <ul className="mt-3 space-y-1.5">
            {listed.map((s, i) => (
              <li key={`${s.name}|${i}`} className="flex items-baseline gap-2">
                {/* a long name goes on to another line, it's never cut */}
                <span className="h-2 w-2 shrink-0 rounded-[3px]" style={{ background: s.amount > 0 ? color(i, "rest" in s) : "transparent", boxShadow: s.amount > 0 ? undefined : `inset 0 0 0 1px ${category.color}80` }} />
                <span className={cn("min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]", s.name ? "text-ink-2" : "italic text-ink-3")}>{s.name || t("budget.peek.noSub")}</span>
                <span className={cn("tabular shrink-0 whitespace-nowrap", s.amount < 0 ? "text-good" : "text-ink")}>{f.amount(s.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {(count > 0 || share || committed > 0 || covered > 0 || given > 0) && (
        <div className="mt-3 space-y-0.5 border-t border-line/60 pt-2.5 text-[11px] text-ink-3">
          {count > 0 && (
            <p>
              {limit > 0 ? `${t("budget.peek.ofLimit", { spent: f.amount(spent), limit: f.amount(limit) })} · ` : ""}
              {t(count === 1 ? "budget.peek.countOne" : "budget.peek.count", { count })}
            </p>
          )}
          {share && <p style={{ color: LILAC }}>{share}</p>}
          {given > 0 && <p className="text-extra">{t("budget.peek.given", { amount: f.amount(given) })}</p>}
          {covered > 0 && <p className="text-extra">{t("budget.coveredBy", { amount: f.amount(covered) })}</p>}
          {committed > 0 && <p>{t("budget.peek.committed", { amount: f.amount(committed) })}</p>}
        </div>
      )}
    </div>
  );
}
