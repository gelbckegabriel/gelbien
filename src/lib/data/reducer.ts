import { limitsToKeep, replaces } from "../plan-months";
import { inOrder } from "../reorder";
import type { Dataset, Mutation } from "../types";
import { byDate, newestFirst } from "../utils";
import { hasCategories, hasPayments } from "./renames";

interface WithId {
  id: string;
}

/** `list` with `item` over the one with its id, in the same place; at the end when it's new */
const upsert = <T extends WithId>(list: T[], item: T): T[] => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]);

const without = <T extends WithId>(list: T[], id: string): T[] => list.filter((x) => x.id !== id);

/** `items` and the rest of `list`, newest first. One that was there already is replaced. */
function addDated<T extends WithId & { date: string; createdAt: string }>(list: T[], items: T[]): T[] {
  const ids = new Set(items.map((x) => x.id));
  return [...items, ...list.filter((x) => !ids.has(x.id))].sort(newestFirst);
}

/**
 * Apply a mutation to an in-memory dataset. Used for optimistic updates (Google
 * mode) and as the actual write path in demo mode — so both behave identically.
 * The server does the same to the sheet's rows: see applyMutation (sheets.ts).
 */
export function applyMutationToDataset(ds: Dataset, m: Mutation): Dataset {
  switch (m.op) {
    case "addTransaction":
      return { ...ds, transactions: addDated(ds.transactions, [m.tx]) };
    case "updateTransaction": {
      const isThere = ds.transactions.some((t) => t.id === m.tx.id);
      return { ...ds, transactions: isThere ? upsert(ds.transactions, m.tx).sort(newestFirst) : addDated(ds.transactions, [m.tx]) };
    }
    case "deleteTransaction":
      return { ...ds, transactions: without(ds.transactions, m.id) };
    case "addTransactions":
      return { ...ds, transactions: addDated(ds.transactions, m.txs) };
    case "deleteTransactions": {
      const ids = new Set(m.ids);
      return { ...ds, transactions: ds.transactions.filter((t) => !ids.has(t.id)) };
    }
    case "saveTransactionGroup":
      return { ...ds, transactions: addDated(ds.transactions.filter((t) => t.group !== m.group), m.txs) };
    case "deleteTransactionGroup":
      return { ...ds, transactions: ds.transactions.filter((t) => t.group !== m.group) };
    case "saveCategories": {
      const { categories, renames, subRenames = [] } = m;
      if ((!renames.length && !subRenames.length) || hasCategories(ds.categories, categories)) return { ...ds, categories };
      const rename = (name: string) => renames.find((r) => r.from === name)?.to ?? name;
      // a subcategory's rename goes by its category's name before this save
      const renameSub = (category: string, sub: string) => subRenames.find((r) => r.category === category && r.from === sub)?.to ?? sub;
      const renamed = <T extends { category: string; subcategory: string }>(x: T): T => ({ ...x, category: rename(x.category), subcategory: renameSub(x.category, x.subcategory) });
      return {
        ...ds,
        categories,
        transactions: ds.transactions.map(renamed),
        budgets: ds.budgets.map((b) => ({ ...b, category: rename(b.category) })),
        subscriptions: ds.subscriptions.map(renamed),
        plans: ds.plans.map(renamed),
        moneyIn: ds.moneyIn.map((m) => (m.goes.length ? { ...m, goes: m.goes.map((g) => ({ ...g, category: rename(g.category) })) } : m)),
      };
    }
    case "saveBudget": {
      const { month, lines, income, clearIncome } = m;
      const budgets = [...ds.budgets.filter((b) => !replaces(month, b.month)), ...limitsToKeep(month, lines)];
      let incomes = clearIncome ? ds.incomes.filter((i) => !replaces(month, i.month)) : ds.incomes;
      if (income) incomes = [...incomes.filter((i) => !replaces(income.month, i.month)), income];
      return { ...ds, budgets, incomes };
    }
    case "upsertSubscription":
      return { ...ds, subscriptions: upsert(ds.subscriptions, m.sub) };
    case "deleteSubscription":
      return { ...ds, subscriptions: without(ds.subscriptions, m.id) };
    case "saveSettings": {
      const { settings, paymentRenames } = m;
      if (!paymentRenames?.length || hasPayments(ds.settings, settings)) return { ...ds, settings };
      const renames = new Map(paymentRenames.map((r) => [r.from, r.to]));
      const renamed = <T extends { payment: string }>(x: T): T => {
        const payment = renames.get(x.payment);
        return payment === undefined ? x : { ...x, payment };
      };
      return { ...ds, settings, transactions: ds.transactions.map(renamed), subscriptions: ds.subscriptions.map(renamed), plans: ds.plans.map(renamed) };
    }
    case "upsertAccount":
      return { ...ds, accounts: upsert(ds.accounts, m.account) };
    case "deleteAccount":
      // its balances go too, and what was linked to it isn't anymore
      return {
        ...ds,
        accounts: without(ds.accounts, m.id),
        balances: ds.balances.filter((b) => b.accountId !== m.id),
        goals: ds.goals.map((g) => (g.accountIds.includes(m.id) ? { ...g, accountIds: g.accountIds.filter((id) => id !== m.id) } : g)),
        plans: ds.plans.map((p) => (p.accountId === m.id ? { ...p, accountId: "" } : p)),
      };
    case "orderAccounts":
      return { ...ds, accounts: inOrder(ds.accounts, m.ids, (a) => a.id) };
    case "saveBalances": {
      const key = (b: { accountId: string; date: string }) => `${b.accountId}|${b.date}`;
      const incoming = new Set(m.balances.map(key));
      return { ...ds, balances: [...ds.balances.filter((b) => !incoming.has(key(b))), ...m.balances].sort(byDate) };
    }
    case "upsertGoal":
      return { ...ds, goals: upsert(ds.goals, m.goal) };
    case "deleteGoal":
      return { ...ds, goals: without(ds.goals, m.id) };
    case "upsertPlan":
      return { ...ds, plans: upsert(ds.plans, m.plan) };
    case "deletePlan":
      return { ...ds, plans: without(ds.plans, m.id) };
    case "upsertMoneyIn":
      return { ...ds, moneyIn: addDated(ds.moneyIn, [m.entry]) };
    case "deleteMoneyIn":
      return { ...ds, moneyIn: without(ds.moneyIn, m.id) };
    case "replaceAll":
      return { ...m.data, transactions: [...m.data.transactions].sort(newestFirst), moneyIn: [...m.data.moneyIn].sort(newestFirst), meta: ds.meta };
  }
}
