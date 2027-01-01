import { describe, expect, it } from "vitest";
import { defaultCategories, defaultSettings } from "./defaults";
import { buildDemoDataset } from "./demo";
import { netWorth } from "./goals";
import {
  budgetStatus,
  budgetStreak,
  effectiveBudget,
  effectiveIncome,
  foldCategories,
  monthlyCost,
  expectedPace,
  monthForecast,
  coverOverspending,
  moneyFlow,
  moneyInFor,
  paceSeries,
  weekRhythm,
  incomeSplit,
  topExpenses,
  topMerchants,
  recentAverages,
  runway,
  runwayCost,
  subcategorySpend,
  suggestBudget,
  suggestFromHistory,
  summarizeMonth,
  trend,
  yearMatrix,
} from "./finance";
import { applyMutationToDataset } from "./data/reducer";
import { monthReview, planWith, verdictOf } from "./review";
import type { Dataset, MoneyIn, Transaction } from "./types";
import { chanceUnder } from "./ways";

function tx(partial: Partial<Transaction> & Pick<Transaction, "date" | "amount" | "category">): Transaction {
  return {
    id: Math.random().toString(36).slice(2),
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
    ...partial,
  };
}

function moneyIn(date: string, amount: number, id = date): MoneyIn {
  return { id, date, amount, kind: "gift", from: "", description: "", notes: "", createdAt: "", updatedAt: "", goes: [], prices: [] };
}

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

describe("budgetStatus (spreadsheet rule: >100% over, >=85% attention)", () => {
  it("classifies spend against a limit", () => {
    expect(budgetStatus(50, 0)).toBe("none");
    expect(budgetStatus(101, 100)).toBe("over");
    expect(budgetStatus(85, 100)).toBe("attention");
    // shown as 100% and not over: spot on, not a warning
    expect(budgetStatus(100, 100)).toBe("exact");
    expect(budgetStatus(1694, 1700)).toBe("exact");
    expect(budgetStatus(1690, 1700)).toBe("attention");
    expect(budgetStatus(100.01, 100)).toBe("over");
    expect(budgetStatus(84.99, 100)).toBe("within");
    expect(budgetStatus(90, 100, 0.95)).toBe("within");
  });
});

describe("subcategorySpend", () => {
  it("sums a category's month by subcategory, biggest first, leaving out plan payments", () => {
    const ds = dataset(
      [
        tx({ date: "2026-12-02", amount: 40, category: "Eating out", subcategory: "Lunch" }),
        tx({ date: "2026-12-05", amount: 60, category: "Eating out", subcategory: "Bar" }),
        tx({ date: "2026-12-09", amount: 15, category: "Eating out", subcategory: "Lunch" }),
        tx({ date: "2026-12-10", amount: 8, category: "Eating out" }),
        tx({ date: "2026-12-11", amount: -8, category: "Eating out", subcategory: "Coffee" }),
        tx({ date: "2026-12-12", amount: 99, category: "Eating out", subcategory: "Oven", billId: "plan1" }),
        tx({ date: "2026-11-30", amount: 70, category: "Eating out", subcategory: "Bar" }),
        tx({ date: "2026-12-03", amount: 50, category: "Groceries", subcategory: "Supermarket" }),
      ],
      { plans: [{ id: "plan1" }] as Dataset["plans"] },
    );
    expect(subcategorySpend(ds, "2026-12", "Eating out")).toEqual([
      { name: "Bar", amount: 60, count: 1 },
      { name: "Lunch", amount: 55, count: 2 },
      { name: "", amount: 8, count: 1 },
      { name: "Coffee", amount: -8, count: 1 },
    ]);
    expect(subcategorySpend(ds, "2026-12", "Health")).toEqual([]);
  });
});

describe("effective budget and income", () => {
  const budgets = [
    { month: "default", category: "Groceries", amount: 500 },
    { month: "default", category: "Housing", amount: 1700 },
    { month: "2026-09", category: "Groceries", amount: 650 },
  ];
  it("uses a month override when present, else the default", () => {
    expect(effectiveBudget(budgets, "2026-08")).toEqual({ lines: { Groceries: 500, Housing: 1700 }, isOverride: false });
    expect(effectiveBudget(budgets, "2026-09")).toEqual({ lines: { Groceries: 650 }, isOverride: true });
  });
  it("falls back to default income and then to zero", () => {
    const incomes = [{ month: "default", gross: 6000, net: 4800, note: "" }, { month: "2026-12", gross: 9000, net: 7000, note: "bonus" }];
    expect(effectiveIncome(incomes, "2026-12").net).toBe(7000);
    expect(effectiveIncome(incomes, "2026-11").net).toBe(4800);
    expect(effectiveIncome([], "2026-11").net).toBe(0);
  });
});

describe("summarizeMonth", () => {
  const ds = dataset(
    [
      tx({ date: "2026-09-01", amount: 1650, category: "Housing", type: "fixed", priority: "essential" }),
      tx({ date: "2026-09-03", amount: 120, category: "Groceries", priority: "essential", payment: "Debit" }),
      tx({ date: "2026-09-10", amount: 60, category: "Eating out", priority: "superfluous" }),
      tx({ date: "2026-09-10", amount: -20, category: "Eating out", priority: "superfluous", description: "refund" }),
      tx({ date: "2026-08-15", amount: 999, category: "Groceries" }),
    ],
    {
      budgets: [
        { month: "default", category: "Housing", amount: 1700 },
        { month: "default", category: "Groceries", amount: 400 },
        { month: "default", category: "Leisure", amount: 100 },
      ],
      incomes: [{ month: "default", gross: 6000, net: 4800, note: "" }],
    },
  );
  const s = summarizeMonth(ds, "2026-09", "2026-09-15");

  it("totals only the month, with refunds netted", () => {
    expect(s.total).toBe(1810);
    expect(s.count).toBe(4);
    expect(s.fixed).toBe(1650);
    expect(s.variable).toBe(160);
    expect(s.byPriority).toEqual({ essential: 1770, important: 0, superfluous: 40 });
  });

  it("computes pace and savings for the current month", () => {
    expect(s.isCurrent).toBe(true);
    expect(s.elapsed).toBe(15);
    expect(s.daysLeft).toBe(16);
    expect(s.budgetTotal).toBe(2200);
    expect(s.remaining).toBe(390);
    expect(s.perDayLeft).toBeCloseTo(390 / 16);
    expect(s.saved).toBe(4800 - 1810);
    expect(s.savingsRate).toBeCloseTo((4800 - 1810) / 4800);
  });

  it("includes budgeted categories with no spend and sorts by spend", () => {
    expect(s.byCategory.map((c) => c.name)).toEqual(["Housing", "Groceries", "Eating out", "Leisure"]);
    const leisure = s.byCategory.find((c) => c.name === "Leisure")!;
    expect(leisure.spent).toBe(0);
    expect(leisure.status).toBe("within");
  });

  it("builds a daily series and top list", () => {
    expect(s.daily[0]).toBe(1650);
    expect(s.daily[9]).toBe(40);
    expect(s.largest?.amount).toBe(1650);
  });

  it("builds a cumulative pace series that stops at today", () => {
    const pace = paceSeries(ds, "2026-09", "2026-09-15");
    expect(pace).toHaveLength(30);
    expect(pace[14].actual).toBe(1810);
    expect(pace[15].actual).toBeNull();
    expect(pace[29].pace).toBe(2200);
    // rent lands on the 1st: the planned line starts with it, then the other 550 spread over the month
    expect(pace[0].pace).toBeCloseTo(1650 + 550 / 30, 2);
    expect(pace[14].pace).toBeCloseTo(1650 + (550 / 30) * 15, 2);
  });
});

describe("expectedPace", () => {
  const rent = {
    id: "rent", name: "Rent", category: "Housing", amount: 1650, cycle: "monthly" as const, billingDay: 1, payment: "Debit", status: "active" as const,
    trialEnd: "", priority: "important" as const, notes: "", nextCharge: "", kind: "bill" as const, subcategory: "", merchant: "", varies: false,
  };
  const phone = { ...rent, id: "phone", name: "Phone", category: "Utilities", amount: 60, billingDay: 20 };
  const budget = { Housing: 1700, Groceries: 400, Utilities: 60 };

  it("puts bills still to come on their due day and spreads the rest of the budget evenly", () => {
    const ds = dataset([], { subscriptions: [rent, phone] });
    const pace = expectedPace(ds, "2026-09", budget, "2026-09-01");
    expect(pace).toHaveLength(30);
    expect(pace[0]).toBeCloseTo(1650 + 450 / 30, 2);
    expect(pace[19] - pace[18]).toBeCloseTo(60 + 450 / 30, 2);
    expect(pace[29]).toBe(2160);
  });

  it("counts a logged bill where and as much as it went out, and a fixed cost typed by hand", () => {
    const paidLate = tx({ date: "2026-09-04", amount: 1700, category: "Housing", billId: "rent", type: "fixed" });
    const gym = tx({ date: "2026-09-10", amount: 45, category: "Health", type: "fixed" });
    const pace = expectedPace(dataset([paidLate, gym], { subscriptions: [rent] }), "2026-09", budget, "2026-09-15");
    const even = (400 + 60) / 30; // Housing's limit is used up by the rent itself
    expect(pace[2]).toBeCloseTo(even * 3, 2);
    expect(pace[3]).toBeCloseTo(1700 + even * 4, 2);
    // a fixed cost with no limit still counts in full
    expect(pace[29]).toBeCloseTo(1700 + 45 + 460, 2);
  });

  it("leaves out a bill paid the month before, and charges nobody logged once the month is over", () => {
    const early = tx({ date: "2026-08-29", amount: 1650, category: "Housing", billId: "rent", type: "fixed" });
    expect(expectedPace(dataset([early], { subscriptions: [rent] }), "2026-09", budget, "2026-09-15")[0]).toBeCloseTo(2160 / 30, 2);
    expect(expectedPace(dataset([], { subscriptions: [rent] }), "2026-08", budget, "2026-09-15")[0]).toBeCloseTo(2160 / 31, 2);
    expect(expectedPace(dataset([]), "2026-09", {}, "2026-09-15")).toEqual([]);
  });
});

describe("trend, year matrix, subscriptions and runway", () => {
  const ds = dataset([
    tx({ date: "2026-01-05", amount: 100, category: "Housing" }),
    tx({ date: "2026-03-05", amount: 300, category: "Housing" }),
    tx({ date: "2026-03-09", amount: 50, category: "Groceries" }),
  ], { incomes: [{ month: "default", gross: 0, net: 1000, note: "" }] });

  it("averages only months with spending, like the spreadsheet", () => {
    const m = yearMatrix(ds, 2026);
    expect(m.yearTotal).toBe(450);
    expect(m.activeMonths).toBe(2);
    expect(m.monthlyAverage).toBe(225);
    expect(m.rows.find((r) => r.name === "Housing")?.values[2]).toBe(300);
  });

  it("reports saved = net income - spent per month", () => {
    const t = trend(ds, "2026-03", 3);
    expect(t.map((p) => p.saved)).toEqual([900, 1000, 650]);
  });

  it("normalizes subscription cycles to monthly cost", () => {
    expect(monthlyCost({ amount: 120, cycle: "annual" })).toBe(10);
    expect(monthlyCost({ amount: 30, cycle: "quarterly" })).toBe(10);
  });

  it("measures the runway against the budget plus a margin, not the months' swings", () => {
    const ds = dataset([tx({ date: "2026-08-10", amount: 9000, category: "Groceries" }), tx({ date: "2026-09-10", amount: 1000, category: "Groceries" })], {
      budgets: [{ month: "default", category: "Groceries", amount: 2000 }],
    });
    expect(runwayCost(ds, "2026-10")).toEqual({ monthly: 2200, planned: true });
    // without a budget: what the last full months averaged
    expect(runwayCost({ ...ds, budgets: [] }, "2026-10")).toEqual({ monthly: 5000, planned: false });
  });

  it("computes runway as the months of that cost the reserve covers, whatever the income", () => {
    expect(runway(20000, 4000)).toBe(5);
    // money owed on cards beyond what's in the bank covers nothing
    expect(runway(-1500, 4000)).toBe(0);
    expect(runway(20000, 0)).toBeNull();
  });
});

describe("helpers", () => {
  it("folds long category lists into Other", () => {
    const items = Array.from({ length: 9 }, (_, i) => ({ name: `C${i}`, color: "#000", spent: 100 - i }));
    const folded = foldCategories(items, 6);
    expect(folded).toHaveLength(7);
    expect(folded[6]).toMatchObject({ name: "__other__", value: 94 + 93 + 92 });
  });

  it("suggests budgets from the previous 3 months, rounded up to 10", () => {
    const ds = dataset([
      tx({ date: "2026-06-02", amount: 100, category: "Groceries" }),
      tx({ date: "2026-07-02", amount: 200, category: "Groceries" }),
      tx({ date: "2026-08-02", amount: 305, category: "Groceries" }),
    ]);
    expect(suggestBudget(ds, "2026-09")).toEqual({ Groceries: 210 });
  });

  it("suggests from the months there are: one of history isn't spread over three", () => {
    const ds = dataset([tx({ date: "2026-08-03", amount: 600, category: "Groceries" })]);
    expect(suggestBudget(ds, "2026-09")).toEqual({ Groceries: 600 });
    expect(suggestBudget(dataset([...ds.transactions, tx({ date: "2026-07-03", amount: 10, category: "Leisure" })]), "2026-09")).toEqual({ Groceries: 300, Leisure: 10 });
    expect(suggestBudget(dataset([]), "2026-09")).toEqual({});
  });

  it("prefills from the latest expense at the same merchant (accent/case-insensitive)", () => {
    const hist = [
      tx({ date: "2026-08-01", amount: 5, category: "Eating out", subcategory: "Coffee", merchant: "Café Olé" }),
      tx({ date: "2026-09-01", amount: 5, category: "Groceries", subcategory: "Bakery", merchant: "cafe ole" }),
    ];
    expect(suggestFromHistory(hist, "CAFÉ OLÉ")).toMatchObject({ category: "Groceries", subcategory: "Bakery" });
    expect(suggestFromHistory(hist, "x")).toBeNull();
    // with the category already picked: the last time there in that one
    expect(suggestFromHistory(hist, "Café Olé", "Groceries")).toMatchObject({ category: "Groceries" });
    expect(suggestFromHistory(hist, "Café Olé", "Housing")).toBeNull();
  });
});

describe("recentAverages", () => {
  it("shows overspending as a negative saving, over the months it averaged", () => {
    const ds = dataset(
      [tx({ date: "2026-08-10", amount: 5000, category: "Groceries" }), tx({ date: "2026-09-10", amount: 4000, category: "Groceries" })],
      { incomes: [{ month: "default", gross: 0, net: 4000, note: "" }] },
    );
    expect(recentAverages(ds, "2026-10")).toMatchObject({ saved: -500, income: 4000, spent: 4500, from: "2026-08", to: "2026-09", missingIncome: false });
  });

  it("flags months without income", () => {
    const ds = dataset([tx({ date: "2026-08-10", amount: 100, category: "Groceries" }), tx({ date: "2026-09-10", amount: 100, category: "Groceries" })], {
      incomes: [{ month: "2026-09", gross: 0, net: 3000, note: "" }],
    });
    expect(recentAverages(ds, "2026-10")).toMatchObject({ income: 1500, missingIncome: true });
  });
});

describe("money in", () => {
  it("covers what went over, biggest first, and the rest is saved", () => {
    const overs = [
      { name: "Eating out", over: 40 },
      { name: "Personal care", over: 69 },
      { name: "Groceries", over: -120 },
    ];
    const all = coverOverspending(overs, 200);
    expect([...all.covered]).toEqual([["Personal care", 69], ["Eating out", 40]]);
    expect(all).toMatchObject({ used: 109, saved: 91 });
    // not enough for everything: the biggest overspending gets it first
    const part = coverOverspending(overs, 80);
    expect([...part.covered]).toEqual([["Personal care", 69], ["Eating out", 11]]);
    expect(part).toMatchObject({ used: 80, saved: 0 });
    expect(coverOverspending([{ name: "Groceries", over: -5 }], 50)).toMatchObject({ used: 0, saved: 50 });
    expect(coverOverspending(overs, 0).covered.size).toBe(0);
  });

  it("is extra income for its month: savings, the money flow and the trend count it, the usual averages don't", () => {
    const ds = dataset(
      [tx({ date: "2026-08-10", amount: 3000, category: "Groceries" }), tx({ date: "2026-09-10", amount: 3000, category: "Groceries" })],
      { incomes: [{ month: "default", gross: 0, net: 4000, note: "" }], moneyIn: [moneyIn("2026-09-20", 500), moneyIn("2026-10-02", 75)] },
    );
    expect(moneyInFor(ds.moneyIn, "2026-09").map((m) => m.amount)).toEqual([500]);
    const s = summarizeMonth(ds, "2026-09", "2026-10-15");
    expect(s).toMatchObject({ extra: 500, received: 4500, saved: 1500 });
    expect(s.income.net).toBe(4000);
    expect(s.savingsRate).toBeCloseTo(1500 / 4500);
    expect(moneyFlow(s)).toMatchObject({ income: 4000, extra: 500, saved: 1500 });
    expect(trend(ds, "2026-09", 2)).toEqual([
      { month: "2026-08", spent: 3000, income: 4000, extra: 0, saved: 1000 },
      { month: "2026-09", spent: 3000, income: 4500, extra: 500, saved: 1500 },
    ]);
    // a gift isn't something to plan on: the usual month is the salary alone
    expect(recentAverages(ds, "2026-10")).toMatchObject({ income: 4000, saved: 1000, spent: 3000 });
  });
});

describe("money flow with money in", () => {
  // Groceries has a 100 limit; the rest of the spending is within its own
  const month = (net: number, extra: number, groceries: number, housing: number) =>
    moneyFlow(
      summarizeMonth(
        dataset([tx({ date: "2026-09-10", amount: groceries, category: "Groceries" }), tx({ date: "2026-09-11", amount: housing, category: "Housing" })], {
          incomes: [{ month: "default", gross: 0, net, note: "" }],
          budgets: [
            { month: "default", category: "Groceries", amount: 100 },
            { month: "default", category: "Housing", amount: 1000 },
          ],
          moneyIn: extra ? [moneyIn("2026-09-05", extra)] : [],
        }),
        "2026-09",
        "2026-10-15",
      ),
    )!;
  const from = (flow: ReturnType<typeof month>, name: string) => flow.categories.find((c) => c.name === name)!.from;
  // every source is used up exactly, and every category is fully paid
  const balances = (flow: ReturnType<typeof month>) => {
    const out = (k: "income" | "extra" | "deficit" | "refunds") => flow.categories.reduce((a, c) => a + c.from[k], 0) + (k === "income" || k === "extra" ? flow.savedFrom[k] : 0);
    expect(out("income")).toBeCloseTo(flow.income);
    expect(out("extra")).toBeCloseTo(flow.extra);
    expect(out("deficit")).toBeCloseTo(flow.deficit);
    expect(out("refunds")).toBeCloseTo(flow.refunds);
    for (const c of flow.categories) expect(c.from.income + c.from.extra + c.from.deficit + c.from.refunds).toBeCloseTo(c.value);
  };

  it("sends extra money to what went over, then to savings", () => {
    const flow = month(2000, 200, 169, 800);
    expect(from(flow, "Groceries")).toEqual({ income: 100, extra: 69, deficit: 0, refunds: 0 });
    expect(from(flow, "Housing").extra).toBe(0);
    expect(flow.savedFrom.extra).toBe(131);
    balances(flow);
  });

  it("still adds up when the month spent more than came in, and without extra money or income", () => {
    const short = month(500, 100, 150, 800);
    expect(short).toMatchObject({ deficit: 350, saved: 0 });
    expect(from(short, "Groceries").extra).toBeGreaterThan(50);
    balances(short);
    const none = month(2000, 0, 169, 800);
    expect(from(none, "Groceries")).toEqual({ income: 169, extra: 0, deficit: 0, refunds: 0 });
    balances(none);
    balances(month(0, 300, 120, 100));
  });

  it("counts a category that got back more than it spent as money in, so both sides stay the same", () => {
    // 200 back on groceries, against 800 of housing: 600 of the income is left to pay for it
    const flow = month(2000, 0, -200, 800);
    expect(flow).toMatchObject({ income: 2000, refunds: 200, saved: 1400, total: 600 });
    expect(from(flow, "Housing")).toEqual({ income: 600, extra: 0, deficit: 0, refunds: 200 });
    balances(flow);
    // with savings drawn on, and extra money, as well
    balances(month(300, 0, -200, 800));
    balances(month(300, 100, -200, 1200));
  });
});

describe("reducer", () => {
  it("adds, edits and deletes money in, newest first", () => {
    let ds = dataset([]);
    ds = applyMutationToDataset(ds, { op: "upsertMoneyIn", entry: moneyIn("2026-09-01", 50, "a") });
    ds = applyMutationToDataset(ds, { op: "upsertMoneyIn", entry: moneyIn("2026-09-20", 80, "b") });
    ds = applyMutationToDataset(ds, { op: "upsertMoneyIn", entry: { ...moneyIn("2026-09-01", 60, "a") } });
    expect(ds.moneyIn.map((m) => [m.id, m.amount])).toEqual([["b", 80], ["a", 60]]);
    ds = applyMutationToDataset(ds, { op: "deleteMoneyIn", id: "b" });
    expect(ds.moneyIn.map((m) => m.id)).toEqual(["a"]);
  });

  it("renames categories everywhere", () => {
    const ds = dataset([tx({ date: "2026-09-01", amount: 1, category: "Groceries" })], {
      budgets: [{ month: "default", category: "Groceries", amount: 10 }],
    });
    const cats = ds.categories.map((c) => (c.name === "Groceries" ? { ...c, name: "Food" } : c));
    const next = applyMutationToDataset(ds, { op: "saveCategories", categories: cats, renames: [{ from: "Groceries", to: "Food" }] });
    expect(next.transactions[0].category).toBe("Food");
    expect(next.budgets[0].category).toBe("Food");
  });

  it("adds several expenses and replaces a split purchase's parts", () => {
    const ds = dataset([tx({ id: "a", date: "2026-09-01", amount: 5, category: "Groceries", group: "g1" }), tx({ id: "b", date: "2026-09-01", amount: 7, category: "Home", group: "g1" })]);
    const added = applyMutationToDataset(ds, { op: "addTransactions", txs: [tx({ id: "c", date: "2026-09-02", amount: 1, category: "Fees" }), tx({ id: "d", date: "2026-09-03", amount: 2, category: "Fees" })] });
    expect(added.transactions.map((t) => t.id)).toEqual(["d", "c", "a", "b"]);
    const regrouped = applyMutationToDataset(ds, { op: "saveTransactionGroup", group: "g1", txs: [tx({ id: "a", date: "2026-09-01", amount: 12, category: "Groceries", group: "" })] });
    expect(regrouped.transactions.map((t) => [t.id, t.amount, t.group])).toEqual([["a", 12, ""]]);
    expect(applyMutationToDataset(ds, { op: "deleteTransactionGroup", group: "g1" }).transactions).toEqual([]);
  });

  it("renames subcategories only within their category", () => {
    const ds = dataset([
      tx({ date: "2026-09-01", amount: 1, category: "Moradia", subcategory: "Aluguel" }),
      tx({ date: "2026-09-02", amount: 1, category: "Outros", subcategory: "Aluguel" }),
    ]);
    const look = { color: "#6b6a72", icon: "Package", archived: false, formerly: [], subsFormerly: {} };
    const categories = [{ ...look, name: "Housing", order: 0, subcategories: ["Rent"] }, { ...look, name: "Outros", order: 1, subcategories: ["Aluguel"] }];
    const next = applyMutationToDataset(ds, {
      op: "saveCategories",
      categories,
      renames: [{ from: "Moradia", to: "Housing" }],
      subRenames: [{ category: "Moradia", from: "Aluguel", to: "Rent" }],
    });
    expect(next.transactions.map((t) => [t.category, t.subcategory])).toEqual([
      ["Housing", "Rent"],
      ["Outros", "Aluguel"],
    ]);
    const withBill = applyMutationToDataset(
      { ...ds, subscriptions: [{ id: "s", name: "Aluguel", category: "Moradia", amount: 1, cycle: "monthly", billingDay: 1, payment: "", status: "active", trialEnd: "", priority: "important", notes: "", nextCharge: "", kind: "bill", subcategory: "Aluguel", merchant: "", varies: false }] },
      { op: "saveCategories", categories, renames: [{ from: "Moradia", to: "Housing" }], subRenames: [{ category: "Moradia", from: "Aluguel", to: "Rent" }] },
    );
    expect(withBill.subscriptions.map((s) => [s.category, s.subcategory])).toEqual([["Housing", "Rent"]]);
  });

  it("renames a payment method on expenses and recurring payments", () => {
    const base = dataset([tx({ date: "2026-09-01", amount: 1, category: "A", payment: "Crédito" }), tx({ date: "2026-09-02", amount: 1, category: "A", payment: "Pix" })]);
    const ds = {
      ...base,
      subscriptions: [{ id: "s", name: "Netflix", category: "A", amount: 1, cycle: "monthly" as const, billingDay: 1, payment: "Crédito", status: "active" as const, trialEnd: "", priority: "important" as const, notes: "", nextCharge: "", kind: "subscription" as const, subcategory: "", merchant: "", varies: false }],
    };
    const settings = { ...ds.settings, paymentMethods: ["Credit", "Pix"] };
    const next = applyMutationToDataset(ds, { op: "saveSettings", settings, paymentRenames: [{ from: "Crédito", to: "Credit" }] });
    expect(next.transactions.map((t) => t.payment)).toEqual(["Credit", "Pix"]);
    expect(next.subscriptions[0].payment).toBe("Credit");
    expect(next.settings.paymentMethods).toEqual(["Credit", "Pix"]);
  });

  it("replaces only the edited month's budget lines", () => {
    const ds = dataset([], { budgets: [{ month: "default", category: "A", amount: 1 }, { month: "2026-09", category: "A", amount: 2 }] });
    const next = applyMutationToDataset(ds, {
      op: "saveBudget",
      month: "2026-09",
      lines: [{ month: "2026-09", category: "B", amount: 3 }],
      income: { month: "2026-09", gross: 1, net: 1, note: "" },
    });
    expect(next.budgets).toEqual([{ month: "default", category: "A", amount: 1 }, { month: "2026-09", category: "B", amount: 3 }]);
    expect(next.incomes).toHaveLength(1);
  });
});

describe("demo data", () => {
  it("is deterministic and spans a year up to today", () => {
    const a = buildDemoDataset("pt", "2026-09-25");
    const b = buildDemoDataset("pt", "2026-09-25");
    expect(a.transactions.length).toBe(b.transactions.length);
    expect(a.transactions.length).toBeGreaterThan(400);
    // everything happened by today, except the installments still to come on the purchases in installments
    expect(a.transactions.every((t) => (t.date <= "2026-09-25" || t.billId === "plan_sofa" || t.billId === "plan_phone") && t.date >= "2025-10-01")).toBe(true);
    expect(a.transactions.filter((t) => t.billId === "plan_sofa")).toHaveLength(10);
    expect(a.transactions.filter((t) => t.billId === "plan_phone")).toHaveLength(12);
    // the car loan's payments since it was added (a year ago), logged
    const loan = a.transactions.filter((t) => t.billId === "plan_car").map((t) => t.date);
    expect(loan).toHaveLength(12);
    expect([loan[0], loan.at(-1)]).toEqual(["2026-09-15", "2025-10-15"]);
    expect(a.categories[0].name).toBe("Moradia");
    expect(buildDemoDataset("fr", "2026-09-25").categories[0].name).toBe("Logement");
  });

  it("has something to show everywhere: commitments in the budget, the car in net worth, goals in each state", () => {
    const ds = buildDemoDataset("en", "2026-09-25");
    const s = summarizeMonth(ds, "2026-09", "2026-09-25");
    expect(s.commitments.planned).toBeGreaterThan(700);
    // planned spending leaves room to save
    expect(s.income.net - s.budgetTotal).toBeGreaterThan(500);
    const worth = netWorth(ds, "2026-09-25");
    expect(worth.assets).toBeGreaterThan(30000);
    expect(worth.debts).toBeGreaterThan(15000);
    expect(new Set(ds.goals.map((g) => g.status))).toEqual(new Set(["active", "achieved"]));
    expect(ds.goals.some((g) => g.afterGoalId)).toBe(true);
    // twelve months of check-ins but this one
    expect(new Set(ds.balances.map((b) => b.date)).size).toBe(11);
  });
});

describe("month review", () => {
  const limit = (category: string, amount: number, month = "default") => ({ month, category, amount });

  it("adds up to the month: each category against its limit, what went over first", () => {
    const ds = dataset(
      [
        tx({ date: "2026-08-03", amount: 700, category: "Groceries" }),
        tx({ date: "2026-08-05", amount: 100, category: "Leisure", description: "Cinema" }),
        tx({ date: "2026-08-06", amount: 50, category: "Gifts" }),
        tx({ date: "2026-07-06", amount: 425, category: "Groceries" }),
      ],
      { budgets: [limit("Groceries", 600), limit("Leisure", 300)] },
    );
    const r = monthReview(ds, "2026-08", "2026-09-28");
    expect(r).toMatchObject({ spent: 850, planned: 900, change: 1, verdict: { kind: "spent", amount: 850, better: 50 } });
    expect(r.differences.rows.map((d) => [d.name, d.spent, d.limit, d.diff, d.usual])).toEqual([
      ["Groceries", 700, 600, 100, 425],
      // no limit: all of it is over
      ["Gifts", 50, 0, 50, 0],
      ["Leisure", 100, 300, -200, 0],
    ]);
    expect(r.differences.rows.reduce((n, d) => n + d.diff, 0)).toBe(r.spent - r.planned);
    expect(r.differences.rows[2].biggest).toMatchObject([{ description: "Cinema" }]);
  });

  it("without a plan, compares with what's usual, and with nothing at all in a first month", () => {
    const first = [tx({ date: "2026-07-03", amount: 100, category: "Leisure" })];
    const ds = dataset([...first, tx({ date: "2026-08-03", amount: 160, category: "Leisure" })]);
    const r = monthReview(ds, "2026-08", "2026-09-28");
    expect(r.verdict).toEqual({ kind: "spent", amount: 160, better: null });
    expect(r.differences.rows).toMatchObject([{ name: "Leisure", limit: 100, diff: 60 }]);
    expect(r.next.changes).toEqual([]);
    expect(monthReview(dataset(first), "2026-07", "2026-08-02").differences).toEqual({ rows: [], others: null });
  });

  it("lists the ones that matter and says the rest together, never just one of them", () => {
    const names = ["Housing", "Utilities", "Groceries", "Eating out", "Transportation", "Health", "Personal care", "Gifts"];
    const month = (n: number) =>
      monthReview(
        // the first six go over, by less and less; the others have some left
        dataset(names.slice(0, n).map((category, i) => tx({ date: "2026-08-03", amount: i < 6 ? 200 - i * 10 : 50, category })), { budgets: names.slice(0, n).map((c) => limit(c, 100)) }),
        "2026-08",
        "2026-09-28",
      ).differences;
    const eight = month(8);
    expect(eight.rows.map((d) => d.diff)).toEqual([100, 90, 80, 70, -50, -50]);
    expect(eight.others).toEqual({ count: 2, diff: 110 });
    const seven = month(7);
    expect(seven.rows.map((d) => d.diff)).toEqual([100, 90, 80, 70, 60, 50, -50]);
    expect(seven.others).toBeNull();
  });

  describe("limits for the next month", () => {
    const months = ["2026-06", "2026-07", "2026-08"];
    const each = (category: string, amounts: number[]) => amounts.map((amount, i) => tx({ date: `${months[i]}-03`, amount, category }));
    const budgets = [limit("Groceries", 600), limit("Leisure", 300), limit("Personal care", 200)];
    const ds = dataset(
      [
        // over the limit every month: the limit is unrealistic
        ...each("Groceries", [650, 680, 700]),
        // over once: a one-off, its limit stays
        ...each("Leisure", [100, 100, 400]),
        // barely touched
        ...each("Personal care", [40, 50, 60]),
        // no limit
        ...each("Gifts", [30, 30, 120]),
      ],
      { budgets },
    );

    it("suggests them from patterns across the last months, the ones worth the most first", () => {
      expect(monthReview(ds, "2026-08", "2026-09-28").next.changes.map((c) => [c.category, c.why, c.from, c.to, c.months])).toEqual([
        ["Personal care", "barely", 200, 60, 0],
        ["Groceries", "over", 600, 680, 3],
        ["Gifts", "none", 0, 60, 0],
      ]);
    });

    it("doesn't ask for a limit on a category that was hidden", () => {
      const gifts = { name: "Gifts", color: "", icon: "", order: 9, subcategories: [], archived: true, formerly: [], subsFormerly: {} };
      const hidden = { ...ds, categories: [...ds.categories.filter((c) => c.name !== "Gifts"), gifts] };
      expect(monthReview(hidden, "2026-08", "2026-09-28").next.changes.map((c) => c.category)).toEqual(["Personal care", "Groceries"]);
    });

    it("goes by the next month's own plan, and leaves old months alone", () => {
      const planned = { ...ds, budgets: [...budgets, limit("Groceries", 700, "2026-09"), limit("Personal care", 60, "2026-09")] };
      const next = monthReview(planned, "2026-08", "2026-09-02").next;
      expect(next).toMatchObject({ month: "2026-09", open: true, isOverride: true });
      expect(next.changes.map((c) => c.category)).toEqual(["Leisure", "Gifts"]);
      expect(monthReview(ds, "2026-08", "2026-10-02").next).toMatchObject({ open: false, changes: [] });
    });

    it("saves the ones taken, from the next month on or only for it, and can put it all back", () => {
      const { changes } = monthReview(ds, "2026-08", "2026-09-28").next;
      const taken = changes.filter((c) => c.category !== "Gifts");
      const save = (from: Dataset, plan: { month: string; lines: Dataset["budgets"] }) => applyMutationToDataset(from, { op: "saveBudget", month: plan.month, lines: plan.lines, income: null });
      const after = (only: boolean, from = ds) => {
        const plan = planWith(from, "2026-09", taken, only);
        const saved = save(from, plan);
        const undone = plan.undo.reduce(save, saved);
        const months = ["2026-08", "2026-09", "2026-10", "2027-05"];
        const limits = (d: Dataset) => months.map((m) => effectiveBudget(d.budgets, m).lines);
        expect(limits(undone)).toEqual(limits(from));
        expect(undone.budgets).toHaveLength(from.budgets.length);
        const [before, next, later, last] = limits(saved);
        // the month it's learnt from is never judged by what was learnt
        expect(before).toEqual(limits(from)[0]);
        return { target: plan.month, next, later, last };
      };
      const changed = { Groceries: 680, Leisure: 300, "Personal care": 60 };
      const same = { Groceries: 600, Leisure: 300, "Personal care": 200 };
      expect(after(false)).toEqual({ target: "2026-09+", next: changed, later: changed, last: changed });
      expect(after(true)).toEqual({ target: "2026-09", next: changed, later: same, last: same });
      // a month with a plan of its own: that's the one that changes
      const own = { ...ds, budgets: [...budgets, limit("Leisure", 50, "2026-09")] };
      expect(after(false, own)).toEqual({ target: "2026-09", next: { Groceries: 680, Leisure: 50, "Personal care": 60 }, later: same, last: same });
      // one already planned for later is replaced, and comes back too
      const planned = { ...ds, budgets: [...budgets, limit("Groceries", 900, "2027-01+"), limit("Groceries", 950, "2027-04+")] };
      expect(after(false, planned)).toEqual({ target: "2026-09+", next: changed, later: changed, last: changed });
      expect(after(true, planned)).toEqual({ target: "2026-09", next: changed, later: same, last: { Groceries: 950 } });
    });
  });

  it("sums a month up in one amount", () => {
    const at = (received: number, spent: number, planned: number, plannedSavings = 0) => verdictOf({ received, spent, planned, plannedSavings, saved: received - spent });
    expect(at(5000, 4000, 4500, 500)).toEqual({ kind: "saved", amount: 1000, better: 500 });
    expect(at(5000, 4800, 4500, 500)).toEqual({ kind: "saved", amount: 200, better: -300 });
    expect(at(5000, 5300, 4500, 500)).toEqual({ kind: "short", amount: 300, better: -800 });
    // spent more than came in, and still less than planned: that's good against the plan
    expect(at(3900, 4254, 5038, -1138)).toEqual({ kind: "short", amount: 354, better: 784 });
    expect(at(5000, 4000, 0)).toEqual({ kind: "saved", amount: 1000, better: null });
    expect(at(0, 4000, 3500)).toEqual({ kind: "spent", amount: 4000, better: -500 });
  });
});

describe("monthForecast", () => {
  const sub = {
    id: "netflix", name: "Netflix", category: "Subscriptions", amount: 18.99, cycle: "monthly" as const, billingDay: 15, payment: "Credit", status: "active" as const,
    trialEnd: "", priority: "important" as const, notes: "", nextCharge: "", kind: "subscription" as const, subcategory: "", merchant: "", varies: false,
  };
  // $10 of day-to-day spending every day of August and September: a usual day of exactly $10
  const everyDay = (month: string, days: number) => Array.from({ length: days }, (_, i) => tx({ date: `${month}-${String(i + 1).padStart(2, "0")}`, amount: 10, category: "Groceries" }));
  const history = [...everyDay("2026-08", 31), ...everyDay("2026-09", 30), tx({ date: "2026-09-01", amount: 1650, category: "Housing", type: "fixed" })];
  const october = [tx({ date: "2026-10-01", amount: 1650, category: "Housing", type: "fixed" }), ...everyDay("2026-10", 10)];

  it("adds the bills still due and a usual day for every day left", () => {
    const fc = monthForecast(dataset([...history, ...october], { subscriptions: [sub] }), "2026-10", "2026-10-10")!;
    expect(fc).toMatchObject({ spent: 1750, billsDue: 18.99, usualDaily: 10, daysLeft: 21, end: 1978.99, low: 1978.99, high: 1978.99 });
    expect(fc.path[0]).toEqual({ day: 10, value: 1750, low: 1750, high: 1750 });
    expect(fc.path.find((p) => p.day === 15)!.value).toBe(1750 + 18.99 + 50);
  });

  it("counts a bill that's due and not logged yet tomorrow, and widens with uneven days", () => {
    const lumpy = [...history, tx({ date: "2026-09-12", amount: 300, category: "Shopping" }), ...october];
    const fc = monthForecast(dataset(lumpy, { subscriptions: [{ ...sub, billingDay: 5 }] }), "2026-10", "2026-10-10")!;
    expect(fc.path.find((p) => p.day === 11)!.value - fc.path[0].value).toBeCloseTo(18.99 + fc.usualDaily, 0);
    expect(fc.high).toBeGreaterThan(fc.end);
    expect(fc.low).toBeLessThanOrEqual(fc.end);
    expect(fc.low).toBeGreaterThanOrEqual(fc.spent + fc.billsDue);
  });

  it("heads for the middle of the ways it could go, not for an average one big day pulls up", () => {
    // $300 once in two months: most three weeks don't have it
    const lumpy = [...history, tx({ date: "2026-09-12", amount: 300, category: "Shopping" }), ...october];
    const fc = monthForecast(dataset(lumpy), "2026-10", "2026-10-10")!;
    expect(fc.end).toBeGreaterThan(1750 + 200);
    expect(fc.end).toBeLessThan(1750 + 225);
    // what's said to be still to come adds up to it
    expect(fc.spent + fc.billsDue + fc.usualDaily * fc.daysLeft).toBeCloseTo(fc.end, 0);
    expect(chanceUnder(fc.ways!, fc.end)).toBeCloseTo(0.5, 1);
    expect(chanceUnder(fc.ways!, fc.high)).toBeCloseTo(5 / 6, 1);
  });

  it("has nothing left to go either way on the last day", () => {
    const all = [...history, ...everyDay("2026-10", 31)];
    expect(monthForecast(dataset(all), "2026-10", "2026-10-31")).toMatchObject({ end: 310, low: 310, high: 310, daysLeft: 0, ways: null, whole: null });
  });

  it("only forecasts the current month, and needs something to go on", () => {
    expect(monthForecast(dataset([...history, ...october]), "2026-09", "2026-10-10")).toBeNull();
    expect(monthForecast(dataset(october.slice(0, 3)), "2026-10", "2026-10-03")).toBeNull();
    // no history yet: this month's own days, once there are a few
    expect(monthForecast(dataset(october), "2026-10", "2026-10-10")?.usualDaily).toBe(10);
  });
});

describe("weekRhythm", () => {
  it("averages each weekday over the days covered, leaving bills out", () => {
    const ds = dataset([
      ...["2026-11-21", "2026-11-28", "2026-12-05", "2026-12-12"].map((d) => tx({ date: d, amount: 20, category: "Eating out", priority: "superfluous" })),
      ...["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"].map((d) => tx({ date: d, amount: 10, category: "Groceries", priority: "essential" })),
      tx({ date: "2026-11-15", amount: 0, category: "Groceries" }),
      tx({ date: "2026-11-18", amount: 1000, category: "Housing", billId: "rent" }),
    ]);
    const w = weekRhythm(ds, "2026-12-12")!;
    // from the first expense (Sunday the 15th): four of each weekday
    expect(w).toMatchObject({ from: "2026-11-15", to: "2026-12-12", weeks: 4, priciest: 6, superPeak: 6, superLow: 0 });
    expect(w.days[6]).toEqual({ dow: 6, avg: 20, superfluous: 20, rest: 0 });
    expect(w.days[1]).toEqual({ dow: 1, avg: 10, superfluous: 0, rest: 10 });
    expect(w.days[3].avg).toBe(0);
  });

  it("needs two weeks", () => {
    expect(weekRhythm(dataset([tx({ date: "2026-12-10", amount: 5, category: "Groceries" })]), "2026-12-12")).toBeNull();
    expect(weekRhythm(dataset([]), "2026-12-12")).toBeNull();
  });
});

describe("incomeSplit", () => {
  it("splits each month's income into priorities and what was left, counting money in", () => {
    const ds = dataset(
      [
        tx({ date: "2026-10-03", amount: 6000, category: "Housing", priority: "essential" }),
        tx({ date: "2026-11-03", amount: 2000, category: "Housing", priority: "essential" }),
        tx({ date: "2026-11-04", amount: 1000, category: "Groceries", priority: "important" }),
        tx({ date: "2026-11-05", amount: 500, category: "Eating out", priority: "superfluous" }),
        tx({ date: "2026-12-02", amount: 50, category: "Eating out", priority: "superfluous" }),
      ],
      { incomes: [{ month: "default", gross: 6500, net: 5000, note: "" }], moneyIn: [moneyIn("2026-11-20", 200)] },
    );
    const months = incomeSplit(ds, "2026-12", 6, "2026-12-10");
    expect(months.map((m) => m.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(months[0]).toMatchObject({ income: 5000, spent: 6000, saved: -1000, base: 6000, partial: false });
    expect(months[1]).toMatchObject({ essential: 2000, important: 1000, superfluous: 500, income: 5200, saved: 1700, base: 5200 });
    expect(months[2].partial).toBe(true);
    expect(incomeSplit(dataset([]), "2026-12")).toEqual([]);
  });
});

describe("topExpenses", () => {
  it("has the month's biggest ones, leaving bills, fixed costs and refunds out", () => {
    const ds = dataset([
      tx({ date: "2026-10-01", amount: 1650, category: "Housing", billId: "rent" }),
      tx({ date: "2026-10-02", amount: 90, category: "Housing", type: "fixed" }),
      tx({ date: "2026-10-03", amount: 60, category: "Leisure", recurring: true }),
      tx({ id: "small", date: "2026-10-04", amount: 5, category: "Eating out" }),
      tx({ id: "big", date: "2026-10-05", amount: 130, category: "Groceries" }),
      tx({ date: "2026-10-06", amount: -40, category: "Groceries" }),
      tx({ date: "2026-09-30", amount: 500, category: "Leisure" }),
    ]);
    expect(topExpenses(ds, "2026-10").map((t) => t.id)).toEqual(["big", "small"]);
    expect(topExpenses(ds, "2026-10", 1)).toHaveLength(1);
  });
});

describe("topMerchants", () => {
  it("ranks day-to-day spending by merchant, leaving bills and fixed costs out", () => {
    const ds = dataset([
      tx({ date: "2026-09-20", amount: 5, category: "Eating out", merchant: "Starbucks" }),
      tx({ date: "2026-10-01", amount: 1650, category: "Housing", merchant: "Landlord", type: "fixed" }),
      tx({ date: "2026-10-02", amount: 18.99, category: "Subscriptions", merchant: "Netflix", billId: "s1" }),
      tx({ date: "2026-10-03", amount: 6.5, category: "Eating out", merchant: "Starbucks" }),
      tx({ date: "2026-10-05", amount: 7, category: "Eating out", merchant: "starbucks " }),
      tx({ date: "2026-10-06", amount: 120, category: "Groceries", merchant: "Costco" }),
      tx({ date: "2026-10-07", amount: 30, category: "Home & household", merchant: "Costco" }),
      tx({ date: "2026-10-08", amount: -20, category: "Groceries", merchant: "Costco", description: "refund" }),
      tx({ date: "2026-10-08", amount: 12, category: "Eating out", merchant: "" }),
    ]);
    expect(topMerchants(ds, "2026-10")).toEqual([
      { name: "Costco", category: "Groceries", amount: 130, visits: 2, isNew: true },
      { name: "Starbucks", category: "Eating out", amount: 13.5, visits: 2, isNew: false },
    ]);
    // nothing earlier to compare with: nothing is "new"
    expect(topMerchants(dataset(ds.transactions.filter((t) => t.date >= "2026-10-01")), "2026-10").every((m) => !m.isNew)).toBe(true);
  });
});

describe("budgetStreak", () => {
  const budgets = [{ month: "default", category: "Groceries", amount: 500 }];
  const spend = (months: Record<string, number>, day = "02") => Object.entries(months).map(([m, amount]) => tx({ date: `${m}-${day}`, amount, category: "Groceries" }));

  it("counts finished months in a row within budget, and how many of the last twelve were", () => {
    const ds = dataset(spend({ "2026-06": 400, "2026-07": 500, "2026-08": 500.01, "2026-09": 300, "2026-10": 500, "2026-11": 20, "2026-12": 900 }), { budgets });
    // December isn't over: going past its budget hasn't ended anything yet
    expect(budgetStreak(ds, "2026-12", "2026-12-21")).toEqual({ count: 3, kept: 5, judged: 6 });
    // a month further on shows the same; one already over ends at itself
    expect(budgetStreak(ds, "2027-03", "2026-12-21").count).toBe(3);
    expect(budgetStreak(ds, "2026-07", "2026-12-21")).toEqual({ count: 2, kept: 2, judged: 2 });
    expect(budgetStreak(ds, "2026-08", "2026-12-21")).toEqual({ count: 0, kept: 2, judged: 3 });
    // and once December is over, it does
    expect(budgetStreak(ds, "2026-12", "2027-01-02").count).toBe(0);
  });

  it("goes back further than the twelve months it sums up", () => {
    const months = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`${i < 3 ? 2025 : 2026}-${String(i < 3 ? i + 10 : i - 2).padStart(2, "0")}`, 100]));
    expect(budgetStreak(dataset(spend(months), { budgets }), "2027-01", "2027-01-10")).toEqual({ count: 15, kept: 12, judged: 12 });
  });

  it("stops at a month with no plan or nothing logged", () => {
    const only = [{ month: "2026-10", category: "Groceries", amount: 500 }, { month: "2026-11", category: "Groceries", amount: 500 }];
    expect(budgetStreak(dataset(spend({ "2026-09": 100, "2026-10": 100, "2026-11": 100 }), { budgets: only }), "2026-12", "2026-12-21")).toEqual({ count: 2, kept: 2, judged: 2 });
    expect(budgetStreak(dataset(spend({ "2026-09": 100, "2026-11": 100 }), { budgets }), "2026-12", "2026-12-21")).toEqual({ count: 1, kept: 2, judged: 2 });
  });

  it("leaves out a first month that started part-way through", () => {
    expect(budgetStreak(dataset(spend({ "2026-11": 100 }, "20"), { budgets }), "2026-12", "2026-12-21")).toEqual({ count: 0, kept: 0, judged: 0 });
    expect(budgetStreak(dataset(spend({ "2026-11": 100 }, "07"), { budgets }), "2026-12", "2026-12-21").count).toBe(1);
  });

  it("has nothing to say without expenses", () => {
    expect(budgetStreak(dataset([], { budgets }), "2026-12", "2026-12-21")).toEqual({ count: 0, kept: 0, judged: 0 });
  });

  it("agrees with the month's own total and plan, commitments included", () => {
    const ds = buildDemoDataset("en", "2026-12-21");
    const months = Array.from({ length: 11 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);
    const kept = months.map((m) => summarizeMonth(ds, m, "2026-12-21")).map((s) => s.total <= s.budgetTotal);
    const streak = budgetStreak(ds, "2026-12", "2026-12-21");
    expect(streak.judged).toBe(11);
    expect(streak.kept).toBe(kept.filter(Boolean).length);
    expect(streak.count).toBe(kept.length - 1 - kept.lastIndexOf(false));
  });
});
