import type { MoneyIn, Priority, Transaction } from "./types";
import { addTo, dayOf, daysInMonth, monthOf, normalize, round2, sum } from "./utils";

/** What's picked in each filter. Several in one add up (either category); across filters they narrow (and that priority). */
export interface Picked {
  categories: string[];
  /** inside the categories picked, each a `subKey`: a category with any of its own picked keeps to those */
  subcategories: string[];
  priorities: Priority[];
  payments: string[];
}

/**
 * Money in, picked in the same list as the categories: it isn't one (no category is called that), but it's one more thing
 * the list can be narrowed to, alone or with some of them.
 */
export const MONEY_IN = "\nin";
/** Only money in: no expense is listed */
export const onlyMoneyIn = (p: Picked) => p.categories.length === 1 && p.categories[0] === MONEY_IN;

export const NOTHING_PICKED: Picked = { categories: [], subcategories: [], priorities: [], payments: [] };

/** A subcategory with its category: two categories can have one by the same name. "" is the expenses without one. */
export const subKey = (category: string, name: string) => `${category}\n${name}`;
/** The names of the subcategories picked in a category */
export const pickedIn = (p: Picked, category: string) => p.subcategories.filter((k) => k.startsWith(subKey(category, ""))).map((k) => k.slice(category.length + 1));

export const countPicked = (p: Picked) => p.categories.length + p.subcategories.length + p.priorities.length + p.payments.length;

/** Picks one more, or lets it go if it was picked. A category let go takes its subcategories with it. */
export function togglePicked<K extends keyof Picked>(p: Picked, filter: K, value: Picked[K][number]): Picked {
  const now = p[filter] as string[];
  if (!now.includes(value)) return { ...p, [filter]: [...now, value] };
  const next = { ...p, [filter]: now.filter((x) => x !== value) };
  return filter === "categories" ? { ...next, subcategories: p.subcategories.filter((k) => !k.startsWith(subKey(value, ""))) } : next;
}

export interface Scope {
  /** "YYYY-MM", or null for anything else */
  month: string | null;
  /** with no month: only from this day on, and up to this one (a year, an export's period). Neither: all time */
  from?: string;
  to?: string;
}

/** What the Expenses page is about: the month at the top, a whole calendar year ("2025") or all time */
export type ExpenseScope = "month" | "all" | `${number}`;
export const isYear = (scope: string): scope is `${number}` => /^\d{4}$/.test(scope);

export function scopeOf(scope: ExpenseScope, month: string): Scope {
  if (scope === "all") return { month: null };
  return isYear(scope) ? { month: null, from: `${scope}-01-01`, to: `${scope}-12-31` } : { month };
}

const within = (date: string, { month, from, to }: Scope) => (month ? monthOf(date) === month : (!from || date >= from) && (!to || date <= to));

export interface ExpenseFilters extends Picked, Scope {
  /** what's typed in the search, already through normalize() */
  q: string;
}

/** What a category picked can be narrowed to */
export interface SubcategoryChoices {
  category: string;
  /** `name` is "" for the expenses without a subcategory */
  options: { key: string; name: string; total: number }[];
}

/**
 * The Expenses page's list and the choices its filters offer. Categories and payment methods are the ones
 * used in the month (or year, or all time), in an order that holds still while filtering; each category's total is
 * what picking it adds, so it follows the other filters but not the categories picked. The same goes for the
 * subcategories, offered for each category picked once it has more than one.
 */
export function expenseList(transactions: Transaction[], { q, categories, subcategories, priorities, payments, ...period }: ExpenseFilters) {
  const scope = transactions.filter((tx) => within(tx.date, period));
  const others = scope.filter(
    (tx) =>
      (!priorities.length || priorities.includes(tx.priority)) &&
      (!payments.length || payments.includes(tx.payment)) &&
      (!q || normalize(`${tx.description} ${tx.merchant} ${tx.notes} ${tx.subcategory} ${tx.category}`).includes(q)),
  );
  const matching = totalsBy(others, (tx) => tx.category);
  const uses = new Map<string, number>();
  for (const tx of scope) if (tx.payment) addTo(uses, tx.payment, 1);
  const keyOf = (tx: Transaction) => subKey(tx.category, tx.subcategory);
  const matchingSubs = totalsBy(others, keyOf);
  const allSubs = byValue(totalsBy(scope, keyOf));
  const listed = withPicked(byValue(totalsBy(scope, (tx) => tx.category)), categories.filter((c) => c !== MONEY_IN));
  const own = (keys: string[], category: string) => keys.filter((k) => k.startsWith(subKey(category, "")));
  const narrowed = new Set(categories.filter((c) => own(subcategories, c).length > 0));
  const isPicked = (tx: Transaction) => categories.includes(tx.category) && (!narrowed.has(tx.category) || subcategories.includes(keyOf(tx)));
  return {
    rows: categories.length ? others.filter(isPicked) : others,
    /** how many expenses there are before filtering */
    all: scope.length,
    categories: listed.map((name) => ({ name, total: matching.get(name) ?? 0 })),
    subcategories: listed
      .filter((c) => categories.includes(c))
      .map((category): SubcategoryChoices => {
        const options = withPicked(own(allSubs, category), own(subcategories, category)).map((key) => ({ key, name: key.slice(category.length + 1), total: matchingSubs.get(key) ?? 0 }));
        // the ones without a subcategory come last
        return { category, options: [...options.filter((o) => o.name), ...options.filter((o) => !o.name)] };
      })
      .filter((c) => c.options.length > 1 || narrowed.has(c.category)),
    payments: withPicked(byValue(uses), payments),
  };
}

/**
 * The money in listed with them. It has no category, priority or payment method, so picking any of those leaves it out,
 * unless it's picked too. `kind` names its kind, to search by it.
 */
export function listedMoneyIn(moneyIn: MoneyIn[], filters: ExpenseFilters, kind: (m: MoneyIn) => string): MoneyIn[] {
  if (countPicked(filters) > 0 && !filters.categories.includes(MONEY_IN)) return [];
  return moneyIn.filter((m) => within(m.date, filters) && (!filters.q || normalize(`${m.description} ${m.from} ${m.notes} ${kind(m)}`).includes(filters.q)));
}

/** What picking it adds; null when there's none to pick in the month (or year, or all time) */
export function moneyInChoice(moneyIn: MoneyIn[], { q, categories, ...period }: ExpenseFilters, kind: (m: MoneyIn) => string): number | null {
  if (!categories.includes(MONEY_IN) && !moneyIn.some((m) => within(m.date, period))) return null;
  return round2(sum(listedMoneyIn(moneyIn, { ...period, q, categories: [MONEY_IN], subcategories: [], priorities: [], payments: [] }, kind), (m) => m.amount));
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
export function dailyTotals(rows: { date: string; amount: number }[], month: string): number[] {
  const out = Array.from({ length: daysInMonth(month) }, () => 0);
  for (const tx of rows) if (monthOf(tx.date) === month) out[dayOf(tx.date) - 1] += tx.amount;
  return out.map(round2);
}

/** What was spent in each month of the year, January to December. */
export function monthlyTotals(rows: { date: string; amount: number }[], year: string): number[] {
  const out = Array.from({ length: 12 }, () => 0);
  for (const tx of rows) if (tx.date.startsWith(`${year}-`)) out[Number(tx.date.slice(5, 7)) - 1] += tx.amount;
  return out.map(round2);
}
