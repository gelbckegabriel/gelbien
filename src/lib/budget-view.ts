/**
 * How the Budget page reads a month: each category against its limit, with its bills still to come, and
 * which ones deserve a place at the top. Pure, so the page only has to draw it.
 */
import type { BillCharge } from "./bills";
import { categoryPace, type MonthSummary } from "./finance";
import type { Dataset } from "./types";
import { round2, sum, todayISO } from "./utils";

/** Past this share of its limit, a category needs a look */
export const LOOK_SHARE = 1.3;
/** …or past its limit by this share of the whole plan: 20% over on the rent is a lot of money */
export const LOOK_OF_PLAN = 0.02;

/** Whether a category went off its budget for real — not a few dollars past it. `used` counts the bills still to come. */
export function needsLook(used: number, limit: number, planned: number): boolean {
  const over = round2(used - limit);
  return limit > 0 && over > 0 && (used > limit * LOOK_SHARE || over > planned * LOOK_OF_PLAN);
}

/**
 * What to say about a category, if anything:
 * covered — over, and the month's extra money paid for all of it (partly: for some of it);
 * over — spent past its limit; short — it will be, once its bills are paid;
 * close — nearly all used, and not because of bills that were planned for.
 */
export type RowNote = "covered" | "partly" | "over" | "short" | "close";

export interface BudgetRow {
  name: string;
  color: string;
  icon: string;
  limit: number;
  /** without installments and loans, which are the Commitments' */
  spent: number;
  /** its bills still to pay this month, and which */
  bills: number;
  billNames: string[];
  /** what's left of the limit once those are paid; negative when it's over */
  left: number;
  /** what the month's extra money paid of its overspending */
  covered: number;
  note: RowNote | null;
  look: boolean;
}

export interface BudgetRows {
  /** well past their limit, the furthest first */
  look: BudgetRow[];
  /** the others, the most left first */
  fine: BudgetRow[];
  /** no limit, but something was spent */
  open: BudgetRow[];
  /** no limit and nothing spent */
  empty: BudgetRow[];
}

export interface BudgetRowsInput {
  categories: { name: string; color: string; icon: string }[];
  /** limits by category */
  limits: Record<string, number>;
  /** spent by category, without installments and loans */
  spent: ReadonlyMap<string, number>;
  /** bills this month with nothing logged yet (committedBills) */
  committed: BillCharge[];
  /** what extra money covered, by category (coverOverspending) */
  covered: ReadonlyMap<string, number>;
  /** the whole plan, commitments included */
  planned: number;
  /** where each category would be by today (categoryPace); none for a month that's over or hasn't started */
  pace?: ReadonlyMap<string, number>;
  /** the share of a limit that counts as close */
  warnAt: number;
}

/** Every category as the Budget page shows it, in the group it belongs to */
export function budgetRows({ categories, limits, spent, committed, covered, planned, pace, warnAt }: BudgetRowsInput): BudgetRows {
  const out: BudgetRows = { look: [], fine: [], open: [], empty: [] };
  for (const c of categories) {
    const limit = Math.max(0, limits[c.name] ?? 0);
    const gone = spent.get(c.name) ?? 0;
    // a loan's payment is a commitment, whatever its category
    const due = committed.filter((x) => !x.plan && x.sub.category === c.name);
    const bills = round2(sum(due, (x) => x.sub.amount));
    const used = round2(gone + bills);
    const over = round2(gone - limit);
    const paid = covered.get(c.name) ?? 0;
    const row: BudgetRow = {
      name: c.name,
      color: c.color,
      icon: c.icon,
      limit,
      spent: gone,
      bills,
      billNames: [...new Set(due.map((x) => x.sub.name))],
      left: round2(limit - used),
      covered: paid,
      note: null,
      // what extra money paid for isn't off the budget
      look: needsLook(round2(used - paid), limit, planned),
    };
    if (!limit) {
      (gone !== 0 || bills > 0 ? out.open : out.empty).push(row);
      continue;
    }
    if (over > 0) row.note = paid >= over ? "covered" : paid > 0 ? "partly" : "over";
    else if (used > limit) row.note = "short";
    else if (pace && gone > 0 && used >= limit * warnAt && gone > (pace.get(c.name) ?? Infinity) + 1) row.note = "close";
    (row.look ? out.look : out.fine).push(row);
  }
  out.look.sort((a, b) => a.left - b.left);
  out.fine.sort((a, b) => b.left - a.left);
  out.open.sort((a, b) => b.spent - a.spent);
  return out;
}

/** The same for a month as it's saved, away from the Budget page (the dashboard): the same categories need a look on both */
export function savedRows(ds: Dataset, s: MonthSummary, committed: BillCharge[], today = todayISO()): BudgetRows {
  const limits = Object.fromEntries(s.byCategory.map((c) => [c.name, c.budget]));
  return budgetRows({
    categories: s.byCategory,
    limits,
    spent: new Map(s.byCategory.map((c) => [c.name, c.own])),
    committed,
    covered: s.cover.covered,
    planned: s.budgetTotal,
    pace: s.isCurrent ? categoryPace(ds, s.month, limits, s.elapsed, today) : undefined,
    warnAt: ds.settings.warnAt || 0.85,
  });
}
