import { describe, expect, it } from "vitest";
import { countPicked, dailyTotals, expenseList, NOTHING_PICKED, togglePicked, type ExpenseFilters } from "./expense-list";
import type { Transaction } from "./types";
import { normalize } from "./utils";

const tx = (p: Partial<Transaction> & Pick<Transaction, "date" | "amount" | "category">): Transaction =>
  ({ id: `${p.date}-${p.amount}`, subcategory: "", description: "", payment: "Credit", merchant: "", priority: "important", notes: "", ...p }) as Transaction;

const ALL = [
  tx({ date: "2026-12-01", amount: 1650, category: "Housing", payment: "Interac", priority: "essential" }),
  tx({ date: "2026-12-03", amount: 42.46, category: "Eating out", merchant: "SkipTheDishes", priority: "superfluous" }),
  tx({ date: "2026-12-03", amount: 9.19, category: "Eating out", merchant: "Tim Hortons", priority: "superfluous" }),
  tx({ date: "2026-12-11", amount: 19.58, category: "Eating out", notes: "Aniversário da Vovó" }),
  tx({ date: "2026-12-12", amount: 88.13, category: "Utilities", payment: "Debit", priority: "essential" }),
  tx({ date: "2026-11-30", amount: 20, category: "Health" }),
];
const none: ExpenseFilters = { month: "2026-12", q: "", ...NOTHING_PICKED };

describe("expenseList", () => {
  it("lists the month, or all time", () => {
    expect(expenseList(ALL, none).rows).toHaveLength(5);
    expect(expenseList(ALL, { ...none, month: null }).rows).toHaveLength(6);
  });

  it("combines the filters, and says how many there were before", () => {
    const r = expenseList(ALL, { ...none, categories: ["Eating out"], priorities: ["superfluous"] });
    expect(r.rows.map((x) => x.amount)).toEqual([42.46, 9.19]);
    expect(r.all).toBe(5);
  });

  it("adds up several picked in one filter", () => {
    const r = expenseList(ALL, { ...none, categories: ["Eating out", "Utilities"] });
    expect(r.rows).toHaveLength(4);
    expect(expenseList(ALL, { ...none, categories: ["Eating out", "Utilities"], priorities: ["essential", "superfluous"] }).rows).toHaveLength(3);
    expect(expenseList(ALL, { ...none, payments: ["Interac", "Debit"] }).rows.map((x) => x.category)).toEqual(["Housing", "Utilities"]);
  });

  it("searches notes, whatever the accents", () => {
    expect(expenseList(ALL, { ...none, q: normalize("aniversario da vovo") }).rows).toHaveLength(1);
  });

  it("keeps the categories in place while filtering, with what picking each would show", () => {
    const plain = expenseList(ALL, none).categories;
    expect(plain).toEqual([
      { name: "Housing", total: 1650 },
      { name: "Utilities", total: 88.13 },
      { name: "Eating out", total: 71.23 },
    ]);
    // picking a category leaves the others' totals as they were
    expect(expenseList(ALL, { ...none, categories: ["Utilities"] }).categories).toEqual(plain);
    expect(expenseList(ALL, { ...none, priorities: ["superfluous"] }).categories).toEqual([
      { name: "Housing", total: 0 },
      { name: "Utilities", total: 0 },
      { name: "Eating out", total: 51.65 },
    ]);
  });

  it("still lists a picked category or payment method with nothing this month", () => {
    const r = expenseList(ALL, { ...none, categories: ["Health"], payments: ["Cash"] });
    expect(r.rows).toHaveLength(0);
    expect(r.categories.at(-1)).toEqual({ name: "Health", total: 0 });
    expect(r.payments).toEqual(["Credit", "Debit", "Interac", "Cash"]);
  });
});

describe("togglePicked", () => {
  it("picks and lets go, leaving the other filters alone", () => {
    const one = togglePicked(NOTHING_PICKED, "categories", "Housing");
    const two = togglePicked(togglePicked(one, "categories", "Health"), "priorities", "essential");
    expect(two).toEqual({ categories: ["Housing", "Health"], priorities: ["essential"], payments: [] });
    expect(countPicked(two)).toBe(3);
    expect(togglePicked(two, "categories", "Housing").categories).toEqual(["Health"]);
    expect(countPicked(NOTHING_PICKED)).toBe(0);
  });
});

describe("dailyTotals", () => {
  it("has one total per day of the month", () => {
    const days = dailyTotals(ALL, "2026-12");
    expect(days).toHaveLength(31);
    expect(days[2]).toBe(51.65);
    expect(days[29]).toBe(0);
    expect(dailyTotals(ALL, "2026-02")).toHaveLength(28);
  });
});

describe("a period", () => {
  it("keeps the first and last day in, and either end can be left open", () => {
    const on = (date: string) => ({ id: date, date, amount: 1, category: "Groceries", subcategory: "", description: "", merchant: "", payment: "Credit", priority: "essential", notes: "" }) as unknown as Transaction;
    const txs = ["2026-10-31", "2026-11-01", "2026-12-15", "2026-12-16"].map(on);
    const dates = (from?: string, to?: string) => expenseList(txs, { month: null, from, to, q: "", ...NOTHING_PICKED }).rows.map((r) => r.date);
    expect(dates("2026-11-01", "2026-12-15")).toEqual(["2026-11-01", "2026-12-15"]);
    expect(dates("2026-12-15")).toEqual(["2026-12-15", "2026-12-16"]);
    expect(dates(undefined, "2026-10-31")).toEqual(["2026-10-31"]);
    expect(dates()).toHaveLength(4);
  });
});
