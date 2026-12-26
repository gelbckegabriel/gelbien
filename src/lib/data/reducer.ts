import { inOrder } from "../reorder";
import type { Dataset, Mutation } from "../types";
import { newestFirst } from "../utils";

const byDateDesc = newestFirst;

/**
 * Apply a mutation to an in-memory dataset. Used for optimistic updates (Google
 * mode) and as the actual write path in demo mode — so both behave identically.
 */
export function applyMutationToDataset(ds: Dataset, m: Mutation): Dataset {
  switch (m.op) {
    case "addTransaction":
      return { ...ds, transactions: [m.tx, ...ds.transactions.filter((t) => t.id !== m.tx.id)].sort(byDateDesc) };
    case "updateTransaction":
      return {
        ...ds,
        transactions: (ds.transactions.some((t) => t.id === m.tx.id)
          ? ds.transactions.map((t) => (t.id === m.tx.id ? m.tx : t))
          : [m.tx, ...ds.transactions]
        ).sort(byDateDesc),
      };
    case "deleteTransaction":
      return { ...ds, transactions: ds.transactions.filter((t) => t.id !== m.id) };
    case "addTransactions": {
      const ids = new Set(m.txs.map((t) => t.id));
      return { ...ds, transactions: [...m.txs, ...ds.transactions.filter((t) => !ids.has(t.id))].sort(byDateDesc) };
    }
    case "deleteTransactions": {
      const ids = new Set(m.ids);
      return { ...ds, transactions: ds.transactions.filter((t) => !ids.has(t.id)) };
    }
    case "saveTransactionGroup": {
      const ids = new Set(m.txs.map((t) => t.id));
      return { ...ds, transactions: [...m.txs, ...ds.transactions.filter((t) => t.group !== m.group && !ids.has(t.id))].sort(byDateDesc) };
    }
    case "deleteTransactionGroup":
      return { ...ds, transactions: ds.transactions.filter((t) => t.group !== m.group) };
    case "saveCategories": {
      const rename = (name: string) => m.renames.find((r) => r.from === name)?.to ?? name;
      const renameSub = (category: string, sub: string) => m.subRenames?.find((r) => r.category === category && r.from === sub)?.to ?? sub;
      if (!m.renames.length && !m.subRenames?.length) return { ...ds, categories: m.categories };
      return {
        ...ds,
        categories: m.categories,
        transactions: ds.transactions.map((t) => ({ ...t, category: rename(t.category), subcategory: renameSub(t.category, t.subcategory) })),
        budgets: ds.budgets.map((b) => ({ ...b, category: rename(b.category) })),
        subscriptions: ds.subscriptions.map((s) => ({ ...s, category: rename(s.category), subcategory: renameSub(s.category, s.subcategory) })),
        plans: ds.plans.map((p) => ({ ...p, category: rename(p.category), subcategory: renameSub(p.category, p.subcategory) })),
      };
    }
    case "saveBudget": {
      const budgets = [...ds.budgets.filter((b) => b.month !== m.month), ...m.lines.filter((l) => l.amount > 0)];
      const income = m.income;
      let incomes = m.clearIncome ? ds.incomes.filter((i) => i.month !== m.month) : ds.incomes;
      if (income) incomes = [...incomes.filter((i) => i.month !== income.month), income];
      return { ...ds, budgets, incomes };
    }
    case "upsertSubscription":
      return {
        ...ds,
        subscriptions: ds.subscriptions.some((s) => s.id === m.sub.id)
          ? ds.subscriptions.map((s) => (s.id === m.sub.id ? m.sub : s))
          : [...ds.subscriptions, m.sub],
      };
    case "deleteSubscription":
      return { ...ds, subscriptions: ds.subscriptions.filter((s) => s.id !== m.id) };
    case "saveSettings": {
      if (!m.paymentRenames?.length) return { ...ds, settings: m.settings };
      const renames = new Map(m.paymentRenames.map((r) => [r.from, r.to]));
      const rename = (p: string) => renames.get(p) ?? p;
      return {
        ...ds,
        settings: m.settings,
        transactions: ds.transactions.map((t) => (renames.has(t.payment) ? { ...t, payment: rename(t.payment) } : t)),
        subscriptions: ds.subscriptions.map((s) => (renames.has(s.payment) ? { ...s, payment: rename(s.payment) } : s)),
        plans: ds.plans.map((p) => (renames.has(p.payment) ? { ...p, payment: rename(p.payment) } : p)),
      };
    }
    case "upsertAccount":
      return {
        ...ds,
        accounts: ds.accounts.some((a) => a.id === m.account.id) ? ds.accounts.map((a) => (a.id === m.account.id ? m.account : a)) : [...ds.accounts, m.account],
      };
    case "deleteAccount":
      return {
        ...ds,
        accounts: ds.accounts.filter((a) => a.id !== m.id),
        balances: ds.balances.filter((b) => b.accountId !== m.id),
        goals: ds.goals.map((g) => (g.accountIds.includes(m.id) ? { ...g, accountIds: g.accountIds.filter((id) => id !== m.id) } : g)),
        plans: ds.plans.map((p) => (p.accountId === m.id ? { ...p, accountId: "" } : p)),
      };
    case "orderAccounts":
      return { ...ds, accounts: inOrder(ds.accounts, m.ids, (a) => a.id) };
    case "saveBalances": {
      const key = (b: { accountId: string; date: string }) => `${b.accountId}|${b.date}`;
      const incoming = new Set(m.balances.map(key));
      return {
        ...ds,
        balances: [...ds.balances.filter((b) => !incoming.has(key(b))), ...m.balances].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
      };
    }
    case "upsertGoal":
      return {
        ...ds,
        goals: ds.goals.some((g) => g.id === m.goal.id) ? ds.goals.map((g) => (g.id === m.goal.id ? m.goal : g)) : [...ds.goals, m.goal],
      };
    case "deleteGoal":
      return { ...ds, goals: ds.goals.filter((g) => g.id !== m.id) };
    case "upsertPlan":
      return { ...ds, plans: ds.plans.some((p) => p.id === m.plan.id) ? ds.plans.map((p) => (p.id === m.plan.id ? m.plan : p)) : [...ds.plans, m.plan] };
    case "deletePlan":
      return { ...ds, plans: ds.plans.filter((p) => p.id !== m.id) };
    case "upsertMoneyIn":
      return { ...ds, moneyIn: [m.entry, ...ds.moneyIn.filter((x) => x.id !== m.entry.id)].sort(byDateDesc) };
    case "deleteMoneyIn":
      return { ...ds, moneyIn: ds.moneyIn.filter((x) => x.id !== m.id) };
    case "replaceAll":
      return { ...m.data, transactions: [...m.data.transactions].sort(byDateDesc), moneyIn: [...m.data.moneyIn].sort(byDateDesc), meta: ds.meta };
  }
}
