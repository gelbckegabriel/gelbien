import { describe, expect, it } from "vitest";
import { coursePoints, dayTicks, monthTicks, namesBeside, nameSpot, niceStep, niceTicks, stepsDown, thin, ticksBetween, withCrossings } from "./plot";

describe("niceStep", () => {
  it("is round and leaves at most that many parts", () => {
    expect(niceStep(384000, 4)).toBe(100000);
    expect(niceStep(25000, 4)).toBe(10000);
    expect(niceStep(3500, 4)).toBe(1000);
    expect(niceStep(40, 4)).toBe(10);
    expect(niceStep(0, 4)).toBe(1);
  });
  it("covers the highest value", () => {
    expect(niceTicks(384000, 4)).toEqual([0, 100000, 200000, 300000, 400000]);
    expect(niceTicks(400000, 4).at(-1)).toBe(400000);
  });
  it("is round between two values too, under zero or not", () => {
    expect(ticksBetween(20800, 30400, 3)).toEqual([25000, 30000]);
    expect(ticksBetween(-1200, 900, 3)).toEqual([-1000, 0]);
  });
});

describe("namesBeside", () => {
  it("writes a name before its mark, or after it when there's no room", () => {
    expect(namesBeside([{ x: 300, width: 90 }], 8, 400)).toEqual(["before"]);
    expect(namesBeside([{ x: 300, width: 90 }, { x: 340, width: 50 }], 8, 400)).toEqual(["before", "after"]);
    expect(namesBeside([{ x: 20, width: 90 }], 8, 400)).toEqual(["after"]);
  });
  it("leaves one out rather than over another, or outside", () => {
    expect(namesBeside([{ x: 20, width: 90 }, { x: 60, width: 90 }, { x: 380, width: 90 }], 8, 400)).toEqual([null, "after", "before"]);
    expect(namesBeside([{ x: 200, width: 60 }, { x: 200, width: 60 }], 8, 230)).toEqual(["before", null]);
    expect(namesBeside([], 8, 400)).toEqual([]);
  });
});

describe("monthTicks", () => {
  it("writes months on a short span", () => {
    const ticks = monthTicks("2026-12", 12, 7);
    expect(ticks[0]).toEqual({ at: 0, month: "2026-12", as: "month" });
    expect(ticks.length).toBeLessThanOrEqual(7);
  });
  it("writes half years, with the year, over a few years", () => {
    expect(monthTicks("2026-12", 28, 7).map((t) => t.month)).toEqual(["2027-01", "2027-07", "2028-01", "2028-07", "2029-01"]);
  });
  it("writes round years on a long one", () => {
    expect(monthTicks("2026-12", 301, 6).map((t) => t.month)).toEqual(["2030-01", "2035-01", "2040-01", "2045-01", "2050-01"]);
  });
  it("falls back to years when there's no room for half years", () => {
    expect(monthTicks("2026-12", 28, 4).every((t) => t.as === "year")).toBe(true);
  });
});

describe("coursePoints", () => {
  it("stops where the line crosses its goal, part of the way through the month", () => {
    const p = coursePoints({ values: [0, 100, 200, 300], done: 3 }, 250, 12);
    expect(p.at(-1)).toEqual({ x: 2.5, y: 250 });
  });
  it("ends on zero when what's owed is paid off", () => {
    expect(coursePoints({ values: [200, 100, 0], done: 2 }, 0, 12).at(-1)).toEqual({ x: 2, y: 0 });
  });
  it("runs on when it never gets there", () => {
    expect(coursePoints({ values: [1, 2, 3, 4], done: null }, 100, 2)).toHaveLength(3);
  });
  it("is one point when it's done from the start", () => {
    expect(coursePoints({ values: [500], done: 0 }, 400, 12)).toEqual([{ x: 0, y: 500 }]);
  });
});

describe("thin", () => {
  it("keeps both ends", () => {
    const xs = Array.from({ length: 600 }, (_, i) => i);
    const t = thin(xs, 100);
    expect(t).toHaveLength(100);
    expect([t[0], t.at(-1)]).toEqual([0, 599]);
    expect(thin([1, 2], 100)).toEqual([1, 2]);
  });
});

describe("stepsDown", () => {
  it("goes from the total to nothing, to the cent", () => {
    expect(stepsDown([99.92, 99.92, 99.88])).toEqual([299.72, 199.8, 99.88, 0]);
    // cents that don't add up in floating point
    expect(stepsDown(Array(12).fill(0.1)).at(-1)).toBe(0);
    expect(stepsDown([])).toEqual([0]);
  });
});

describe("two lines and what's between them", () => {
  it("has a point where they cross", () => {
    const out = withCrossings([
      { x: 0, a: 0, b: 10 },
      { x: 1, a: 20, b: 10 },
      { x: 2, a: 30, b: 10 },
    ]);
    expect(out).toEqual([
      { x: 0, a: 0, b: 10 },
      { x: 0.5, a: 10, b: 10 },
      { x: 1, a: 20, b: 10 },
      { x: 2, a: 30, b: 10 },
    ]);
  });
  it("adds none where they only touch", () => {
    const touching = [
      { x: 0, a: 0, b: 10 },
      { x: 1, a: 10, b: 10 },
      { x: 2, a: 5, b: 10 },
    ];
    expect(withCrossings(touching)).toEqual(touching);
  });
});

describe("where a line's name goes", () => {
  const box = { left: 0, right: 200, top: 0, bottom: 100 };
  const flat = (y: number) => [
    { x: 0, y },
    { x: 200, y },
  ];
  it("keeps away from the other lines", () => {
    // one just over it: under, then
    expect(nameSpot(flat(50), [flat(40)], 60, 12, box)!.y).toBeGreaterThan(50);
    expect(nameSpot(flat(50), [flat(60)], 60, 12, box)!.y).toBeLessThan(50);
  });
  it("stays in the box, and gives up without a place", () => {
    expect(nameSpot(flat(95), [], 60, 12, box)!.y).toBeLessThan(95);
    expect(nameSpot(flat(50), [flat(41), flat(59)], 60, 12, box)).toBeNull();
    expect(nameSpot([{ x: 0, y: 50 }, { x: 40, y: 50 }], [], 60, 12, box)).toBeNull();
  });
});

describe("the days written under a chart", () => {
  it("has all of them where they fit, and every other one with a little less room", () => {
    expect(dayTicks(31, 20, 16)).toHaveLength(31);
    expect(dayTicks(31, 11, null)).toEqual([1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31]);
  });
  it("has the first, every fifth and the last on a phone", () => {
    expect(dayTicks(31, 8.4, null)).toEqual([1, 5, 10, 15, 20, 25, 31]);
    expect(dayTicks(30, 8.4, null)).toEqual([1, 5, 10, 15, 20, 25, 30]);
    expect(dayTicks(28, 8.4, null)).toEqual([1, 5, 10, 15, 20, 25, 28]);
  });
  it("always has today, without the ones it would run into", () => {
    expect(dayTicks(31, 8.4, 16)).toEqual([1, 5, 10, 16, 20, 25, 31]);
    expect(dayTicks(31, 8.4, 29)).toEqual([1, 5, 10, 15, 20, 25, 29]);
    expect(dayTicks(31, 8.4, 2)).toEqual([2, 5, 10, 15, 20, 25, 31]);
  });
});
