import { describe, expect, it } from "vitest";
import { newItem, newPart, overTotal, partTotal, sumOfParts, withoutPart, withRest, type SplitPart } from "./split";

const part = (category: string, ...amounts: string[]) => newPart(category, "", amounts.map((a) => newItem(a)));
const amounts = (parts: SplitPart[]) => parts.map(partTotal);

describe("splitting a purchase", () => {
  it("gives one part whatever the others leave of the total", () => {
    const [a, b, c] = [part("Groceries", "129.30"), part("Home", ""), part("Other", "")];
    const total = { key: a.key, text: "129.30" };
    expect(amounts(withRest([a, b, c], total))).toEqual([129.3, 0, 0]);
    b.items[0].amount = "42,90";
    expect(amounts(withRest([a, b, c], total))).toEqual([86.4, 42.9, 0]);
    c.items[0].amount = "10";
    const parts = withRest([a, b, c], total);
    expect(amounts(parts)).toEqual([76.4, 42.9, 10]);
    expect(sumOfParts(parts)).toBe(129.3);
    expect(overTotal(parts, total)).toBe(0);
    // written out in full, with the comma where that's how it's typed
    expect(parts[0].items[0].amount).toBe("76.40");
    const comma = withRest([a, b, c], total, (n) => n.toFixed(2).replace(".", ","));
    expect(comma[0].items[0].amount).toBe("76,40");
    expect(sumOfParts(comma)).toBe(129.3);
  });

  it("says when the others are more than the total, and never goes below zero", () => {
    const [a, b] = [part("Groceries", "50"), part("Home", "60.5")];
    const total = { key: a.key, text: "50" };
    expect(amounts(withRest([a, b], total))).toEqual([0, 60.5]);
    expect(overTotal([a, b], total)).toBe(10.5);
  });

  it("is just their sum while there's no total to keep to", () => {
    const parts = [part("Groceries", "20", "5.5"), part("Home", "10")];
    expect(withRest(parts, null)).toBe(parts);
    expect(sumOfParts(parts)).toBe(35.5);
    expect(overTotal(parts, null)).toBe(0);
  });

  it("keeps the total when a part goes", () => {
    const [a, b, c] = [part("Groceries", "70"), part("Home", "20"), part("Other", "10")];
    const total = { key: a.key, text: "100" };
    expect(amounts(withoutPart([a, b, c], total, b.key).parts)).toEqual([90, 10]);
    // the one that took the rest: another takes it
    const gone = withoutPart([a, b, c], total, a.key);
    expect(gone.total?.key).toBe(b.key);
    expect(amounts(gone.parts)).toEqual([90, 10]);
    // nobody left who can: the sum of what's there
    const listed = part("Home", "5", "6");
    expect(withoutPart([a, listed], total, a.key)).toMatchObject({ total: null });
  });
});
