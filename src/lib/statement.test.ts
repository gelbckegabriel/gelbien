import { describe, expect, it } from "vitest";
import { NOTHING_PICKED } from "./expense-list";
import { makeFormatters, translate, type TFn } from "./i18n";
import { buildStatement } from "./statement";
import type { Category, MoneyIn, Transaction } from "./types";

const t: TFn = (key, vars) => translate("en", key, vars);
const tx = (p: Partial<Transaction>): Transaction =>
  ({ id: "x", date: "2026-12-13", amount: 10, category: "Eating out", subcategory: "", description: "", merchant: "", payment: "Credit", priority: "important", notes: "", ...p }) as Transaction;
const looks = new Map([["Eating out", { name: "Eating out", icon: "UtensilsCrossed", color: "#d95926", subcategories: [] } as unknown as Category]]);
const base = { ins: [] as MoneyIn[], month: "2026-12" as string | null, picked: NOTHING_PICKED, query: "", looks, name: "Ana", today: "2026-12-16", t, f: makeFormatters("en", "CAD") };

describe("buildStatement", () => {
  it("adds up what's listed, by category and in all", () => {
    const s = buildStatement({ ...base, rows: [tx({ amount: 9.14, description: "Coffee", merchant: "Tim Hortons" }), tx({ amount: 31.61 }), tx({ amount: 1650, category: "Housing" }), tx({ amount: -5, category: "Housing" })] });
    expect(s.total.amount).toBe("$1,685.75");
    expect(s.categories.map((c) => [c.name, c.amount])).toEqual([
      ["Housing", "$1,645.00"],
      ["Eating out", "$40.75"],
    ]);
    expect(s.pages[0][0]).toMatchObject({ title: "Coffee", details: "Eating out · Tim Hortons", amount: "$9.14", positive: false });
    // a refund reads as money back; a category with no look of its own still has one
    expect(s.pages[0][3]).toMatchObject({ amount: "+$5.00", positive: true, look: { icon: "Package" } });
    expect(s.only).toBeNull();
  });

  it("lists money in apart, outside the total", () => {
    const s = buildStatement({ ...base, rows: [tx({ amount: 10 })], ins: [{ id: "m", date: "2026-12-14", amount: 200, kind: "gift", from: "Grandma", description: "Christmas gift", notes: "", createdAt: "" } as unknown as MoneyIn] });
    expect(s.total).toMatchObject({ amount: "$10.00", note: "1 expense" });
    expect(s.pages[0][1]).toMatchObject({ kind: "in", title: "Christmas gift", details: "Gift · Grandma", amount: "+$200.00" });
  });

  it("says which filters were on", () => {
    const s = buildStatement({ ...base, rows: [tx({})], picked: { categories: ["Eating out", "Health"], priorities: ["superfluous"], payments: ["Credit"] }, query: " coffee " });
    expect(s.only).toContain("Eating out, Health · Superfluous · Credit · “coffee”");
  });

  it("names the months it covers for all time, with the year on each date", () => {
    const s = buildStatement({ ...base, month: null, rows: [tx({ date: "2026-12-13" }), tx({ date: "2025-01-02" })] });
    expect(s.period).toBe("January 2025 – December 2026");
    expect(s.pages[0].map((l) => l.year)).toEqual(["2026", "2025"]);
    // one month: the year is in the header
    expect(buildStatement({ ...base, rows: [tx({})] }).pages[0][0].year).toBe("");
  });

  it("splits a long list into pages", () => {
    const s = buildStatement({ ...base, rows: Array.from({ length: 250 }, () => tx({ amount: 1 })) });
    expect(s.pages.map((p) => p.length)).toEqual([90, 90, 70]);
    expect(s.pageOf(2)).toBe("Page 2 of 3");
    expect(buildStatement({ ...base, rows: [] }).pages).toEqual([[]]);
  });
});
