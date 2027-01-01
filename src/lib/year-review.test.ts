import { describe, expect, it } from "vitest";
import { defaultCategories, defaultSettings } from "./defaults";
import type { Account, Dataset, MoneyIn, Transaction } from "./types";
import { reviewYearFor, yearReview } from "./year-review";

function tx(date: string, amount: number, category: string, extra: Partial<Transaction> = {}): Transaction {
  return {
    id: `${date}-${amount}-${Math.random()}`,
    date,
    amount,
    category,
    subcategory: "",
    description: "",
    payment: "Credit",
    type: "variable",
    priority: "important",
    merchant: "",
    recurring: false,
    notes: "",
    receiptUrl: "",
    createdAt: "",
    updatedAt: "",
    group: "",
    prices: [],
    billId: "",
    ...extra,
  };
}

const account: Account = { id: "a1", name: "Savings", institution: "", type: "savings", color: "#199e70", archived: false, notes: "", depreciation: 0, hadBefore: false };
const gift: MoneyIn = { id: "m1", date: "2026-03-10", amount: 200, kind: "gift", from: "", description: "", notes: "", createdAt: "", updatedAt: "", goes: [], prices: [] };

function dataset(transactions: Transaction[], extra: Partial<Dataset> = {}): Dataset {
  return {
    transactions,
    categories: defaultCategories("en"),
    budgets: [],
    incomes: [],
    subscriptions: [],
    accounts: [],
    balances: [],
    goals: [],
    plans: [],
    moneyIn: [],
    settings: defaultSettings("en"),
    meta: { source: "demo", syncedAt: "" },
    ...extra,
  };
}

const year = [
  ...["01", "02", "03", "04"].map((m) => tx(`2026-${m}-01`, 1000, "Housing", { billId: "rent", merchant: "Landlord" })),
  ...["01-05", "01-20", "02-11", "03-02", "04-15"].map((d) => tx(`2026-${d}`, 6, "Eating out", { merchant: "Tim Hortons" })),
  tx("2026-01-12", 500, "Groceries"),
  tx("2026-03-12", 120, "Groceries", { merchant: "Costco" }),
  tx("2025-12-30", 999, "Groceries"),
];

describe("yearReview", () => {
  it("sums up the year so far: spending, the place visited most, the months, net worth and money in", () => {
    const ds = dataset(year, {
      accounts: [account],
      balances: [
        { accountId: "a1", date: "2026-02-01", balance: 1000 },
        { accountId: "a1", date: "2026-04-01", balance: 1600 },
      ],
      moneyIn: [gift],
    });
    const r = yearReview(ds, 2026, "2026-04-20")!;
    expect(r).toMatchObject({ year: 2026, partial: true, spent: 4650, rest: 0 });
    expect(r.top.map((c) => [c.name, c.spent])).toEqual([
      ["Housing", 4000],
      ["Groceries", 620],
      ["Eating out", 30],
    ]);
    // the rent's payee is a bill, not a visit
    expect(r.visited).toEqual({ name: "Tim Hortons", visits: 5, everyDays: 22 });
    expect(r.months.map((m) => m.spent)).toEqual([1512, 1006, 1126, 1006]);
    expect(r.biggest).toEqual({ month: "2026-01", spent: 1512 });
    // April isn't over: the calmest finished month
    expect(r.calmest).toEqual({ month: "2026-02", spent: 1006 });
    expect(r.worth).toMatchObject({ from: "2026-02", change: 600 });
    expect(r.moneyIn).toEqual({ total: 200, kinds: [{ kind: "gift", amount: 200 }] });
  });

  it("needs three months with spending, and leaves out what it has nothing for", () => {
    expect(yearReview(dataset(year.slice(0, 2)), 2026, "2026-04-20")).toBeNull();
    const r = yearReview(dataset(year), 2026, "2027-01-10")!;
    expect(r).toMatchObject({ partial: false, worth: null, moneyIn: null });
    expect(r.months).toHaveLength(12);
  });
});

describe("reviewYearFor", () => {
  it("is December's own year, or the year January closed", () => {
    expect(reviewYearFor("2026-12")).toBe(2026);
    expect(reviewYearFor("2027-01")).toBe(2026);
    expect(reviewYearFor("2026-06")).toBeNull();
  });
});
