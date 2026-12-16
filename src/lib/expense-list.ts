import type { MoneyIn, Priority, Transaction } from "./types";
import { daysInMonth, monthOf, normalize, round2 } from "./utils";

/** What's picked in each filter. Several in one add up (either category); across filters they narrow (and that priority). */
export interface Picked {
  categories: string[];
  priorities: Priority[];
  payments: string[];
}

export const NOTHING_PICKED: Picked = { categories: [], priorities: [], payments: [] };

export const countPicked = (p: Picked) => p.categories.length + p.priorities.length + p.payments.length;

/** Picks one more, or lets it go if it was picked. */
export function togglePicked<K extends keyof Picked>(p: Picked, filter: K, value: Picked[K][number]): Picked {
  const now = p[filter] as string[];
  return { ...p, [filter]: now.includes(value) ? now.filter((x) => x !== value) : [...now, value] };
}

export interface Scope {
  /** "YYYY-MM", or null for all time */
  month: string | null;
  /** with no month: only from this day on, and up to this one (an export's period) */
  from?: string;
  to?: string;
}

const within = (date: string, { month, from, to }: Scope) => (month ? monthOf(date) === month : (!from || date >= from) && (!to || date <= to));

export interface ExpenseFilters extends Picked, Scope {
  /** what's typed in the search, already through normalize() */
  q: string;
}

/**
 * The Expenses page's list and the choices its filters offer. Categories and payment methods are the ones
 * used in the month (or all time), in an order that holds still while filtering; each category's total is
 * what picking it adds, so it follows the other filters but not the categories picked.
 */
export function expenseList(transactions: Transaction[], { q, categories, priorities, payments, ...period }: ExpenseFilters) {
  const scope = transactions.filter((tx) => within(tx.date, period));
  const others = scope.filter(
    (tx) =>
      (!priorities.length || priorities.includes(tx.priority)) &&
      (!payments.length || payments.includes(tx.payment)) &&
      (!q || normalize(`${tx.description} ${tx.merchant} ${tx.notes} ${tx.subcategory} ${tx.category}`).includes(q)),
  );
  const matching = totalsBy(others, (tx) => tx.category);
  const uses = new Map<string, number>();
  for (const tx of scope) if (tx.payment) uses.set(tx.payment, (uses.get(tx.payment) ?? 0) + 1);
  return {
    rows: categories.length ? others.filter((tx) => categories.includes(tx.category)) : others,
    /** how many expenses there are before filtering */
    all: scope.length,
    categories: withPicked(byValue(totalsBy(scope, (tx) => tx.category)), categories).map((name) => ({ name, total: matching.get(name) ?? 0 })),
    payments: withPicked(byValue(uses), payments),
  };
}

/**
 * The money in listed with them. It has no category, priority or payment method, so picking any of those
 * leaves it out. `kind` names its kind, to search by it.
 */
export function listedMoneyIn(moneyIn: MoneyIn[], filters: ExpenseFilters, kind: (m: MoneyIn) => string): MoneyIn[] {
  if (countPicked(filters) > 0) return [];
  return moneyIn.filter((m) => within(m.date, filters) && (!filters.q || normalize(`${m.description} ${m.from} ${m.notes} ${kind(m)}`).includes(filters.q)));
}

function totalsBy(txs: Transaction[], key: (tx: Transaction) => string) {
  const out = new Map<string, number>();
  for (const tx of txs) out.set(key(tx), round2((out.get(key(tx)) ?? 0) + tx.amount));
  return out;
}

const byValue = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);

// a link can pick one that has nothing this month: it's still listed, to be seen and unpicked
const withPicked = (names: string[], picked: string[]) => [...names, ...picked.filter((x) => !names.includes(x))];

/** What was spent on each day of the month, first to last. */
export function dailyTotals(rows: Transaction[], month: string): number[] {
  const out = Array.from({ length: daysInMonth(month) }, () => 0);
  for (const tx of rows) if (monthOf(tx.date) === month) out[Number(tx.date.slice(8, 10)) - 1] += tx.amount;
  return out.map(round2);
}
