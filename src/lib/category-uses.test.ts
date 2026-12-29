import { describe, expect, it } from "vitest";
import { categoryUses, paymentUses, usedBy } from "./category-uses";
import { buildDemoDataset } from "./demo";
import { subKey } from "./expense-list";
import type { Dataset } from "./types";

const demo = buildDemoDataset("en", "2026-12-21");
const only = (part: Partial<Dataset>): Dataset => ({ ...demo, transactions: [], subscriptions: [], plans: [], moneyIn: [], ...part });
const rent = { ...demo.subscriptions[0], category: "Pets", subcategory: "Food", payment: "Visa" };
const loan = { ...demo.plans[0], category: "Car", subcategory: "", payment: "Debit" };
const lunch = { ...demo.transactions[0], category: "Eating out", subcategory: "Lunch", payment: "Visa" };

describe("what uses a category", () => {
  it("counts its expenses, and knows of anything else that would be left without it", () => {
    const uses = categoryUses(only({ transactions: [lunch, lunch], subscriptions: [rent], plans: [loan], moneyIn: [{ ...demo.moneyIn[0], goes: [{ category: "Leisure", amount: 5 }, { category: "", amount: 5 }] }] }));
    expect(usedBy(uses, "Eating out")).toEqual({ expenses: 2, others: 0, any: true });
    expect(usedBy(uses, subKey("Eating out", "Lunch"))).toMatchObject({ expenses: 2 });
    for (const name of ["Pets", subKey("Pets", "Food"), "Car", "Leisure"]) expect(usedBy(uses, name)).toEqual({ expenses: 0, others: 1, any: true });
  });

  it("counts a bill that's paused and a loan that's stopped: they still name it", () => {
    const uses = categoryUses(only({ subscriptions: [{ ...rent, status: "cancelled" }], plans: [{ ...loan, status: "cancelled" }] }));
    expect([usedBy(uses, "Pets").any, usedBy(uses, "Car").any]).toEqual([true, true]);
  });

  it("finds nothing for one that's free, a subcategory of another with the same name, or one just added", () => {
    const uses = categoryUses(only({ subscriptions: [rent] }));
    expect(usedBy(uses, "Health").any).toBe(false);
    expect(usedBy(uses, subKey("Health", "Food")).any).toBe(false);
    expect(usedBy(uses, null).any).toBe(false);
  });

  it("does the same for payment methods", () => {
    const uses = paymentUses(only({ transactions: [lunch], subscriptions: [rent], plans: [loan] }));
    expect(usedBy(uses, "Visa")).toEqual({ expenses: 1, others: 1, any: true });
    expect(usedBy(uses, "Debit")).toEqual({ expenses: 0, others: 1, any: true });
    expect(usedBy(uses, "Cash").any).toBe(false);
  });
});
