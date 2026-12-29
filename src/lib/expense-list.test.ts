import { describe, expect, it } from "vitest";
import { countPicked, dailyTotals, expenseList, isYear, listedMoneyIn, MONEY_IN, moneyInChoice, monthlyTotals, NOTHING_PICKED, onlyMoneyIn, pickedIn, scopeOf, subKey, togglePicked, type ExpenseFilters } from "./expense-list";
import type { MoneyIn, Transaction } from "./types";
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

  it("lists a whole calendar year", () => {
    const years = [...ALL, tx({ date: "2025-12-31", amount: 5, category: "Health" }), tx({ date: "2027-01-01", amount: 7, category: "Health" })];
    const of = (scope: Parameters<typeof scopeOf>[0]) => expenseList(years, { ...none, ...scopeOf(scope, "2026-12") }).rows.length;
    expect([of("2025"), of("2026"), of("2027"), of("2024")]).toEqual([1, 6, 1, 0]);
    expect([of("month"), of("all")]).toEqual([5, 8]);
    expect(["2026", "all", "month", "20", "2026-12"].map(isYear)).toEqual([true, false, false, false, false]);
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

describe("subcategories", () => {
  const list = [
    tx({ date: "2026-12-01", amount: 40, category: "Eating out", subcategory: "Restaurant" }),
    tx({ date: "2026-12-02", amount: 15, category: "Eating out", subcategory: "Coffee", payment: "Debit" }),
    tx({ date: "2026-12-03", amount: 90, category: "Eating out" }),
    tx({ date: "2026-12-04", amount: 1650, category: "Housing", subcategory: "Rent" }),
    tx({ date: "2026-12-05", amount: 12, category: "Leisure", subcategory: "Coffee" }),
    tx({ date: "2026-11-05", amount: 7, category: "Eating out", subcategory: "Bar" }),
  ];
  const amounts = (p: Partial<ExpenseFilters>) => expenseList(list, { ...none, ...p }).rows.map((r) => r.amount);

  it("are offered for the categories picked, each with what it adds, the ones without any last", () => {
    expect(expenseList(list, none).subcategories).toEqual([]);
    // only one: nothing to choose
    expect(expenseList(list, { ...none, categories: ["Housing"] }).subcategories).toEqual([]);
    const [eating] = expenseList(list, { ...none, categories: ["Eating out"], payments: ["Debit"] }).subcategories;
    expect(eating.category).toBe("Eating out");
    expect(eating.options.map((o) => [o.name, o.total])).toEqual([["Restaurant", 0], ["Coffee", 15], ["", 0]]);
  });

  it("narrow their own category, and leave another one picked whole", () => {
    const coffee = subKey("Eating out", "Coffee");
    expect(amounts({ categories: ["Eating out"] })).toEqual([40, 15, 90]);
    expect(amounts({ categories: ["Eating out"], subcategories: [coffee] })).toEqual([15]);
    expect(amounts({ categories: ["Eating out"], subcategories: [coffee, subKey("Eating out", "")] })).toEqual([15, 90]);
    expect(amounts({ categories: ["Eating out", "Housing"], subcategories: [coffee] })).toEqual([15, 1650]);
    // one by the same name in another category is another one
    expect(amounts({ categories: ["Eating out", "Leisure"], subcategories: [coffee] })).toEqual([15, 12]);
    expect(amounts({ categories: ["Leisure"], subcategories: [subKey("Leisure", "Coffee")] })).toEqual([12]);
  });

  it("stay listed while picked, also in a month without any", () => {
    const bar = subKey("Eating out", "Bar");
    const r = expenseList(list, { ...none, categories: ["Eating out"], subcategories: [bar] });
    expect(r.rows).toEqual([]);
    expect(r.subcategories[0].options.map((o) => o.name)).toEqual(["Restaurant", "Coffee", "Bar", ""]);
  });

  it("go when their category is let go", () => {
    const both = [subKey("Eating out", "Coffee"), subKey("Leisure", "Coffee")];
    const p = { ...NOTHING_PICKED, categories: ["Eating out", "Leisure"], subcategories: both };
    expect(togglePicked(p, "categories", "Eating out")).toMatchObject({ categories: ["Leisure"], subcategories: [both[1]] });
    expect(pickedIn(p, "Leisure")).toEqual(["Coffee"]);
    expect(countPicked(p)).toBe(4);
  });
});

describe("togglePicked", () => {
  it("picks and lets go, leaving the other filters alone", () => {
    const one = togglePicked(NOTHING_PICKED, "categories", "Housing");
    const two = togglePicked(togglePicked(one, "categories", "Health"), "priorities", "essential");
    expect(two).toEqual({ categories: ["Housing", "Health"], subcategories: [], priorities: ["essential"], payments: [] });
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

describe("monthlyTotals", () => {
  it("adds up each month of the year, and only that year", () => {
    const totals = monthlyTotals([...ALL, tx({ date: "2025-12-31", amount: 5, category: "Health" })], "2026");
    expect(totals).toHaveLength(12);
    expect(totals.slice(9)).toEqual([0, 20, 1809.36]);
    expect(monthlyTotals(ALL, "2025").every((v) => v === 0)).toBe(true);
  });
});

describe("money in as a filter", () => {
  const came = (date: string, amount: number, p: Partial<MoneyIn> = {}) => ({ id: `${date}-${amount}`, date, amount, kind: "gift", from: "", description: "", notes: "", ...p }) as MoneyIn;
  const IN = [came("2026-12-05", 200, { from: "Grandma" }), came("2026-12-20", 50, { kind: "sold", description: "Old bike" }), came("2026-11-02", 30)];
  const both = (p: Partial<ExpenseFilters>) => {
    const filters = { ...none, ...p };
    return [expenseList(ALL, filters).rows.length, listedMoneyIn(IN, filters, (m) => m.kind).length];
  };

  it("is listed with everything, alone when it's picked, and with the categories picked beside it", () => {
    expect(both({})).toEqual([5, 2]);
    expect(both({ categories: [MONEY_IN] })).toEqual([0, 2]);
    expect(both({ categories: ["Eating out", MONEY_IN] })).toEqual([3, 2]);
    expect(both({ categories: ["Eating out"] })).toEqual([3, 0]);
    // it has no priority: one leaves it out, unless it's asked for
    expect(both({ priorities: ["essential"] })).toEqual([2, 0]);
    expect(both({ priorities: ["essential"], categories: [MONEY_IN] })).toEqual([0, 2]);
    expect(both({ categories: [MONEY_IN], q: "bike" })).toEqual([0, 1]);
  });

  it("is never listed as a category", () => {
    expect(expenseList(ALL, { ...none, categories: [MONEY_IN] }).categories.map((c) => c.name)).toEqual(["Housing", "Utilities", "Eating out"]);
  });

  it("says what picking it adds, and isn't offered where there's none", () => {
    const choice = (p: Partial<ExpenseFilters>, list = IN) => moneyInChoice(list, { ...none, ...p }, (m) => m.kind);
    expect(choice({})).toBe(250);
    // the other categories picked don't change it; the search does
    expect(choice({ categories: ["Housing"], priorities: ["essential"] })).toBe(250);
    expect(choice({ q: "grandma" })).toBe(200);
    expect(choice({ q: "nobody" })).toBe(0);
    expect(choice({ month: "2026-10" })).toBeNull();
    // still there to let go of
    expect(choice({ month: "2026-10", categories: [MONEY_IN] })).toBe(0);
  });

  it("is picked and let go like a category", () => {
    const one = togglePicked(NOTHING_PICKED, "categories", MONEY_IN);
    expect([countPicked(one), onlyMoneyIn(one)]).toEqual([1, true]);
    expect(onlyMoneyIn(togglePicked(one, "categories", "Housing"))).toBe(false);
    expect(togglePicked(one, "categories", MONEY_IN)).toEqual(NOTHING_PICKED);
    expect(onlyMoneyIn(NOTHING_PICKED)).toBe(false);
  });
});
