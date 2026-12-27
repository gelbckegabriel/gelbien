import { describe, expect, it } from "vitest";
import { headerProblem, tabProblem } from "./sheet-layout";
import { TAB_KEYS, TABS, type Row } from "./sheet-schema";

const headers = (tab: keyof typeof TABS): Row => [...TABS[tab].headers];
const titles = TAB_KEYS.map((tab) => TABS[tab].title as string);
const without = (...gone: string[]) => titles.filter((title) => !gone.includes(title));

describe("headerProblem", () => {
  it("finds nothing wrong with the layout as it is, or as an older version left it", () => {
    for (const tab of TAB_KEYS) {
      expect(headerProblem(tab, headers(tab))).toBeNull();
      expect(headerProblem(tab, headers(tab).slice(0, 2))).toBeNull();
      expect(headerProblem(tab, [])).toBeNull();
    }
    // what a column held before
    expect(headerProblem("subscriptions", headers("subscriptions").map((h) => (h === "(unused)" ? "worthIt" : h)))).toBeNull();
  });

  it("doesn't mind headers worded differently, or columns added after ours", () => {
    expect(headerProblem("budgets", ["mês", "categoria", "valor"])).toBeNull();
    expect(headerProblem("budgets", ["Month", " category ", "amount", "my notes"])).toBeNull();
  });

  it("says which column isn't in its place", () => {
    const h = headers("transactions");
    expect(headerProblem("transactions", h.slice(1))).toEqual({ kind: "columns", tab: "Transactions", column: "id" });
    expect(headerProblem("transactions", [...h.slice(0, 5), "", ...h.slice(5)])).toEqual({ kind: "columns", tab: "Transactions", column: "amount" });
    expect(headerProblem("budgets", ["category", "month", "amount"])).toEqual({ kind: "columns", tab: "Budgets", column: "month" });
  });

  it("notices when the row with the names was deleted", () => {
    expect(headerProblem("transactions", ["t1", "2026-12-20", "Groceries", "", "Milk", 10])).toEqual({ kind: "header", tab: "Transactions" });
    expect(headerProblem("budgets", ["2026-12", "Housing", 1800])).toEqual({ kind: "header", tab: "Budgets" });
  });
});

describe("tabProblem", () => {
  it("lets an older sheet have the newer tabs added", () => {
    expect(tabProblem(titles, new Map())).toBeNull();
    expect(tabProblem(without("Money in"), new Map())).toBeNull();
    expect(tabProblem(without("Accounts", "Balances", "Goals", "Plans", "Money in"), new Map([["My notes", ["to do", "when"]]]))).toBeNull();
  });

  it("says what a tab is called now, or that it's gone", () => {
    expect(tabProblem([...without("Transactions"), "Expenses"], new Map([["Notes", []], ["Expenses", headers("transactions")]]))).toEqual({ kind: "renamed", tab: "Transactions", now: "Expenses" });
    // the last one too, which an older sheet could just not have
    expect(tabProblem([...without("Money in"), "Extra"], new Map([["Extra", headers("moneyIn")]]))).toEqual({ kind: "renamed", tab: "Money in", now: "Extra" });
    expect(tabProblem(without("Budgets"), new Map())).toEqual({ kind: "missing", tab: "Budgets" });
  });
});
