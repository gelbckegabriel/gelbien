import { describe, expect, it } from "vitest";
import { newPart } from "@/lib/split";
import type { Dataset, Subscription, Transaction } from "@/lib/types";
import { expensesOf, fromHistory, initialForm, lastTimeAt, typeOf, usualPriority } from "./expense-form";

const tx = (p: Partial<Transaction>): Transaction =>
  ({ id: "x", date: "2026-12-01", amount: 10, category: "", subcategory: "", description: "", merchant: "", payment: "Credit", type: "variable", priority: "important", group: "", prices: [], ...p }) as Transaction;

describe("a priority for each part of a split", () => {
  const ds = {
    transactions: [
      tx({ category: "Groceries", merchant: "Costco", priority: "important", date: "2026-11-20" }),
      tx({ category: "Groceries", priority: "essential" }),
      tx({ category: "Groceries", priority: "essential" }),
      tx({ category: "Leisure", priority: "superfluous" }),
    ],
  } as unknown as Dataset;

  it("starts as it was the last time there, else as the category mostly is", () => {
    expect(usualPriority(ds, "Costco", "Groceries")).toBe("important");
    expect(usualPriority(ds, "Safeway", "Groceries")).toBe("essential");
    expect(usualPriority(ds, "", "Leisure")).toBe("superfluous");
    expect(usualPriority(ds, "", "Health")).toBeUndefined();
    expect(usualPriority(ds, "Costco", "")).toBeUndefined();
  });

  it("is saved with each one, whatever the form's own is", () => {
    const base = tx({ amount: 30, priority: "important" });
    const parts = [newPart("Groceries", "", [20], "", undefined, "essential"), newPart("Leisure", "", [6], "", "t2", "superfluous"), newPart("Other", "", [4])];
    const saved = expensesOf(base, parts, { before: [tx({ id: "t2", type: "fixed", group: "g" })], bills: [] });
    expect(saved.map((x) => [x.category, x.priority, x.type])).toEqual([
      ["Groceries", "essential", "variable"],
      ["Leisure", "superfluous", "fixed"],
      ["Other", "important", "variable"],
    ]);
    expect(new Set(saved.map((x) => x.group))).toEqual(new Set(["g"]));
  });
});

describe("an amount that was added up", () => {
  it("opens with its prices, a refund's too, and without them once it was changed elsewhere", () => {
    const ds = { transactions: [], settings: { paymentMethods: ["Credit"] } } as unknown as Dataset;
    expect(initialForm(ds, tx({ amount: 15.7, prices: [12.5, 3.2] }))).toMatchObject({ amount: "15.7", prices: [12.5, 3.2] });
    expect(initialForm(ds, tx({ amount: -15.7, prices: [12.5, 3.2] }))).toMatchObject({ amount: "15.7", refund: true, prices: [12.5, 3.2] });
    expect(initialForm(ds, tx({ amount: 20, prices: [12.5, 3.2] }))).toMatchObject({ amount: "20", prices: [] });
    expect(initialForm(ds, tx({ amount: 20 })).prices).toEqual([]);
    expect(initialForm(ds, null).prices).toEqual([]);
  });
});

describe("a fixed cost, without asking", () => {
  const rent = { id: "s", name: "Rent", merchant: "Bow River Apartments", category: "Housing", amount: 1650, status: "active" } as Subscription;
  const typed = tx({ category: "Housing", merchant: "Bow River Apartments", amount: 1650 });

  it("is what's marked recurring, or pays something of the list", () => {
    expect(typeOf(tx({}), [rent])).toBe("variable");
    expect(typeOf(tx({ recurring: true }), [])).toBe("fixed");
    expect(typeOf(tx({ billId: "s" }), [])).toBe("fixed");
  });

  it("is also one of the list typed by hand, at about its price", () => {
    expect(typeOf(typed, [rent])).toBe("fixed");
    expect(typeOf({ ...typed, amount: 1700 }, [rent])).toBe("fixed");
    // something else paid to the same people
    expect(typeOf({ ...typed, amount: 60 }, [rent])).toBe("variable");
    expect(typeOf({ ...typed, amount: -1650 }, [rent])).toBe("variable");
    expect(typeOf(typed, [{ ...rent, status: "cancelled" }])).toBe("variable");
  });

  it("stays as it was saved, unless that's what changed", () => {
    expect(typeOf(tx({ amount: 12 }), [], tx({ type: "fixed" }))).toBe("fixed");
    // an installment is linked to its plan, and isn't one
    expect(typeOf(tx({ billId: "plan" }), [], tx({ billId: "plan" }))).toBe("variable");
    expect(typeOf(tx({ recurring: true }), [], tx({}))).toBe("fixed");
    expect(typeOf(tx({}), [], tx({ recurring: true, type: "fixed" }))).toBe("variable");
  });

  it("goes with the purchase, for its refund", () => {
    const [refund] = expensesOf(tx({ amount: -1650 }), null, { before: [], bills: [], refundOf: tx({ type: "fixed" }) });
    expect(refund.type).toBe("fixed");
  });
});

describe("what a shop's history fills in", () => {
  const listed = (name: string, subcategories: string[], archived = false) => ({ name, subcategories, archived, color: "", icon: "", order: 0 });
  const ds = (categories: ReturnType<typeof listed>[], paymentMethods = ["Credit", "Debit"]) =>
    ({
      categories,
      settings: { paymentMethods },
      transactions: [
        tx({ category: "Groceries", subcategory: "Supermarket", merchant: "Costco", payment: "Debit", date: "2026-11-20" }),
        tx({ category: "Home", subcategory: "Cleaning", merchant: "Costco", payment: "Credit", date: "2026-10-02" }),
      ],
    }) as unknown as Dataset;
  const filled = (from: Dataset) => fromHistory(from, "costco", initialForm(from, null), new Set(), false);
  const home = listed("Home", ["Cleaning"]);

  it("is all of the last time there, while it can still be picked", () => {
    expect(filled(ds([listed("Groceries", ["Supermarket"]), home]))).toMatchObject({ merchant: "Costco", patch: { category: "Groceries", subcategory: "Supermarket", payment: "Debit" } });
  });

  it("never brings back a subcategory or a payment method that was deleted", () => {
    const from = ds([listed("Groceries", ["Bakery"]), home], ["Credit"]);
    expect(filled(from)).toMatchObject({ patch: { category: "Groceries", subcategory: "" } });
    expect(filled(from)!.patch.payment).toBeUndefined();
    // nor when the category is picked by hand first
    expect(lastTimeAt(from, "Costco", "Groceries")).toMatchObject({ subcategory: "", payment: "" });
  });

  it("goes back to the time before when the category was hidden, or is only about the shop when there's none", () => {
    expect(filled(ds([listed("Groceries", ["Supermarket"], true), home]))).toMatchObject({ patch: { category: "Home", subcategory: "Cleaning" } });
    const none = filled(ds([listed("Groceries", ["Supermarket"], true)]))!;
    expect([none.patch.category, none.patch.payment]).toEqual([undefined, "Debit"]);
  });
});
