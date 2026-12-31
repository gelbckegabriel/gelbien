import { describe, expect, it } from "vitest";
import { sum } from "./utils";
import { chanceUnder, hillOf, hillView, past, under, waysOf, type Ways } from "./ways";

const average = (w: Ways) => w.share.reduce((n, p, i) => n + p * (w.from + i * w.step), 0);
// most days little, a few a lot
const uneven = [...Array<number>(30).fill(0), ...Array.from({ length: 35 }, (_, i) => 8 + i * 2), ...Array.from({ length: 20 }, (_, i) => 80 + i * 9), 480, 620, 750, 900, 1400, 3400];
const even = Array.from({ length: 90 }, (_, i) => 30 + (i % 10) * 4);
const width = (days: number[], count: number) => {
  const hill = hillOf(waysOf(days, count)[count - 1], days.length)!;
  return hill.at(-1)!.at - hill[0].at;
};

describe("the ways some days could go", () => {
  it("counts all of them", () => {
    // nothing or 100, twice: nothing once in four, 200 once in four
    const [, two] = waysOf([0, 100], 2);
    expect(sum(two.share, (p) => p)).toBeCloseTo(1, 9);
    expect(chanceUnder(two, 50)).toBeCloseTo(0.25, 6);
    expect(chanceUnder(two, 150)).toBeCloseTo(0.75, 6);
    expect(under(two, 0.5)).toBeCloseTo(100, 0);
  });

  it("keeps the average of the days, however many there are", () => {
    const mean = sum(uneven, (d) => d) / uneven.length;
    for (const [i, w] of waysOf(uneven, 20).entries()) expect(average(w) / (mean * (i + 1))).toBeCloseTo(1, 1);
  });

  it("has only one when every day is the same", () => {
    const ways = waysOf([10, 10, 10], 21);
    expect([1 / 6, 0.5, 5 / 6].map((p) => under(ways[20], p))).toEqual([210, 210, 210]);
    expect(hillOf(ways[20], 3)).toBeNull();
    expect(under(waysOf([0, 0], 5)[4], 0.5)).toBe(0);
  });

  it("goes under nothing only with money back", () => {
    expect(under(waysOf(uneven, 5)[4], 0.001)).toBeGreaterThanOrEqual(0);
    expect(under(waysOf([-50, 20, 20], 5)[4], 0.01)).toBeLessThan(0);
  });
});

describe("the hill", () => {
  it("has its top at 1 and nothing under what's spent for sure", () => {
    const ways = past(waysOf(uneven, 2)[1], 4000);
    const hill = hillOf(ways, uneven.length, 4000)!;
    expect(Math.max(...hill.map((p) => p.high))).toBeCloseTo(1, 1);
    expect(hill[0].at).toBeGreaterThanOrEqual(4000);
    // two days with nothing are what comes up most: it starts at its top and only goes down
    expect(hill[0].high).toBeGreaterThan(0.9);
    expect(hill.at(-1)!.high).toBeLessThan(0.1);
  });

  it("leans towards the few big days, and hardly with even ones", () => {
    const lean = (days: number[]) => {
      const w = waysOf(days, 15)[14];
      const [low, mid, high] = [1 / 6, 0.5, 5 / 6].map((p) => under(w, p));
      return (high - mid) / (mid - low);
    };
    expect(lean(uneven)).toBeGreaterThan(1.5);
    expect(lean(even)).toBeGreaterThan(0.85);
    expect(lean(even)).toBeLessThan(1.15);
  });

  it("gets narrower as there are fewer days left, and is narrower for days that are alike", () => {
    const widths = [30, 15, 7, 2].map((n) => width(even, n));
    expect([...widths].sort((a, b) => b - a)).toEqual(widths);
    expect(width(even, 15)).toBeLessThan(width(uneven, 15) / 4);
  });

  it("is smooth: one top, without a tooth for each day it's made of", () => {
    for (const days of [even, uneven])
      for (const n of [1, 2, 7, 15, 30]) {
        const hill = hillOf(waysOf(days, n)[n - 1], days.length)!;
        const turns = hill.filter((p, i) => i > 0 && i < hill.length - 1 && p.high > hill[i - 1].high + 0.01 && p.high > hill[i + 1].high + 0.01);
        expect(turns.length).toBeLessThanOrEqual(2);
      }
  });
});

describe("where the hill goes", () => {
  const hill = (from: number, wide: number) => [0, 0.5, 1].map((p) => ({ at: from + wide * p, high: p === 0.5 ? 1 : 0 }));
  const part = (h: ReturnType<typeof hill>, whole: ReturnType<typeof hill> | null, plan: number | null) => {
    const v = hillView(h, whole, plan);
    return (h[2].at - h[0].at) / (v.to - v.from);
  };
  it("gets narrower as the month goes, but can always be read", () => {
    const whole = hill(0, 1000);
    const parts = [1000, 700, 250, 30].map((wide) => part(hill(4000, wide), whole, null));
    expect([...parts].sort((a, b) => b - a)).toEqual(parts);
    expect(parts[0]).toBeGreaterThan(0.9);
    expect(parts[3]).toBeGreaterThan(0.4);
  });
  it("has the plan in view, unless it's too far for the hill to be seen", () => {
    expect(hillView(hill(4000, 300), hill(0, 1000), 4700)).toMatchObject({ to: 4700, away: null });
    expect(hillView(hill(4000, 300), hill(0, 1000), 6000).away).toBe("over");
    expect(hillView(hill(4000, 300), hill(0, 1000), 2000).away).toBe("under");
    expect(part(hill(4000, 300), hill(0, 1000), 6000)).toBeGreaterThan(0.4);
  });
});
