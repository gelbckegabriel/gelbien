import { describe, expect, it } from "vitest";
import { awayFrom, between, carried, drawingOf, isWords, middleOf, movedBy, seenOf, slopes, travelled, type Drawn, type MonthScene, type SceneMark, type Shape, type Words } from "./month-scene";
import { monthRange } from "./utils";

const AMOUNTS: Record<string, number> = Object.fromEntries(monthRange("2026-12", 18).map((m, i) => [m, 1000 + ((i * 733) % 2100)]));

/** A chart 600 px wide of `count` months up to `end`: a bar and a name for each, and a line through them, `most` at its top */
function chart(end: string, count: number, most = 4000): MonthScene {
  const months = monthRange(end, count);
  const [left, right, top, foot] = [40, 600, 10, 210];
  const step = (right - left) / count;
  const unit = (foot - top) / most;
  const y = (m: string) => foot - AMOUNTS[m] * unit;
  const w = Math.min(30, step * 0.4);
  const marks: SceneMark[] = [0, most / 2, most].flatMap((v): SceneMark[] => [
    { kind: "rule", key: `rule ${v}`, y: foot - v * unit, color: "#333333" },
    { kind: "scale", key: `scale ${v}`, x: left - 8, y: foot - v * unit, text: `$${v}`, color: "#888888" },
  ]);
  for (const month of months) {
    marks.push({ kind: "bar", key: `spent ${month}`, series: "spent", month, dx: -w / 2, w, y: y(month), h: foot - y(month), round: 4, color: "#f2605f" });
    marks.push({ kind: "label", key: `month ${month}`, month, y: foot + 16, text: month, color: "#888888", size: 11 });
  }
  marks.push({ kind: "line", key: "saved", color: "#d9b45f", width: 2, smooth: true, points: months.map((month) => ({ month, y: y(month) })) });
  return { from: months[0], to: end, x: left + step / 2, step, zero: foot, unit, left, right, foot, marks };
}
const shape = (all: Drawn[], key: string) => all.find((d) => d.key === key) as Shape | undefined;
const words = (all: Drawn[], text: string) => all.find((d): d is Words => isWords(d) && d.text === text);
const startOfPath = (d: string) => d.match(/^M(-?[\d.]+) (-?[\d.]+)/)!.slice(1).map(Number);
/** what's seen at the same moment, in an order of its own */
const sorted = (all: Drawn[]) => all.filter((d) => d.alpha !== 0).map((d) => JSON.stringify(isWords(d) ? [d.key, d.text, d.x.toFixed(2), d.y.toFixed(2)] : [d.key, d.d, d.fill, d.stroke])).sort();

describe("between two charts by month", () => {
  const [year, half, before] = [chart("2026-12", 12), chart("2026-12", 6, 3000), chart("2026-11", 12)];

  it("starts as the one it was and ends as the one it is", () => {
    for (const [a, b] of [[year, half], [half, year], [year, before], [before, year]]) {
      const [first, last] = [between(a, b, 0), between(a, b, 1)];
      // (the line is in stretches: what both have, and what only one does)
      const plain = (all: Drawn[]) => sorted(all.filter((d) => d.key !== "saved"));
      expect(plain([...first.both, ...first.gone])).toEqual(plain(drawingOf(a)));
      expect(plain([...last.both, ...last.come])).toEqual(plain(drawingOf(b)));
    }
  });

  it("takes every month to its own place, never across another one", () => {
    for (const [a, b] of [[year, half], [half, year], [year, before]]) {
      for (let e = 0; e <= 1; e += 0.1) {
        const { both, gone, come } = between(a, b, e);
        const at = (some: Drawn[]) => some.filter((d): d is Words => isWords(d) && /^\d/.test(d.text)).map((d) => ({ month: d.text, x: d.x }));
        const all = [...at(both), ...at(gone), ...at(come)].sort((p, q) => p.month.localeCompare(q.month));
        for (let i = 1; i < all.length; i++) expect(all[i].x).toBeGreaterThan(all[i - 1].x + 20);
      }
    }
  });

  it("has only what left among what goes, and only what's new among what comes", () => {
    const { both, gone, come } = between(year, half, 0.5);
    expect(gone.filter(isWords).map((d) => d.text)).toEqual(monthRange("2026-06", 6));
    expect(come).toEqual([]);
    expect(both.filter((d) => isWords(d) && /^\d/.test(d.text))).toHaveLength(6);
    expect(between(year, before, 0.5).gone.filter(isWords).map((d) => d.text)).toEqual(["2026-12"]);
    expect(between(year, before, 0.5).come.filter(isWords).map((d) => d.text)).toEqual(["2025-12"]);
  });

  it("keeps the line in one piece: where what leaves ends, what stays begins", () => {
    for (const e of [0, 0.3, 0.7, 1]) {
      const { both, gone } = between(year, half, e);
      const end = shape(gone, "saved")!.d.match(/(-?[\d.]+) (-?[\d.]+)$/)!.slice(1).map(Number);
      const start = startOfPath(shape(both, "saved")!.d);
      expect(end[0]).toBeCloseTo(start[0], 1);
      expect(end[1]).toBeCloseTo(start[1], 1);
    }
  });

  it("moves the scale's numbers that are on both, and lets the others go before they're out of the chart", () => {
    const [a, b] = [chart("2026-12", 12, 4000), chart("2026-12", 12, 2000)];
    // $2000 is halfway up in one and at the top of the other
    expect(words(between(a, b, 0.5).both, "$2000")!.y).toBeCloseTo(60, 5);
    expect(words(between(a, b, 0.5).both, "$4000")!.alpha).toBe(0.5);
    const tall = { ...chart("2026-12", 12), marks: [{ kind: "scale", key: "scale -1", x: 32, y: 205, text: "-$1", color: "#888888" } as SceneMark] };
    const sinking = { ...chart("2026-12", 12), zero: 260 };
    expect(words(between(tall, sinking, 0.9, 0).both, "-$1")!.alpha).toBeLessThan(0.1);
  });

  it("leaves the names under the months there, whatever the scale does", () => {
    const [a, b] = [chart("2026-12", 12, 4000), chart("2026-12", 6, 1500)];
    for (const d of between(a, b, 0.8).gone.filter(isWords)) expect(d.y).toBeCloseTo(226, 5);
  });

  it("stays nearly where it is when it's about another time altogether", () => {
    const far = chart("2025-12", 6);
    const { gone, come } = between(far, chart("2026-12", 6), 0.5);
    expect(words(gone, "2025-12")!.x).toBeCloseTo(middleOf(far, "2025-12") - 13, 5);
    expect(gone.filter(isWords)).toHaveLength(6);
    expect(come.filter(isWords)).toHaveLength(6);
    // what goes by the same name on both, of other months, doesn't cross the chart to get there
    const today = (s: MonthScene, month: string): MonthScene => ({ ...s, marks: [{ kind: "dot", key: "today", month, y: 100, r: 5, fill: "#f3d894" }] });
    const then = between(today(far, "2025-10"), today(chart("2026-12", 6), "2026-12"), 0.5);
    expect([then.both.length, then.gone.length, then.come.length]).toEqual([0, 1, 1]);
    expect(between(today(far, "2025-10"), today(chart("2026-01", 6), "2025-11"), 0.5).both).toHaveLength(1);
  });

  it("carries the dots of a month with it", () => {
    const own = middleOf(year, "2026-03");
    for (const e of [0, 0.4, 1]) {
      const { sx, tx, sy, ty } = carried(year, half, 0, e);
      const { gone } = between(year, half, e);
      expect(own * sx + tx).toBeCloseTo(words(gone, "2026-03")!.x, 5);
      const top = year.zero - AMOUNTS["2026-03"] * year.unit;
      const bar = startOfPath(shape(gone, "spent 2026-03")!.d);
      expect(bar[1]).toBeCloseTo(210, 1);
      expect(top * sy + ty).toBeCloseTo(210 - AMOUNTS["2026-03"] * (year.unit + (half.unit - year.unit) * e), 5);
    }
  });

  it("is the same one somewhere else", () => {
    const moved = movedBy(year, 15, -40);
    expect(middleOf(moved, "2026-05")).toBe(middleOf(year, "2026-05") + 15);
    expect(words(drawingOf(moved), "$4000")).toMatchObject({ x: 47, y: -30 });
  });
});

describe("when each month goes and comes", () => {
  const [year, half] = [chart("2026-12", 12), chart("2026-12", 6)];

  it("goes first and comes last when it's the furthest from what stays", () => {
    const away = awayFrom(year, half, 0);
    expect(away(middleOf(year, "2026-09"))).toBe(0);
    expect(away(middleOf(year, "2026-01"))).toBeGreaterThan(away(middleOf(year, "2026-06")));
    expect(seenOf(0, 1, 0.25)).toBeLessThan(seenOf(0, 0, 0.25));
    expect(seenOf(1, 1, 0.7)).toBeLessThan(seenOf(1, 0, 0.7));
  });

  it("is all there at the start, and all done at the end", () => {
    for (const away of [0, 0.5, 1]) {
      expect(seenOf(0, away, 0.04)).toBe(1);
      expect(seenOf(0, away, 0.97)).toBe(0);
      expect(seenOf(1, away, 0.04)).toBe(0);
      expect(seenOf(1, away, 0.97)).toBe(1);
    }
    expect(travelled(0.04)).toBe(0);
    expect(travelled(0.97)).toBe(1);
  });
});

describe("slopes", () => {
  it("goes through every point without passing any of them", () => {
    const ys = [10, 40, 40, 5, 90, 60];
    const m = slopes(ys);
    for (let i = 1; i < ys.length; i++)
      for (let t = 0; t <= 1; t += 0.05) {
        const [p0, p1, p2, p3] = [ys[i - 1], ys[i - 1] + m[i - 1] / 3, ys[i] - m[i] / 3, ys[i]];
        const y = (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3;
        expect(y).toBeGreaterThanOrEqual(Math.min(ys[i - 1], ys[i]) - 1e-9);
        expect(y).toBeLessThanOrEqual(Math.max(ys[i - 1], ys[i]) + 1e-9);
      }
  });
  it("is straight between two, and flat for one", () => {
    expect(slopes([3, 9])).toEqual([6, 6]);
    expect(slopes([3])).toEqual([0]);
  });
});
