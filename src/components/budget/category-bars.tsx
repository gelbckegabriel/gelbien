"use client";

import { ChevronRight } from "lucide-react";
import { motion } from "motion/react";
import { Fragment } from "react";
import type { BudgetRow, BudgetRows } from "@/lib/budget-view";
import { useI18n } from "@/lib/i18n";
import type { Category, Dataset } from "@/lib/types";
import { cn, round2 } from "@/lib/utils";
import { CategoryPeek } from "../category-peek";
import { CoveredBadge } from "../covered-badge";
import { GuardedLink } from "../shell/unsaved";
import { Button } from "../ui/button";
import { fadeUp } from "../ui/card";
import { Ink, stripes } from "./ink";

export interface CategoryBarsProps {
  ds: Dataset;
  month: string;
  rows: BudgetRows;
  /** installments and loans by category: the icon's card says they're counted apart */
  committedBy: ReadonlyMap<string, number>;
  /** what the month's money in was: "Christmas gift" */
  sources: string[];
  /** the month is over: nothing is still to come */
  past: boolean;
  /** to where the limits are set */
  onPlan: () => void;
}

/**
 * The month's categories, each a bar filled with its colour by what was spent. The ones that really went off
 * their budget are at the top (see needsLook); a few dollars over is said on the bar, in its place.
 */
export function CategoryBars(props: CategoryBarsProps) {
  const { t } = useI18n();
  const { rows, past } = props;
  const legend = !past && [...rows.look, ...rows.fine].some((r) => r.bills > 0) && <Legend />;
  return (
    <>
      {rows.look.length > 0 && (
        <motion.section variants={fadeUp}>
          <Heading title={t("budget.look.title")} note={t("budget.look.note")} aside={legend} />
          <Bars {...props} list={rows.look} tall />
        </motion.section>
      )}
      {rows.fine.length > 0 && (
        <motion.section variants={fadeUp}>
          <Heading title={t("budget.fine.title")} note={t(past ? "budget.fine.notePast" : "budget.fine.note")} aside={rows.look.length === 0 && legend} />
          <Bars {...props} list={rows.fine} />
        </motion.section>
      )}
      {(rows.open.length > 0 || rows.empty.length > 0) && (
        <motion.section variants={fadeUp} className={cn(rows.open.length > 0 ? "" : "!mt-2")}>
          {rows.open.length > 0 && (
            <>
              <Heading title={t("budget.open.title")} />
              <Bars {...props} list={rows.open} />
            </>
          )}
          {rows.empty.length > 0 && <NoLimit rows={rows.empty} onPlan={props.onPlan} className={rows.open.length > 0 ? "mt-2" : ""} />}
        </motion.section>
      )}
    </>
  );
}

function Heading({ title, note, aside }: { title: string; note?: string; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-0.5 pb-3 pt-3">
      <h2 className="text-[17px] font-semibold tracking-tight text-ink">{title}</h2>
      {note && <p className="text-[13px] text-ink-3 max-sm:w-full">{note}</p>}
      {aside}
    </div>
  );
}

function Legend() {
  const { t } = useI18n();
  return (
    <p className="flex gap-4 text-[12.5px] text-ink-3 sm:ml-auto">
      {[
        { label: t("budget.legend.spent"), background: "var(--color-ink-2)" },
        { label: t("budget.legend.bills"), background: "repeating-linear-gradient(135deg, #bdb8adcc 0 2.5px, #bdb8ad33 2.5px 5px)" },
      ].map((x) => (
        <span key={x.label} className="flex items-center gap-1.5 whitespace-nowrap">
          <span aria-hidden className="h-[9px] w-3.5 rounded-[3px]" style={{ background: x.background }} /> {x.label}
        </span>
      ))}
    </p>
  );
}

function Bars({ ds, month, committedBy, sources, past, list, tall }: CategoryBarsProps & { list: BudgetRow[]; tall?: boolean }) {
  const cats = new Map(ds.categories.map((c) => [c.name, c]));
  return (
    // one that needs a look takes the whole width
    <ul className={cn("grid grid-cols-[minmax(0,1fr)] gap-2", !(tall && list.length === 1) && "lg:grid-cols-2")}>
      {list.map((row, i) => (
        <Bar
          key={row.name}
          ds={ds}
          month={month}
          row={row}
          category={cats.get(row.name) ?? ({ name: row.name, icon: row.icon, color: row.color } as Category)}
          committed={committedBy.get(row.name) ?? 0}
          sources={sources}
          past={past}
          tall={tall}
          delay={Math.min(i, 8) * 0.03}
        />
      ))}
    </ul>
  );
}

function Bar({
  ds,
  month,
  row,
  category,
  committed,
  sources,
  past,
  tall,
  delay,
}: {
  ds: Dataset;
  month: string;
  row: BudgetRow;
  category: Category;
  committed: number;
  sources: string[];
  past: boolean;
  tall?: boolean;
  delay: number;
}) {
  const { t, f } = useI18n();
  const { limit, left, note } = row;
  const covered = note === "covered";
  const bills = `${row.billNames.slice(0, 2).join(", ")}${row.billNames.length > 2 ? ` +${row.billNames.length - 2}` : ""}`;
  const said =
    note === "covered"
      ? t("budget.row.covered")
      : note === "partly"
        ? t("budget.row.partly", { amount: f.amount(row.covered) })
        : note === "over"
          ? t("budget.row.over")
          : note === "short"
            ? t("budget.row.short", { bills })
            : note === "close" && !past
              ? t("budget.row.close")
              : null;
  const paid = row.covered > 0;

  return (
    // the icon opens a small card of what went into it; the rest of the bar, its expenses
    <li
      className={cn(
        "group/bar relative isolate flex items-center gap-3 overflow-hidden rounded-2xl bg-surface pl-3 pr-2.5 transition-colors duration-200 has-[a:hover]:bg-surface-2",
        tall ? "min-h-[66px] py-2.5" : "min-h-14 py-2",
      )}
    >
      {limit > 0 ? (
        <Ink color={row.color} limit={limit} spent={row.spent} bills={past ? 0 : row.bills} covered={covered} delay={delay} />
      ) : (
        row.bills > 0 && <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: stripes(row.color) }} />
      )}
      {/* over the colours: the bar's edge */}
      <span aria-hidden className={cn("pointer-events-none absolute inset-0 rounded-2xl", limit > 0 ? "border border-line" : "border border-dashed border-line-strong")} />
      <CategoryPeek ds={ds} month={month} category={category} limit={limit} committed={committed} covered={row.covered} size="sm" />
      <div className="min-w-0 flex-1">
        <GuardedLink
          href={`/expenses?category=${encodeURIComponent(row.name)}`}
          title={t("budget.plan.viewExpenses", { category: row.name })}
          className="line-clamp-2 [overflow-wrap:anywhere] text-[14.5px] leading-snug text-ink outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-gold/60"
        >
          {row.name}
        </GuardedLink>
        {said &&
          (paid ? (
            <CoveredBadge category={row.name} month={month} spent={row.spent} limit={limit} covered={row.covered} sources={sources}>
              <span className="line-clamp-2 [overflow-wrap:anywhere] text-[12.5px] leading-snug text-ink-2 underline decoration-ink-3/50 decoration-dotted underline-offset-[3px]">{said}</span>
            </CoveredBadge>
          ) : (
            <p className="line-clamp-2 [overflow-wrap:anywhere] text-[12.5px] leading-snug text-ink-2">{said}</p>
          ))}
      </div>
      <p className="tabular pointer-events-none relative shrink-0 text-right leading-snug">
        {limit > 0 ? (
          <>
            <span
              className={cn(
                "block font-semibold",
                tall ? "text-lg" : "text-[15px]",
                left < 0 ? (covered ? "text-extra" : row.look ? "text-bad" : "text-warn") : note === "close" && !past ? "text-warn" : "text-ink",
              )}
            >
              {left < 0 && "−"}
              {f.money(Math.abs(left))}
            </span>
            <span className="block text-xs text-ink-3">{t("budget.row.of", { limit: f.amount(limit) })}</span>
          </>
        ) : (
          <span className="block text-[15px] font-semibold text-ink">{t("budget.plan.spent", { amount: f.amount(round2(row.spent)) })}</span>
        )}
      </p>
      <ChevronRight aria-hidden className="pointer-events-none relative h-4 w-4 shrink-0 text-ink-3 transition-colors group-has-[a:hover]/bar:text-ink" />
    </li>
  );
}

/** Categories nobody set a limit for, and with nothing spent: one line for all of them */
function NoLimit({ rows, onPlan, className }: { rows: BudgetRow[]; onPlan: () => void; className?: string }) {
  const { t } = useI18n();
  const shown = rows.length > 3 ? rows.slice(0, 2) : rows;
  const names = shown.map((r, i) => (
    <Fragment key={r.name}>
      {i > 0 && ", "}
      {r.name}
    </Fragment>
  ));
  // the sentence around the names, so each language puts them where it does
  const [before, after] = t(rows.length === 1 ? "budget.none.one" : rows.length > shown.length ? "budget.none.more" : "budget.none.many", { names: "\u0000", count: rows.length - shown.length }).split(
    "\u0000",
  );
  return (
    <div className={cn("flex items-center gap-3 rounded-2xl border border-dashed border-line-strong py-2 pl-4 pr-2", className)}>
      <p className="min-w-0 flex-1 text-[13.5px] leading-snug text-ink-3">
        {before}
        {names}
        {after}
      </p>
      <Button size="sm" variant="ghost" onClick={onPlan} className="text-gold-bright hover:text-gold-bright">
        {t("budget.none.set")}
      </Button>
    </div>
  );
}
