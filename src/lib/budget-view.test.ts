import { describe, expect, it } from "vitest";
import { budgetRows, needsLook } from "./budget-view";
import type { BillCharge } from "./bills";
import type { Plan, Subscription } from "./types";

const bill = (name: string, category: string, amount: number, plan?: Plan): BillCharge => ({
  sub: {
    id: name, name, category, amount, cycle: "monthly", billingDay: 28, payment: "Credit", status: "active", trialEnd: "", priority: "important", notes: "", nextCharge: "",
    kind: "bill", subcategory: "", merchant: "", varies: false,
  } satisfies Subscription,
  date: "2026-12-28",
  plan,
});
const cats = (...names: string[]) => names.map((name) => ({ name, color: "#fff", icon: "Package" }));
const base = { committed: [], covered: new Map<string, number>(), planned: 5000, warnAt: 0.85 };

describe("needsLook", () => {
  it("asks for more than 130% of the limit", () => {
    expect(needsLook(130, 100, 5000)).toBe(false);
    expect(needsLook(130.01, 100, 5000)).toBe(true);
    // a few dollars over isn't worth the top of the page
    expect(needsLook(373.94, 360, 5037.63)).toBe(false);
  });

  it("or a lot of money, however small a share of a big limit it is", () => {
    // 2% of the plan: $100
    expect(needsLook(1800, 1700, 5000)).toBe(false);
    expect(needsLook(1800.01, 1700, 5000)).toBe(true);
  });

  it("never without a limit, or under it", () => {
    expect(needsLook(500, 0, 5000)).toBe(false);
    expect(needsLook(100, 100, 5000)).toBe(false);
  });
});

describe("budgetRows", () => {
  it("counts the bills still to come, and says a category will be short because of them", () => {
    const { fine, look } = budgetRows({ ...base, categories: cats("Transportation"), limits: { Transportation: 360 }, spent: new Map([["Transportation", 245.94]]), committed: [bill("CAA", "Transportation", 128)] });
    expect(look).toEqual([]);
    expect(fine[0]).toMatchObject({ bills: 128, billNames: ["CAA"], left: -13.94, note: "short" });
  });

  it("leaves a loan's payment to the commitments", () => {
    const loan = { id: "car", kind: "carLoan" } as Plan;
    const { fine } = budgetRows({ ...base, categories: cats("Transportation"), limits: { Transportation: 360 }, spent: new Map(), committed: [bill("Car loan", "Transportation", 547.72, loan)] });
    expect(fine[0]).toMatchObject({ bills: 0, left: 360, note: null });
  });

  it("says when extra money paid for what went over, all of it or a part", () => {
    const spent = new Map([["A", 260], ["B", 200]]);
    const { look, fine } = budgetRows({ ...base, categories: cats("A", "B"), limits: { A: 160, B: 100 }, spent, covered: new Map([["A", 100], ["B", 20]]) });
    // what it paid for isn't off the budget: only the other one needs a look
    expect(look.map((r) => [r.name, r.note, r.left])).toEqual([["B", "partly", -100]]);
    expect(fine.map((r) => [r.name, r.note, r.left])).toEqual([["A", "covered", -100]]);
  });

  it("only calls it close when it isn't just bills paid as planned", () => {
    const run = (pace: number) => budgetRows({ ...base, categories: cats("Housing"), limits: { Housing: 1700 }, spent: new Map([["Housing", 1674.5]]), pace: new Map([["Housing", pace]]) }).fine[0].note;
    expect(run(1687.66)).toBeNull();
    expect(run(900)).toBe("close");
  });

  it("sorts the rest by what's left, and keeps categories without a limit apart", () => {
    const { fine, open, empty } = budgetRows({ ...base, categories: cats("A", "B", "C", "D"), limits: { A: 50, B: 200 }, spent: new Map([["C", 12]]) });
    expect(fine.map((r) => r.name)).toEqual(["B", "A"]);
    expect(open.map((r) => r.name)).toEqual(["C"]);
    expect(empty.map((r) => r.name)).toEqual(["D"]);
  });
});
