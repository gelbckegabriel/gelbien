import { subKey } from "./expense-list";
import type { Dataset } from "./types";
import { addTo } from "./utils";

/** How many things use each name: a category, one of its subcategories (`subKey`), or a payment method */
type Uses = Map<string, number>;

/**
 * What uses a name. Expenses are told apart because they're what's counted beside it; `others` are the recurring payments,
 * the commitments and the money in that was given to a category. Any of them needs it: without it they'd point to nothing.
 */
export interface InUse {
  expenses: Uses;
  others: Uses;
}

const nothing = (): InUse => ({ expenses: new Map(), others: new Map() });

/** What uses each category and subcategory. One paused or stopped counts too: it's still there, and can go on. */
export function categoryUses(ds: Pick<Dataset, "transactions" | "subscriptions" | "plans" | "moneyIn">): InUse {
  const uses = nothing();
  const count = (to: Uses, x: { category: string; subcategory: string }) => {
    addTo(to, x.category, 1);
    if (x.subcategory) addTo(to, subKey(x.category, x.subcategory), 1);
  };
  for (const tx of ds.transactions) count(uses.expenses, tx);
  for (const x of [...ds.subscriptions, ...ds.plans]) count(uses.others, x);
  for (const m of ds.moneyIn) for (const g of m.goes) if (g.category) addTo(uses.others, g.category, 1);
  return uses;
}

/** The same for payment methods */
export function paymentUses(ds: Pick<Dataset, "transactions" | "subscriptions" | "plans">): InUse {
  const uses = nothing();
  for (const tx of ds.transactions) if (tx.payment) addTo(uses.expenses, tx.payment, 1);
  for (const x of [...ds.subscriptions, ...ds.plans]) if (x.payment) addTo(uses.others, x.payment, 1);
  return uses;
}

/** How many expenses use it, and whether anything else does. `name`: null for one that was just added */
export const usedBy = (uses: InUse, name: string | null) => {
  const expenses = name === null ? 0 : (uses.expenses.get(name) ?? 0);
  const others = name === null ? 0 : (uses.others.get(name) ?? 0);
  return { expenses, others, any: expenses + others > 0 };
};
