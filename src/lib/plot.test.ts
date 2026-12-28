import { describe, expect, it } from "vitest";
import { coursePoints, monthTicks, niceStep, niceTicks, stepsDown, thin } from "./plot";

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
