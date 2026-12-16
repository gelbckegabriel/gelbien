import { describe, expect, it } from "vitest";
import { fitInLines, inkOn, linesFor, rankSubcategories, withPicked } from "./entry";
import type { Transaction } from "./types";

const tx = (category: string, subcategory: string) => ({ category, subcategory }) as Transaction;
const eating = { name: "Eating out", subcategories: ["Restaurant", "Fast food", "Coffee", "Bar", "Lunch", "Tips"] };

describe("inkOn", () => {
  it("writes in black on light colours and white on the rest", () => {
    expect([inkOn("#d9b45f"), inkOn("#36c47c"), inkOn("#7ff5e0")]).toEqual(["#131316", "#131316", "#131316"]);
    expect([inkOn("#d95926"), inkOn("#3987e5"), inkOn("#57544e")]).toEqual(["#ffffff", "#ffffff", "#ffffff"]);
  });
});

describe("rankSubcategories", () => {
  it("puts the ones used most first and keeps the rest in their order", () => {
    const txs = [tx("Eating out", "Bar"), tx("Eating out", "Coffee"), tx("Eating out", "Bar"), tx("Groceries", "Tips"), tx("Eating out", "")];
    expect(rankSubcategories(txs, eating)).toEqual(["Bar", "Coffee", "Restaurant", "Fast food", "Lunch", "Tips"]);
    expect(rankSubcategories([], eating)).toEqual(eating.subcategories);
  });
});

describe("withPicked", () => {
  it("keeps the picked one in view without showing more of them", () => {
    expect(withPicked(["a", "b", "c", "d"], 2, undefined)).toEqual(["a", "b"]);
    expect(withPicked(["a", "b", "c", "d"], 2, "a")).toEqual(["a", "b"]);
    expect(withPicked(["a", "b", "c", "d"], 2, "d")).toEqual(["a", "d"]);
    expect(withPicked(["a", "b"], 5, "b")).toEqual(["a", "b"]);
    // renamed since: not offered again
    expect(withPicked(["a", "b", "c"], 2, "gone")).toEqual(["a", "b"]);
  });
});

describe("fitInLines", () => {
  // 10 wide per letter, a 30 wide "+5", in a box of 100 with gaps of 10
  const fit = (names: string[], picked = "") => fitInLines(names, picked, (s) => s.length * 10, 30, 100, 10, 2);
  it("shows all of them when they fit in the lines there are", () => {
    expect(linesFor([40, 40, 40], 100, 10)).toBe(2);
    expect(fit(["aaaa", "bbbb", "cccc", "dddd"])).toEqual(["aaaa", "bbbb", "cccc", "dddd"]);
    expect(fit([])).toEqual([]);
  });
  it("leaves room for the button that shows the rest", () => {
    // a third line for e: so four, and the button doesn't fit beside d either
    expect(fit(["aaaa", "bbbb", "cccc", "dddd", "eeee"])).toEqual(["aaaa", "bbbb", "cccc"]);
  });
  it("never leaves the picked one out, however long", () => {
    expect(fit(["aaaa", "bbbb", "cccc", "dddd", "eeee"], "eeee")).toEqual(["aaaa", "bbbb", "eeee"]);
    expect(fit(["aaaa", "bbbb", "x".repeat(40)], "x".repeat(40))).toContain("x".repeat(40));
  });
});
