import { describe, expect, it } from "vitest";
import { asOf } from "./as-of";
import { applyMutationToDataset } from "./data/reducer";
import { buildDemoDataset } from "./demo";
import { budgetStreak, effectiveBudget, incomeSplit, summarizeMonth } from "./finance";
import { accountsReserve, netWorth, netWorthSeries, worthChange } from "./goals";
import { monthDays } from "./month-days";
import { limitsWithout } from "./plan-months";
import { commitments, hasPast, stopped } from "./plans";
import { monthReview } from "./review";
import type { Account, BudgetLine, Dataset, Mutation, Plan } from "./types";
import { addMonths, lastDayOf, monthOf, monthRange, todayISO } from "./utils";
import { worthAhead } from "./worth-ahead";
import { yearReview } from "./year-review";

/*
 * What's changed today must never change how a finished month went. Anything new the app lets you do to a record goes in
 * `changes`: if a month that's over reads it from the record as it is now, this says so.
 */
const today = "2026-12-28";
const month = monthOf(today);
const ds = buildDemoDataset("en", today);
const after = (list: Mutation[], from = ds) => list.reduce(applyMutationToDataset, from);

/** Everything the app says about each month that's over */
function past(d: Dataset) {
  const over = monthRange(addMonths(month, -1), 11);
  const worth = netWorthSeries(d, month, 12);
  return {
    months: Object.fromEntries(
      over.map((m) => {
        const s = summarizeMonth(d, m, today);
        const review = monthReview(d, m, today);
        return [
          m,
          {
            spent: s.total,
            plan: s.budgetTotal,
            left: s.remaining,
            saved: s.saved,
            commitments: s.commitments,
            over: s.byCategory.filter((c) => c.budget > 0 && c.own > c.budget).map((c) => c.name),
            fixed: s.fixed,
            verdict: review.verdict,
            reviewWorth: review.netWorth,
            differences: review.differences.rows.map((x) => [x.name, x.diff]),
            worth: worth.find((x) => x.month === m)?.total,
            reserve: accountsReserve(d, lastDayOf(m)),
            // where it was heading then
            ahead: (({ past, ahead, moves, saving, ends }) => ({ past, ahead, moves, saving, ends: ends.map((e) => [e.month, e.plan.id, e.monthly]) }))(worthAhead(asOf(d, lastDayOf(m)), 5, 7, lastDayOf(m))),
            loans: monthDays(d, m, today).filter((x) => x.kind === "loan" && x.state === "paid").map((x) => [x.name, x.amount]),
          },
        ];
      }),
    ),
    streak: budgetStreak(d, month, today),
    priorities: incomeSplit(d, addMonths(month, -1), 6, today),
  };
}

const loan = ds.plans.find((p) => p.kind !== "installments")!;
const phone = ds.plans.find((p) => p.name === "iPhone 16")!;
const bill = ds.subscriptions.find((s) => s.name === "Netflix")!;
const cancelRest = (p: Plan): Mutation[] => [
  { op: "deleteTransactions", ids: ds.transactions.filter((t) => t.billId === p.id && t.date > today).map((t) => t.id) },
  { op: "upsertPlan", plan: stopped(p, today) },
];
const added = (patch: Partial<Account>, date = today): Mutation[] => [
  { op: "upsertAccount", account: { ...ds.accounts[0], id: "new", name: "Old savings", hadBefore: true, ...patch } },
  { op: "saveBalances", balances: [{ accountId: "new", date, balance: 10000 }] },
];
const gone = (name: string): Mutation[] => [
  { op: "saveCategories", categories: ds.categories.filter((c) => c.name !== name), renames: [] },
  ...limitsWithout(ds.budgets, month, [name]).map((plan): Mutation => ({ op: "saveBudget", ...plan, income: null })),
];
const newPlan = (share: number): BudgetLine[] => Object.entries(effectiveBudget(ds.budgets, month).lines).map(([category, amount]) => ({ month: `${month}+`, category, amount: amount * share }));

describe("a month that's over stays as it was", () => {
  const changes: Record<string, Mutation[]> = {
    "closing an account": [{ op: "upsertAccount", account: { ...ds.accounts[0], archived: true } }, { op: "saveBalances", balances: [{ accountId: ds.accounts[0].id, date: today, balance: 0 }] }],
    "adding an account": added({}),
    "a check-in": [{ op: "saveBalances", balances: ds.accounts.map((a) => ({ accountId: a.id, date: today, balance: 5 })) }],
    "accounts in another order": [{ op: "orderAccounts", ids: ds.accounts.map((a) => a.id).reverse() }],
    "stopping a loan": [{ op: "upsertPlan", plan: stopped(loan, today) }],
    "a new rate on a loan": [{ op: "upsertPlan", plan: { ...loan, rateChanges: [{ from: "2027-01", rate: 3, keep: "end" }] } }],
    "paying more on a loan": [{ op: "upsertPlan", plan: { ...loan, extras: [{ from: "2027-01", amount: 100 }] } }],
    "cancelling the rest of a purchase": cancelRest(phone),
    "a bill at another price": [{ op: "upsertSubscription", sub: { ...bill, amount: 99 } }],
    "cancelling a bill": [{ op: "upsertSubscription", sub: { ...bill, status: "cancelled" } }],
    "deleting a bill": [{ op: "deleteSubscription", id: bill.id }],
    "a bill of another priority": [{ op: "upsertSubscription", sub: { ...bill, priority: "essential" } }],
    "deleting a goal": [{ op: "deleteGoal", id: ds.goals[0].id }],
    "hiding a category": [{ op: "saveCategories", categories: ds.categories.map((c) => (c.name === "Groceries" ? { ...c, archived: true } : c)), renames: [] }],
    "removing a category": gone("Education & career"),
    "renaming a payment method": [{ op: "saveSettings", settings: ds.settings, paymentRenames: [{ from: "Credit", to: "Visa" }] }],
    "when pay comes in": [{ op: "saveSettings", settings: { ...ds.settings, payday: "biweekly:2027-01-08" } }],
    "another warning level": [{ op: "saveSettings", settings: { ...ds.settings, warnAt: 0.5 } }],
    "a new plan": [{ op: "saveBudget", month: `${month}+`, lines: newPlan(0.5), income: { month: `${month}+`, gross: 0, net: 9000, note: "" } }],
    "a new salary, on limits for this month only": [{ op: "saveBudget", month, lines: newPlan(0.5).map((l) => ({ ...l, month })), income: { month: `${month}+`, gross: 0, net: 9000, note: "" }, clearIncome: true }],
  };
  const before = past(ds);
  it.each(Object.entries(changes))("%s", (_, list) => {
    expect(past(after(list))).toEqual(before);
  });
});

describe("a commitment that's stopped", () => {
  it("is gone from today on", () => {
    const d = after([{ op: "upsertPlan", plan: stopped(loan, today) }]);
    expect(commitments(d, today).lines.map((l) => l.plan.id)).not.toContain(loan.id);
    expect(summarizeMonth(d, addMonths(month, 1), today).commitments.planned).toBeCloseTo(summarizeMonth(ds, addMonths(month, 1), today).commitments.planned - 547.72, 2);
    expect(monthDays(d, addMonths(month, 1), today).some((x) => x.id === loan.id)).toBe(false);
    // this month's was paid already: it stays in the plan it was paid from
    expect(summarizeMonth(d, month, today).commitments).toEqual(summarizeMonth(ds, month, today).commitments);
  });

  it("isn't asked about when it stops before a payment", () => {
    const unpaid = { ...ds, transactions: ds.transactions.filter((t) => !(t.billId === loan.id && monthOf(t.date) === month)) };
    const d = after([{ op: "upsertPlan", plan: stopped(loan, today) }], unpaid);
    expect(monthDays(d, month, today).some((x) => x.id === loan.id)).toBe(false);
    expect(summarizeMonth(d, month, today).commitments.planned).toBe(summarizeMonth(d, month, today).commitments.paid);
  });

  it("was owed until the day the rest was cancelled", () => {
    const d = after(cancelRest(phone));
    expect(netWorth(d, "2026-11-30").total).toBe(netWorth(ds, "2026-11-30").total);
    expect(netWorth(d, today).debts).toBeLessThan(netWorth(ds, today).debts);
  });

  it("is kept only when it has payments from past months", () => {
    expect([loan, phone].map((p) => hasPast(p, ds, today))).toEqual([true, true]);
    const typo = { ...loan, id: "typo", category: "Health", createdAt: `${today}T10:00:00.000Z` };
    expect(hasPast(typo, ds, today)).toBe(false);
    // bought this month: nothing to keep yet
    expect(hasPast(phone, ds, phone.firstDate)).toBe(false);
  });
});

describe("growth", () => {
  const start = "2026-01-31";
  const growth = (d: Dataset, from = start, to = today) => worthChange(d, from, to)!;

  it("leaves out what was already in an account when it was added", () => {
    expect(growth(ds).brought).toBe(0);
    const d = after(added({}));
    expect(growth(d)).toEqual({ change: growth(ds).change, brought: 10000 });
    // it's in the total all the same, and what it does from then on counts
    expect(netWorth(d, today).total).toBeCloseTo(netWorth(ds, today).total + 10000, 2);
    const later = after([{ op: "saveBalances", balances: [{ accountId: "new", date: "2027-01-20", balance: 10500 }] }], d);
    expect(growth(later, start, "2027-01-31").change - growth(ds, start, "2027-01-31").change).toBeCloseTo(500, 2);
    expect(growth(later, today, "2027-01-31").brought).toBe(0);
  });

  it("counts a debt that was already there the same way, and one that's really new as it is", () => {
    expect(growth(after(added({ type: "loan" }))).brought).toBe(-10000);
    expect(growth(after(added({ type: "loan" }))).change).toBe(growth(ds).change);
    expect(growth(after(added({ hadBefore: false }))).change).toBeCloseTo(growth(ds).change + 10000, 2);
  });

  it("is the same on Goals, in the month's review and in the year's", () => {
    const d = after(added({}, "2026-11-20"));
    for (const m of ["2026-10", "2026-11"]) expect(monthReview(d, m, today).netWorth!.change).toBeCloseTo(netWorth(ds, lastDayOf(m)).total - netWorth(ds, lastDayOf(addMonths(m, -1))).total, 2);
    expect(yearReview(d, 2026, today)!.worth!.change).toBe(yearReview(ds, 2026, today)!.worth!.change);
    expect(worthChange(ds, "2025-01-31", today)).toBeNull();
  });
});

describe("a category that's removed", () => {
  const line = (key: string, category: string, amount: number): BudgetLine => ({ month: key, category, amount });

  it("leaves the plan from this month on, also the ones made for later", () => {
    const rows = [line("default", "A", 1), line("default", "B", 2), line("2026-12", "B", 5), line("2026-12", "A", 6), line("2026-11", "B", 7), line("2027-03+", "A", 3), line("2027-03+", "B", 4), line("2027-06+", "A", 9)];
    const saved = limitsWithout(rows, "2026-12", ["B"]);
    expect(saved).toEqual([
      { month: "2026-12+", lines: [line("2026-12+", "A", 1)] },
      { month: "2027-03+", lines: [line("2027-03+", "A", 3)] },
      { month: "2027-06+", lines: [line("2027-06+", "A", 9)] },
      { month: "2026-12", lines: [line("2026-12", "A", 6)] },
    ]);
    const d = after(saved.map((plan): Mutation => ({ op: "saveBudget", ...plan, income: null })), { ...ds, budgets: rows });
    const at = (m: string) => effectiveBudget(d.budgets, m).lines;
    expect([at("2026-10"), at("2026-11"), at("2026-12"), at("2027-01"), at("2027-04"), at("2027-07")]).toEqual([{ A: 1, B: 2 }, { B: 7 }, { A: 6 }, { A: 1 }, { A: 3 }, { A: 9 }]);
    expect(limitsWithout(rows, "2026-12", ["C"])).toEqual([]);
  });

  it("can be the only one the plan had", () => {
    const saved = limitsWithout([line("default", "B", 2)], "2026-12", ["B"]);
    expect(saved).toEqual([{ month: "2026-12+", lines: [line("2026-12+", "B", 0)] }]);
    const d = after(saved.map((plan): Mutation => ({ op: "saveBudget", ...plan, income: null })), { ...ds, budgets: [line("default", "B", 2)] });
    expect(effectiveBudget(d.budgets, "2026-12").lines).toEqual({});
    expect(effectiveBudget(d.budgets, "2026-11").lines).toEqual({ B: 2 });
  });
});

it("tells the day by itself", () => expect(stopped(loan).endedOn).toBe(todayISO()));
