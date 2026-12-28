import { describe, expect, it } from "vitest";
import { endsOnLess, evened, inAll, monthScale, spread, stepsOf, strandOf } from "./road-steps";

const pay = (from: string, count: number, amount: number) =>
  Array.from({ length: count }, (_, i) => {
    const [y, m] = from.split("-").map(Number);
    const k = m - 1 + i;
    return { date: `${y + Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}-05`, amount };
  });

describe("what each one takes a month", () => {
  it("starts this month, whatever was paid before", () => {
    expect(strandOf(pay("2026-10", 5, 100), "2026-12")).toEqual({ amounts: [100, 100, 100], end: 2 });
    // one that starts later
    expect(strandOf(pay("2027-02", 2, 50), "2026-12")).toEqual({ amounts: [0, 0, 50, 50], end: 3 });
    expect(strandOf(pay("2026-01", 3, 50), "2026-12")).toBeNull();
    expect(strandOf([], "2026-12")).toBeNull();
  });

  it("adds up what falls in the same month", () => {
    expect(strandOf([{ date: "2026-12-01", amount: 10.1 }, { date: "2026-12-31", amount: 20.2 }], "2026-12")).toEqual({ amounts: [30.3], end: 0 });
  });
});

describe("the steps", () => {
  it("go down as each one ends", () => {
    const strands = [strandOf(pay("2026-12", 3, 99.92), "2026-12")!, strandOf(pay("2026-12", 5, 500), "2026-12")!];
    const values = inAll(strands, 6);
    expect(values).toEqual([599.92, 599.92, 599.92, 500, 500, 0]);
    expect(stepsOf(values)).toEqual([
      { from: 0, to: 3, amount: 599.92 },
      { from: 3, to: 5, amount: 500 },
      { from: 5, to: 6, amount: 0 },
    ]);
  });

  it("go straight down at a last payment that's only what was left", () => {
    const loan = { amounts: [547.72, 547.72, 250.91], end: 2, name: "Car loan" };
    expect(endsOnLess(loan)).toBe(true);
    expect(evened(loan)).toEqual({ amounts: [547.72, 547.72, 547.72], end: 2, name: "Car loan" });
    expect(stepsOf(inAll([evened(loan)], 4))).toEqual([
      { from: 0, to: 3, amount: 547.72 },
      { from: 3, to: 4, amount: 0 },
    ]);
    // cents, a bigger one, or the only one: as they are
    for (const amounts of [[99.92, 99.88], [100, 500], [250]]) {
      const s = { amounts, end: amounts.length - 1 };
      expect(endsOnLess(s)).toBe(false);
      expect(evened(s)).toBe(s);
    }
  });

  it("don't count a last installment a few cents off", () => {
    expect(stepsOf([99.92, 99.92, 99.88])).toEqual([{ from: 0, to: 3, amount: 99.92 }]);
  });
});

describe("where the months sit", () => {
  it("gives every month the same room when it can", () => {
    const x = monthScale(7, 43);
    expect(x(0)).toBe(0);
    expect(x(43)).toBe(1);
    expect(x(21.5)).toBeCloseTo(0.5);
  });

  it("gives near months more beside a mortgage, in order", () => {
    const x = monthScale(7, 275);
    expect(x(7)).toBeCloseTo(0.14, 2);
    expect(x(275)).toBe(1);
    const all = Array.from({ length: 276 }, (_, m) => x(m));
    expect(all.every((v, i) => i === 0 || v > all[i - 1])).toBe(true);
  });

  it("holds with a single month", () => {
    expect(monthScale(1, 1)(1)).toBe(1);
    expect(monthScale(0, 0)(0)).toBe(0);
  });
});

describe("keeping the stops apart", () => {
  it("leaves the ones with room where they are", () => {
    expect(spread([10, 100, 300], 40, 0, 400)).toEqual([10, 100, 300]);
  });

  it("moves two that are too close by the same amount", () => {
    expect(spread([100, 110], 40, 0, 400)).toEqual([85, 125]);
  });

  it("stays between the ends, and in order", () => {
    expect(spread([2, 6], 40, 20, 400)).toEqual([20, 60]);
    expect(spread([390, 399], 40, 0, 400)).toEqual([360, 400]);
    const many = spread([5, 5, 5, 390, 390], 40, 0, 400);
    many.forEach((v, i) => i && expect(v - many[i - 1]).toBeGreaterThanOrEqual(39.999));
  });

  it("puts them closer when they don't all fit", () => {
    expect(spread([0, 0, 0, 0, 0], 100, 0, 200)).toEqual([0, 50, 100, 150, 200]);
    expect(spread([50], 100, 0, 200)).toEqual([50]);
    expect(spread([], 100, 0, 200)).toEqual([]);
  });
});
