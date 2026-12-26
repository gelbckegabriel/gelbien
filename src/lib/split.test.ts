import { describe, expect, it } from "vitest";
import { keptPrices, newPart, overTotal, partTotal, cutPrices, movedTo, placePrices, pricesOf, putPrices, runAt, runsOf, sumOfParts, typedPrices, typeKey, withoutPart, withPrices, withRest, type SplitPart } from "./split";

const part = (category: string, ...prices: number[]) => newPart(category, "", prices);
const amounts = (parts: SplitPart[]) => parts.map(partTotal);

describe("splitting a purchase", () => {
  it("gives one part whatever the others leave of the total", () => {
    const [a, b, c] = [part("Groceries", 129.3), part("Home"), part("Other")];
    const total = { key: a.key, text: "129,30" };
    expect(amounts(withRest([a, b, c], total))).toEqual([129.3, 0, 0]);
    b.prices = [42.9];
    expect(amounts(withRest([a, b, c], total))).toEqual([86.4, 42.9, 0]);
    c.prices = [4, 6];
    const parts = withRest([a, b, c], total);
    expect(amounts(parts)).toEqual([76.4, 42.9, 10]);
    expect(sumOfParts(parts)).toBe(129.3);
    expect(overTotal(parts, total)).toBe(0);
  });

  it("says when the others are more than the total, and never goes below zero", () => {
    const [a, b] = [part("Groceries", 50), part("Home", 60.5)];
    const total = { key: a.key, text: "50" };
    expect(amounts(withRest([a, b], total))).toEqual([0, 60.5]);
    expect(overTotal([a, b], total)).toBe(10.5);
  });

  it("is just their sum while there's no total to keep to", () => {
    const parts = [part("Groceries", 20, 5.5), part("Home", 10)];
    expect(withRest(parts, null)).toBe(parts);
    expect(sumOfParts(parts)).toBe(35.5);
    expect(overTotal(parts, null)).toBe(0);
  });

  it("keeps the total when a part goes", () => {
    const [a, b, c] = [part("Groceries", 70), part("Home", 20), part("Other", 10)];
    const total = { key: a.key, text: "100" };
    expect(amounts(withoutPart([a, b, c], total, b.key).parts)).toEqual([90, 10]);
    // the one that took the rest: another takes it
    const gone = withoutPart([a, b, c], total, a.key);
    expect(gone.total?.key).toBe(b.key);
    expect(amounts(gone.parts)).toEqual([90, 10]);
    // nobody left who can: the sum of what's there
    expect(withoutPart([a, part("Home", 5, 6)], total, a.key)).toMatchObject({ total: null });
  });
});

describe("adding up a category", () => {
  it("adds prices without the crumbs of decimal sums, discounts included", () => {
    expect(partTotal(part("Groceries", 0.1, 0.2))).toBe(0.3);
    expect(partTotal(part("Home", 18.99, -4, 22.99, 3.24))).toBe(41.22);
  });

  it("puts a price in its place, and nothing where nothing was typed", () => {
    expect(putPrices([1, 3], 1, [2])).toEqual([1, 2, 3]);
    expect(putPrices([1, 3], 2, [])).toEqual([1, 3]);
  });

  it("goes down a receipt, each price to its category", () => {
    const [a, b] = [part("Groceries"), part("Home")];
    let split = { parts: [a, b], total: null } as Parameters<typeof placePrices>[0];
    split = placePrices(split, a.key, [5.89], null);
    split = placePrices(split, b.key, [18.99], null);
    split = placePrices(split, b.key, [-4], null);
    split = placePrices(split, a.key, [9.49], null);
    expect(split.parts.map((p) => p.prices)).toEqual([[5.89, 9.49], [18.99, -4]]);
    expect(placePrices(split, a.key, [], null)).toBe(split);
  });

  it("changes a price where it is, moves it to another category, or takes it off", () => {
    const [a, b] = [part("Groceries", 5.89, 9.49, 2.29), part("Home", 18.99)];
    const split = { parts: [a, b], total: null };
    const prices = (to: string, ...typed: number[]) => placePrices(split, to, typed, { part: a.key, at: 1, times: 1 }).parts.map((p) => p.prices);
    expect(prices(a.key, 9.94)).toEqual([[5.89, 9.94, 2.29], [18.99]]);
    expect(prices(b.key, 9.49)).toEqual([[5.89, 2.29], [18.99, 9.49]]);
    expect(prices(a.key)).toEqual([[5.89, 2.29], [18.99]]);
    // emptied, then another category tapped: that's not taking it off
    expect(prices(b.key)).toEqual([[5.89, 9.49, 2.29], [18.99]]);
  });

  it("keeps to a total typed first, until the part that takes the rest gets a price of its own", () => {
    const [a, b] = [part("Groceries", 100), part("Home")];
    const start = { parts: [a, b], total: { key: a.key, text: "100" } };
    const home = placePrices(start, b.key, [30], null);
    expect(amounts(home.parts)).toEqual([70, 30]);
    // the 70 was worked out, not typed: the first price takes its place
    const own = placePrices(home, a.key, [12], null);
    expect(own).toMatchObject({ total: null });
    expect(own.parts.map((p) => p.prices)).toEqual([[12], [30]]);
    expect(withPrices(home, b.key, [30, 5]).parts.map((p) => p.prices)).toEqual([[65], [30, 5]]);
  });

  it("brings back what a saved expense was added up from, unless its amount changed since", () => {
    expect(pricesOf({ amount: 11.38, prices: [5.89, 9.49, -4] })).toEqual([5.89, 9.49, -4]);
    // a refund's prices are saved as typed
    expect(pricesOf({ amount: -15.38, prices: [5.89, 9.49] })).toEqual([5.89, 9.49]);
    expect(pricesOf({ amount: 20, prices: [5.89, 9.49] })).toEqual([20]);
    expect(pricesOf({ amount: 20, prices: [] })).toEqual([20]);
    expect(pricesOf({ amount: 0, prices: [] })).toEqual([]);
    expect(keptPrices([20])).toEqual([]);
    expect(keptPrices([5.89, 9.49])).toEqual([5.89, 9.49]);
  });
});

describe("several of the same price", () => {
  it("are said once, with how many there are", () => {
    expect(runsOf([10, 10, 4.5, 10])).toEqual([
      { price: 10, at: 0, times: 2 },
      { price: 4.5, at: 2, times: 1 },
      { price: 10, at: 3, times: 1 },
    ]);
    expect(runAt([10, 10, 4.5], 1)).toEqual({ price: 10, at: 0, times: 2 });
    expect(runAt([10], 1)).toBeUndefined();
  });

  it("go in, change and move together", () => {
    const [a, b] = [part("Groceries", 3), part("Home", 18.99)];
    const split = placePrices({ parts: [a, b], total: null }, a.key, typedPrices("10.00×2"), null);
    expect(split.parts[0].prices).toEqual([3, 10, 10]);
    expect(amounts(split.parts)).toEqual([23, 18.99]);
    const changed = (to: string, text: string) => placePrices(split, to, typedPrices(text), { part: a.key, at: 1, times: 2 }).parts.map((p) => p.prices);
    expect(changed(a.key, "10.00×3")).toEqual([[3, 10, 10, 10], [18.99]]);
    expect(changed(a.key, "10.00")).toEqual([[3, 10], [18.99]]);
    expect(changed(a.key, "")).toEqual([[3], [18.99]]);
    expect(changed(b.key, "10.00×2")).toEqual([[3], [18.99, 10, 10]]);
  });

  it("move the ones after them", () => {
    // 10 × 2 became 10 × 3: what was fourth is fifth
    expect(movedTo(3, [10, 10, 10], { at: 0, times: 2 })).toBe(4);
    expect(movedTo(3, [], { at: 0, times: 2 })).toBe(1);
    expect(movedTo(0, [5], { at: 2, times: 1 })).toBe(0);
    expect(movedTo(1, [5], null)).toBe(1);
  });

  it("come out of what was typed, the price first or how many", () => {
    expect(typedPrices("10.00×2")).toEqual([10, 10]);
    expect(typedPrices("10,50×2")).toEqual([10.5, 10.5]);
    expect(typedPrices("2×3.50")).toEqual([3.5, 3.5]);
    expect(typedPrices("-1.25×3")).toEqual([-1.25, -1.25, -1.25]);
    expect(typedPrices("2×150")).toEqual([150, 150]);
    // still being typed
    expect(typedPrices("10.00×")).toEqual([10]);
    expect(typedPrices("4.99")).toEqual([4.99]);
    expect(typedPrices("")).toEqual([]);
    expect(typedPrices("0")).toEqual([]);
  });
});

describe("typing a price", () => {
  const type = (keys: string, sep?: string) => [...keys].reduce((text, k) => typeKey(text, k, sep), "");

  it("takes two decimals, one decimal sign and no leading zeros", () => {
    expect(type("5.899")).toBe("5.89");
    expect(type("5..8")).toBe("5.8");
    expect(type(".5")).toBe("0.5");
    expect(type("007")).toBe("7");
    expect(type("12345678")).toBe("123456");
    expect(type("5,89", ",")).toBe("5,89");
  });

  it("makes it a discount and back, and deletes to nothing", () => {
    expect(type("4-")).toBe("-4");
    expect(type("4--")).toBe("4");
    expect(type("-.5")).toBe("-0.5");
    expect(type("-4<")).toBe("");
    expect(type("<")).toBe("");
  });

  it("takes how many after ×, or a price after how many", () => {
    expect(type("10.00×2")).toBe("10.00×2");
    expect(type("10.×2")).toBe("10×2");
    expect(type("10.50×125")).toBe("10.50×12");
    expect(type("10.50×0")).toBe("10.50×");
    expect(type("10.50×2.")).toBe("10.50×2");
    expect(type("2×3.505")).toBe("2×3.50");
    expect(type("2×0.5")).toBe("2×0.5");
    expect(type("4×3×2")).toBe("4×32");
    expect(type("×")).toBe("");
    expect(type("10×2<<")).toBe("10");
    expect(type("3×2-")).toBe("-3×2");
  });

  it("cuts a sum typed on a keyboard into its prices", () => {
    expect(cutPrices("10*2+4.5 x 3+")).toEqual(["10×2", "4.5×3", ""]);
    expect(cutPrices("18.99 - 4")).toEqual(["18.99", "-4"]);
    expect(cutPrices("5.89+9.49+")).toEqual(["5.89", "9.49", ""]);
    expect(cutPrices("18.99-4")).toEqual(["18.99", "-4"]);
    expect(cutPrices("18.99+-4")).toEqual(["18.99", "-4"]);
    expect(cutPrices("-4")).toEqual(["-4"]);
  });
});
