import { describe, expect, it } from "vitest";
import { committedBills } from "./bills";
import { buildDemoDataset } from "./demo";
import { categoryPace, effectiveBudget, expectedPace } from "./finance";
import { commitmentMonths, dayTotals, monthDays, recurringGroups } from "./month-days";
import { commitments } from "./plans";
import { round2 } from "./utils";

const TODAY = "2026-12-16";
const MONTH = "2026-12";
const ds = buildDemoDataset("en", TODAY);
const none: ReadonlySet<string> = new Set();

describe("monthDays", () => {
  const days = monthDays(ds, MONTH, TODAY, none);
  const of = (name: string) => days.find((d) => d.name === name);

  it("puts bills, subscriptions, loans and installments on their day", () => {
    expect(of("Rent")).toMatchObject({ date: "2026-12-01", kind: "bill", state: "paid" });
    expect(of("Netflix")).toMatchObject({ date: "2026-12-18", kind: "subscription", state: "soon" });
    expect(of("Sofa")).toMatchObject({ date: "2026-12-08", kind: "installment", state: "auto" });
    // without its "· 15/57", and with what it takes off the loan
    expect(of("Car loan")).toMatchObject({ date: "2026-12-15", kind: "loan", state: "paid", principal: 435.61 });
    expect(of("Disney+")).toMatchObject({ date: "2026-12-25", state: "trial" });
    expect(days.map((d) => d.date)).toEqual([...days.map((d) => d.date)].sort());
  });

  it("is late only once its day has passed", () => {
    expect(of("GoodLife Fitness")?.state).toBe("late");
    const on = (today: string) => monthDays(ds, MONTH, today, none).find((d) => d.name === "GoodLife Fitness")?.state;
    expect(on("2026-12-12")).toBe("soon");
    expect(on("2026-12-13")).toBe("today");
    expect(on("2026-12-14")).toBe("late");
  });

  it("stops asking about a month that's been over for a week", () => {
    const asked = (today: string) => monthDays(ds, "2026-12", today, none).find((d) => d.name === "CAA")?.state;
    expect(asked("2027-01-04")).toBe("late");
    expect(asked("2027-01-05")).toBe("unlogged");
    expect(recurringGroups(ds, "2026-12", "2027-02-10", none).every((g) => g.late.length === 0)).toBe(true);
  });

  it("doesn't nag about a charge that was skipped", () => {
    const key = of("GoodLife Fitness")!.key;
    const skipped = new Set([key, of("Electricity")!.key]);
    expect(monthDays(ds, MONTH, TODAY, skipped).find((d) => d.key === key)?.state).toBe("skipped");
    expect(recurringGroups(ds, MONTH, TODAY, skipped).every((g) => g.late.length === 0)).toBe(true);
  });

  it("adds up to the budget's bills still to pay", () => {
    const due = committedBills(ds, MONTH, TODAY, none).reduce((a, c) => a + c.sub.amount, 0);
    expect(dayTotals(days)).toEqual({ paid: 2676.61, due: round2(due) });
  });
});

describe("recurringGroups", () => {
  it("lists every bill and subscription, the forgotten ones first", () => {
    const [bills, subs] = recurringGroups(ds, MONTH, TODAY, none);
    expect(bills).toMatchObject({ kind: "bill", monthly: 1953.67, yearly: 23444 });
    expect(bills.late.map((r) => r.sub.name)).toEqual(["Electricity"]);
    // by day, paid or not
    expect(bills.rows.map((r) => r.sub.name)).toEqual(["Rent", "Intact Insurance", "Koodo", "CAA"]);
    expect(subs.late.map((r) => r.sub.name)).toEqual(["GoodLife Fitness"]);
    expect(subs.rows.map((r) => r.sub.name)).toEqual(["iCloud+", "Spotify", "Netflix", "Disney+", "Amazon Prime"]);
    expect(subs.trials).toBe(14.99);
    expect(bills.late.length + bills.rows.length + subs.late.length + subs.rows.length).toBe(ds.subscriptions.length);
  });
});

describe("commitmentMonths", () => {
  const line = (data: typeof ds, name: string) => commitments(data, TODAY).lines.find((l) => l.plan.name === name)!;
  const states = (data: typeof ds, name: string) => commitmentMonths(line(data, name).plan, line(data, name).standing, data, TODAY).map((m) => m.state);

  it("follows a loan's payments as they're logged", () => {
    expect(states(ds, "Car loan")).toEqual(["made", "made", "made", "ahead", "ahead", "ahead"]);
    const id = line(ds, "Car loan").plan.id;
    const without = { ...ds, transactions: ds.transactions.filter((t) => !(t.billId === id && t.date.startsWith(MONTH))) };
    expect(states(without, "Car loan")).toEqual(["made", "made", "missed", "ahead", "ahead", "ahead"]);
    // its charge is there to log it
    const missed = commitmentMonths(line(without, "Car loan").plan, line(without, "Car loan").standing, without, TODAY)[2];
    expect(missed.charge).toMatchObject({ date: "2026-12-15" });
    expect(missed.charge?.paid).toBeUndefined();
  });

  it("counts installments by their expenses, with nothing to log", () => {
    const months = commitmentMonths(line(ds, "Sofa").plan, line(ds, "Sofa").standing, ds, TODAY);
    expect(months.map((m) => m.state)).toEqual(["made", "made", "made", "ahead", "ahead", "ahead"]);
    expect(months.every((m) => !m.charge)).toBe(true);
  });
});

describe("categoryPace", () => {
  it("splits the month's pace by category: with the commitments, it adds up to the same", () => {
    const limits = effectiveBudget(ds.budgets, MONTH).lines;
    const by = categoryPace(ds, MONTH, limits, 16, TODAY);
    expect(by.get("Transportation")).toBeCloseTo(168 + (64 * 16) / 31, 2);
    const total = [...by.values()].reduce((a, n) => a + n, 0) + 797.63;
    expect(total).toBeCloseTo(expectedPace(ds, MONTH, limits, TODAY)[15], 1);
  });
});
