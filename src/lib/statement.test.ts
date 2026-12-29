import { describe, expect, it } from "vitest";
import { MONEY_IN, NOTHING_PICKED, subKey } from "./expense-list";
import { makeFormatters, translate, type TFn } from "./i18n";
import { buildStatement, periodName } from "./statement";
import type { Category, Locale, MoneyIn, Transaction } from "./types";

const words = (locale: Locale) => ({ t: ((key, vars) => translate(locale, key, vars)) as TFn, f: makeFormatters(locale, "CAD") });
const tx = (p: Partial<Transaction>): Transaction =>
  ({ id: "x", date: "2026-12-13", amount: 10, category: "Eating out", subcategory: "", description: "", merchant: "", payment: "Credit", priority: "important", notes: "", ...p }) as Transaction;
const gift = { id: "m", date: "2026-12-14", amount: 200, kind: "gift", from: "Grandma", description: "Christmas gift", notes: "", createdAt: "" } as unknown as MoneyIn;
const looks = new Map([["Eating out", { name: "Eating out", icon: "UtensilsCrossed", color: "#d95926", subcategories: [] } as unknown as Category]]);
const december = { from: "2026-12-01", to: "2026-12-31" };
const base = { ins: [] as MoneyIn[], period: december, picked: NOTHING_PICKED, query: "", looks, name: "Ana", today: "2026-12-16", ...words("en") };

describe("periodName", () => {
  it("goes by months when it covers whole ones, by dates otherwise", () => {
    const { f } = words("en");
    expect(periodName("2026-12-01", "2026-12-31", f)).toBe("December 2026");
    expect(periodName("2026-10-01", "2026-12-31", f)).toBe("October – December 2026");
    expect(periodName("2025-11-01", "2026-02-28", f)).toBe("November 2025 – February 2026");
    // all of a year is just the year
    expect(periodName("2025-01-01", "2025-12-31", f)).toBe("2025");
    expect(periodName("2025-01-01", "2026-12-31", f)).toBe("January 2025 – December 2026");
    expect(periodName("2026-12-03", "2026-12-15", f)).toBe("Dec 3 – 15, 2026");
    expect(periodName("2026-12-03", "2026-12-03", f)).toBe("Dec 3, 2026");
    expect(periodName("2026-10-01", "2026-12-31", words("pt").f)).toBe("Outubro – dezembro de 2026");
    expect(periodName("2026-12-03", "2026-12-15", words("fr").f)).toBe("3 – 15 déc. 2026");
  });
});

describe("buildStatement", () => {
  it("groups by category, the largest first, each with its subtotal and share", () => {
    const s = buildStatement({ ...base, rows: [tx({ amount: 9.14, description: "Coffee", merchant: "Tim Hortons" }), tx({ amount: 31.61 }), tx({ amount: 1650, category: "Housing" }), tx({ amount: -5, category: "Housing", description: "Deposit" }), tx({ amount: 1, category: "Health" })] });
    expect(s.total).toMatchObject({ amount: "$1,686.75", note: "5 expenses in 3 categories" });
    expect(s.categories.map((c) => [c.name, c.amount, c.share, c.rows.length])).toEqual([
      ["Housing", "$1,645.00", "98%", 2],
      ["Eating out", "$40.75", "2%", 2],
      ["Health", "$1.00", "<1%", 1],
    ]);
    expect(s.categories[0].part).toBe(1);
    expect(s.categories[1].rows[0]).toEqual({ date: "Dec 13", title: "Coffee", merchant: "Tim Hortons", payment: "Credit", amount: "$9.14", positive: false });
    // a refund reads as money back; a category with no look of its own still has one
    expect(s.categories[0]).toMatchObject({ look: { icon: "Package" }, rows: [{}, { amount: "+$5.00", positive: true }] });
    expect(s.others(1)).toEqual({ label: "2 more categories", amount: "$41.75" });
    expect(s.only).toBeNull();
  });

  it("lists money in apart, outside the total", () => {
    const s = buildStatement({ ...base, rows: [tx({ amount: 10 })], ins: [gift] });
    expect(s.total).toMatchObject({ amount: "$10.00", note: "1 expense in 1 category" });
    expect(s.moneyIn).toMatchObject({ amount: "+$200.00", rows: [{ title: "Christmas gift", merchant: "Grandma", payment: "Gift", amount: "+$200.00" }] });
    expect(buildStatement({ ...base, rows: [] }).moneyIn).toBeNull();
  });

  it("is about money in when only that was picked, by its kinds", () => {
    const sold = { ...gift, id: "s", date: "2026-12-20", amount: 50, kind: "sold", from: "", description: "Old bike" } as MoneyIn;
    const s = buildStatement({ ...base, rows: [], ins: [sold, gift], picked: { ...NOTHING_PICKED, categories: [MONEY_IN] } });
    expect(s.title).toBe("Money in statement");
    expect(s.total).toEqual({ label: "Total that came in", amount: "+$250.00", note: "2 entries of money in" });
    expect(s.categories.map((c) => [c.name, c.look.icon, c.amount, c.share])).toEqual([
      ["Gift", "Gift", "+$200.00", "80%"],
      ["Sold something", "Tag", "+$50.00", "20%"],
    ]);
    expect(s.categories[0].rows).toEqual([{ date: "Dec 14", title: "Christmas gift", merchant: "Grandma", payment: "", amount: "+$200.00", positive: true }]);
    expect([s.strip.values[13], s.strip.values[19]]).toEqual([200, 50]);
    expect(s.facts.map((x) => x.value)).toEqual(["2", "Dec 14"]);
    expect(s.moneyIn).toBeNull();
    expect(s.only).toContain("Money in");
  });

  it("keeps money in apart when it's picked with categories", () => {
    const s = buildStatement({ ...base, rows: [tx({ amount: 10 })], ins: [gift], picked: { ...NOTHING_PICKED, categories: ["Eating out", MONEY_IN] } });
    expect(s.total.amount).toBe("$10.00");
    expect(s.moneyIn?.amount).toBe("+$200.00");
    expect(s.only).toContain("Eating out, Money in");
  });

  it("says which filters were on", () => {
    const s = buildStatement({ ...base, rows: [tx({})], picked: { categories: ["Eating out", "Health"], subcategories: [], priorities: ["superfluous"], payments: ["Credit"] }, query: " coffee " });
    expect(s.only).toContain("Eating out, Health · Superfluous · Credit · “coffee”");
    const inside = { ...NOTHING_PICKED, categories: ["Eating out", "Health"], subcategories: [subKey("Eating out", "Coffee"), subKey("Eating out", "")] };
    expect(buildStatement({ ...base, rows: [tx({})], picked: inside }).only).toContain("Eating out (Coffee, No subcategory), Health");
  });

  it("shows a month day by day, averaged over the days there have been", () => {
    const s = buildStatement({ ...base, rows: [tx({ date: "2026-12-01", amount: 100 }), tx({ date: "2026-12-15", amount: 60 })] });
    expect(s.strip.values).toHaveLength(31);
    expect([s.strip.values[0], s.strip.values[14], s.strip.ends]).toEqual([100, 60, ["1", "31"]]);
    expect(s.facts.map((x) => x.value)).toEqual(["2", "$10.00", "Dec 1"]);
    // something dated later counts those days too; a month that's over counts all of it
    expect(buildStatement({ ...base, rows: [tx({ date: "2026-12-20", amount: 40 })] }).facts[1].value).toBe("$2.00");
    expect(buildStatement({ ...base, today: "2027-02-01", rows: [tx({ amount: 310 })] }).facts[1].value).toBe("$10.00");
  });

  it("shows a long period by months", () => {
    const s = buildStatement({ ...base, period: { from: "2026-10-01", to: "2026-12-31" }, rows: [tx({ date: "2026-10-05", amount: 30 }), tx({ date: "2026-12-05", amount: 60 })] });
    expect(s.strip).toEqual({ values: [30, 0, 60], ends: ["Oct", "Dec"] });
    expect(s.facts.slice(1)).toEqual([
      { label: "A month", value: "$30.00" },
      { label: "Biggest month", value: "Dec" },
    ]);
  });

  it("works out the months all time covers, with the year on each date", () => {
    const s = buildStatement({ ...base, period: {}, rows: [tx({ date: "2026-12-13" }), tx({ date: "2025-01-02" })] });
    expect(s.period).toBe("January 2025 – December 2026");
    expect(s.strip.values).toHaveLength(24);
    expect(s.strip.ends).toEqual(["Jan 2025", "Dec 2026"]);
    expect(s.categories[0].rows.map((r) => r.date)).toEqual(["Dec 13, 2026", "Jan 2, 2025"]);
  });

  it("never divides by a total that isn't there", () => {
    const s = buildStatement({ ...base, rows: [tx({ amount: -20 })] });
    expect(s.categories[0]).toMatchObject({ share: "", part: 0, amount: "-$20.00" });
    expect(s.strip.values.every((v) => v === 0)).toBe(true);
    expect(buildStatement({ ...base, rows: [] }).categories).toEqual([]);
  });
});
