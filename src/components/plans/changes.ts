/** What else is written when a commitment is saved: its accounts, its installments, and the expenses of its extra payments. */
import { CATEGORY_COLORS } from "@/lib/defaults";
import { estimatedValue } from "@/lib/goals";
import { extraPaymentLink, installmentTransactions, shiftDate } from "@/lib/plans";
import type { Account, Dataset, Mutation, Plan, PlanKind, Prepayment, Transaction } from "@/lib/types";
import { monthOf, round2 } from "@/lib/utils";
import { OWNED } from "./kinds";

/** Gives what's added its id (see useNewIds): the same one each time it's asked for the same thing */
type NewId = (prefix: string, what?: string) => string;

/** What an expense that belongs to a plan takes from it */
const expenseOf = (plan: Plan, stamp = new Date().toISOString()) => ({
  category: plan.category,
  subcategory: plan.subcategory,
  payment: plan.payment,
  type: "variable" as const,
  priority: "important" as const,
  merchant: plan.merchant,
  recurring: false,
  notes: "",
  receiptUrl: "",
  createdAt: stamp,
  updatedAt: stamp,
});

/** The kinds of loan that can have accounts in Goals */
export const hasAccounts = (kind: PlanKind) => kind !== "lease" && kind !== "other";

/** Installments: the plan, and every month's expense at once */
export function installmentChanges(plan: Plan, newId: NewId): Mutation[] {
  let n = 0;
  return [
    { op: "upsertPlan", plan },
    { op: "addTransactions", txs: installmentTransactions(plan, expenseOf(plan), () => newId("t", `installment ${++n}`)) },
  ];
}

/**
 * A new loan's accounts in Goals — what's owed, and what was bought with it — so net worth shows the down
 * payment as equity. Returns the plan linked to the debt, and the accounts to add.
 */
export function withAccounts(plan: Plan, ds: Dataset, { debtName, owed, loss, today, newId }: { debtName: string; owed: number; /** % it loses in value each year */ loss: number; today: string; newId: NewId }): { plan: Plan; changes: Mutation[] } {
  const color = (i: number) => CATEGORY_COLORS[(ds.accounts.length + i) % CATEGORY_COLORS.length];
  // bought about a month before the first payment: with one from before this month, what's owed and owned isn't new
  const bought = shiftDate(plan.firstDate, -1);
  const blank = { institution: "", archived: false, notes: "", depreciation: 0, hadBefore: monthOf(bought) < monthOf(today) };
  const debt: Account = { ...blank, id: newId("acc", "debt"), name: debtName.slice(0, 80), institution: plan.merchant, type: plan.kind === "mortgage" ? "mortgage" : "loan", color: color(1) };
  const changes: Mutation[] = [];
  const balances = [{ accountId: debt.id, date: today, balance: owed }];
  if (OWNED.includes(plan.kind)) {
    // what it's worth today: it may already have lost some (a car)
    const worth = loss > 0 && bought < today ? estimatedValue({ depreciation: loss }, { date: bought, balance: plan.price }, today) : plan.price;
    const asset: Account = { ...blank, id: newId("acc", "asset"), name: plan.name.slice(0, 80), type: "property", color: color(0), depreciation: round2(loss) };
    changes.push({ op: "upsertAccount", account: asset });
    balances.push({ accountId: asset.id, date: today, balance: worth });
  }
  changes.push({ op: "upsertAccount", account: debt }, { op: "saveBalances", balances });
  return { plan: { ...plan, accountId: debt.id }, changes };
}

/** Extra payments taken off a loan: their expenses go too (when they were logged as one) */
export function dropExtraPayments(planId: string, removed: Prepayment[], transactions: Transaction[]): Mutation[] {
  const link = extraPaymentLink(planId);
  const ids = transactions
    .filter((tx) => tx.billId === link && removed.some((x) => x.month === monthOf(tx.date) && Math.abs(x.amount - tx.amount) < 0.005))
    .map((tx) => tx.id);
  return ids.length ? [{ op: "deleteTransactions", ids }] : [];
}

/** An extra payment paid out of the month's money: an expense too, linked apart from the loan's regular payment */
export function extraPaymentExpense(plan: Plan, { date, amount, label, newId }: { date: string; amount: number; label: string; newId: NewId }): Mutation {
  const tx: Transaction = { ...expenseOf(plan), id: newId("t", "extra payment"), date, description: `${plan.name} · ${label}`.slice(0, 500), amount: round2(amount), group: "", prices: [], billId: extraPaymentLink(plan.id) };
  return { op: "addTransaction", tx };
}
