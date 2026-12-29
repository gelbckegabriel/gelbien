import { describe, expect, it } from "vitest";
import { compareLoans, loanCourse, payingMore, plannedDate, type PayMore } from "./plan-sim";
import { planSchedule } from "./plans";
import type { Plan } from "./types";

const plan = (patch: Partial<Plan> = {}): Plan => ({
  id: "p", kind: "mortgage", name: "Our home", category: "Housing", subcategory: "", merchant: "", payment: "", price: 480000, downPayment: 96000, rate: 4.6, count: 300, amortization: "price",
  firstDate: "2027-01-01", extras: [], prepayments: [], rateChanges: [], accountId: "", countAsDebt: true, status: "active", notes: "", createdAt: "", endedOn: "", ...patch,
});
const more = (patch: Partial<PayMore> = {}): PayMore => ({ extra: 0, oneTime: 0, date: "2029-01-01", mode: "shorten", ...patch });

describe("payingMore", () => {
  it("changes nothing while nothing is tried", () => {
    const p = plan();
    expect(payingMore(p, more(), "2027-01")).toBe(p);
  });
  it("adds an extra from the next payment on, keeping what was paid before", () => {
    const p = plan({ extras: [{ from: "2027-02", amount: 50 }, { from: "2030-01", amount: 0 }] });
    expect(payingMore(p, more({ extra: 200 }), "2028-06").extras).toEqual([{ from: "2027-02", amount: 50 }, { from: "2028-06", amount: 200 }]);
  });
  it("keeps the loan's extras (a stop planned for later too) when only a one-time payment is tried", () => {
    const p = plan({ extras: [{ from: "2027-02", amount: 50 }, { from: "2030-01", amount: 0 }] });
    const next = payingMore(p, more({ extra: 50, oneTime: 10000 }), "2028-06");
    expect(next.extras).toBe(p.extras);
    expect(next.prepayments).toEqual([{ month: "2029-01", amount: 10000, mode: "shorten" }]);
  });
  it("can stop an extra", () => {
    const p = plan({ extras: [{ from: "2027-02", amount: 50 }] });
    expect(payingMore(p, more({ extra: 0 }), "2028-06").extras.at(-1)).toEqual({ from: "2028-06", amount: 0 });
  });
});

describe("plannedDate", () => {
  it("is never in the past, so nothing counts as already paid by itself", () => {
    expect(plannedDate("2027-01", "2026-12-16")).toBe("2027-01-01");
    expect(plannedDate("2026-12", "2026-12-16")).toBe("2027-01-01");
    expect(plannedDate("2026-10", "2026-12-01")).toBe("2027-01-01");
  });
});

describe("compareLoans", () => {
  const base = planSchedule(plan(), "CAD");
  it("finishes sooner with less interest", () => {
    const m = more({ extra: 200, oneTime: 10000 });
    const c = compareLoans(base, planSchedule(payingMore(plan(), m, "2027-01"), "CAD"), m);
    expect(c.sooner).toBe(53);
    expect(c.interestBase - c.interestNext).toBeCloseTo(56332.05, 1);
    expect(c.lowered).toBeNull();
  });
  it("keeps the end and lowers the payment", () => {
    const m = more({ oneTime: 10000, mode: "lower" });
    const c = compareLoans(base, planSchedule(payingMore(plan(), m, "2027-01"), "CAD"), m);
    expect(c.sooner).toBe(0);
    expect(c.lowered!.date).toBe("2029-02-01");
    expect(c.lowered!.amount).toBeLessThan(base[0].amount);
  });
  it("counts only the interest still to pay", () => {
    expect(compareLoans(base, base, more(), 101).interestBase).toBeLessThan(compareLoans(base, base, more()).interestBase);
  });
});

describe("loanCourse", () => {
  it("goes from what's borrowed to nothing", () => {
    const c = loanCourse(plan(), "CAD");
    expect(c.values[0]).toBe(384000);
    expect(c.values).toHaveLength(301);
    expect(c.done).toBe(300);
    expect(c.values.at(-1)).toBe(0);
  });
  it("has no end without an amount", () => {
    expect(loanCourse(plan({ price: 0, downPayment: 0 })).done).toBeNull();
  });
});
