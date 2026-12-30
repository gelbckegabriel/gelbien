import { describe, expect, it } from "vitest";
import type { Speck } from "./dust";
import { edgesAt, placeSand, POUR, reachedAt, sandBetween, sandOfPairs, seenAcross, SOFT, type SandSpot, type Seen } from "./pour";

const speck = (x: number, y: number, a = 1): Speck => ({ x, y, r: 200, g: 180, b: 90, a });
/** a bar of a chart: `wide` dots from `left`, from `top` down to 100 */
const bar = (left: number, wide: number, top: number) => Array.from({ length: wide * (100 - top) }, (_, i) => speck(left + (i % wide), top + Math.floor(i / wide)));
/** always the same "random" numbers */
const seeded = () => {
  let n = 7;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
};
const spot: SandSpot = { x: 0, y: 0, way: 0, seen: 0 };
const width = 200;

describe("edgesAt", () => {
  it("starts with all of the old chart there and none of the new one, and ends the other way round", () => {
    expect(edgesAt(0).old + SOFT.old).toBeLessThanOrEqual(0);
    expect(edgesAt(0).now + SOFT.now).toBeLessThanOrEqual(0);
    expect(edgesAt(1).old).toBeGreaterThanOrEqual(1);
    expect(edgesAt(1).now).toBeGreaterThanOrEqual(1);
  });

  it("never shows both in the same column, and always leaves most of the chart to be read", () => {
    for (let t = 0; t <= 1; t += 0.02) {
      const { old, now } = edgesAt(t);
      expect(now + SOFT.now).toBeLessThanOrEqual(old + 1e-9);
      const read = Math.max(0, Math.min(1, now)) + Math.max(0, 1 - Math.max(0, old + SOFT.old));
      expect(read).toBeGreaterThan(0.35);
    }
  });
});

describe("sandBetween", () => {
  it("takes each column of a chart to around the same place in the other, what's higher to what's higher", () => {
    const grains = sandBetween(bar(0, width, 20), bar(0, width, 70), { width, count: 1000, random: seeded() });
    expect(grains).toHaveLength(1000);
    for (const g of grains) expect(Math.abs(g.from.x - g.to.x)).toBeLessThan(12);
    const top = grains.filter((g) => g.from.y < 30);
    expect(top.reduce((n, g) => n + g.to.y, 0) / top.length).toBeLessThan(82);
  });

  it("gives a low bar as many grains as a high one", () => {
    const grains = sandBetween([...bar(0, 50, 10), ...bar(150, 50, 90)], bar(0, width, 50), { width, count: 1000, random: seeded() });
    expect(grains.filter((g) => g.from.x < 100)).toHaveLength(500);
  });

  it("goes across from the side it's told to", () => {
    const start = (way: 1 | -1, left: boolean) => {
      const some = sandBetween(bar(0, width, 20), bar(0, width, 70), { width, count: 600, way, random: seeded() }).filter((g) => (left ? g.from.x < 20 : g.from.x > 180));
      return some.reduce((n, g) => n + g.start, 0) / some.length;
    };
    expect(start(1, true)).toBeLessThan(start(1, false) - 0.4);
    expect(start(-1, true)).toBeGreaterThan(start(-1, false) + 0.4);
  });

  it("is off in time to be there as the other shows, when that's somewhere else", () => {
    // a small one on the right, a wide one that shows from the left
    const [small, wide] = [bar(150, 40, 80), bar(0, width, 20)];
    const late = (apart: boolean) => {
      const some = sandBetween(small, wide, { width, count: 600, apart, random: seeded() }).filter((g) => g.to.x < 40);
      return some.reduce((n, g) => n + g.end, 0) / some.length;
    };
    expect(late(true)).toBeLessThan(late(false) - 0.3);
    for (const g of sandBetween(small, wide, { width, count: 600, apart: true, random: seeded() })) expect(g.end - g.start).toBeGreaterThan(0.2);
  });

  it("blows a chart away when its numbers take its place, and back in", () => {
    const [away, back] = [sandBetween(bar(0, width, 20), [], { width, count: 100 }), sandBetween([], bar(0, width, 20), { width, count: 100 })];
    expect(new Set(away.map((g) => g.loose))).toEqual(new Set(["leaving"]));
    expect(new Set(back.map((g) => g.loose))).toEqual(new Set(["landing"]));
    expect(sandBetween([], [], { width, count: 100 })).toEqual([]);
  });
});

describe("placeSand", () => {
  it("is only seen on its way, and all of it is down by the end", () => {
    const grains = sandBetween(bar(0, width, 20), bar(0, width, 70), { width, count: 400, random: seeded() });
    for (const g of grains) {
      expect(g.end).toBeLessThanOrEqual(1);
      placeSand(g, g.start, spot);
      expect(spot.seen).toBe(0);
      placeSand(g, (g.start + g.end) / 2, spot);
      expect(spot.seen).toBeGreaterThan(0.8);
      placeSand(g, g.end, spot);
      expect(spot.x).toBeCloseTo(g.to.x);
      expect(spot.y).toBeCloseTo(g.to.y);
    }
  });

  it("begins as faint as what it's from: an area under a line isn't lit up", () => {
    const [grain] = sandBetween([speck(100, 50, 0.1)], [speck(100, 80, 1)], { width, count: 1 });
    placeSand(grain, grain.start + (1 - POUR.across) * 0.1, spot);
    expect(spot.seen).toBeLessThan(0.2);
  });
});

describe("seenAcross", () => {
  /** how much of one is seen at `x` (in widths from the side it starts at), once it has got to `reached` */
  const seen = (which: Seen, both: boolean, x: number, reached: number) => {
    const stops = seenAcross(which, both).map(([at, much]) => [at + reached, much]);
    if (x <= stops[0][0]) return stops[0][1] * (which === "new" ? 1 : 0);
    if (x >= stops.at(-1)![0]) return stops.at(-1)![1] * (which === "old" ? 1 : 0);
    const i = stops.findIndex(([at]) => at > x);
    const [[a, p], [b, q]] = [stops[i - 1], stops[i]];
    return p + ((q - p) * (x - a)) / (b - a);
  };

  it("comes to one everywhere and always, so what's the same on both doesn't change", () => {
    for (const both of [true, false]) {
      const all: Seen[] = both ? ["old", "behind-old", "behind-new", "new"] : ["old", "behind-new", "new"];
      for (let t = 0; t <= 1; t += 0.05) for (let x = 0; x <= 1; x += 0.05) expect(all.reduce((n, which) => n + seen(which, both, x, reachedAt(t)), 0)).toBeCloseTo(1);
    }
  });

  it("starts with the old one alone and ends with the new one alone", () => {
    for (let x = 0; x <= 1; x += 0.1) {
      expect(seen("old", true, x, reachedAt(0))).toBe(1);
      expect(seen("new", true, x, reachedAt(1))).toBe(1);
    }
  });
});

describe("sandOfPairs", () => {
  it("has what comes from further back there in time, wherever the change is by then", () => {
    // the change goes from the left; what's formed on the left comes from the right
    const [sand] = sandOfPairs([{ from: speck(180, 10), to: speck(20, 10) }], { width, apart: true, random: seeded() });
    const [near] = sandOfPairs([{ from: speck(20, 10), to: speck(20, 10) }], { width, random: seeded() });
    expect(sand.start).toBeCloseTo(near.start, 1);
    expect(sand.end).toBeLessThan(0.6);
  });

  it("lifts each word off as the change gets to it, and has it down by the end", () => {
    const at = (x: number) => sandOfPairs([{ from: speck(x, 10), to: speck(x, 40) }], { width, random: seeded() })[0];
    expect(at(10).start).toBeLessThan(at(190).start);
    expect(at(190).end).toBeLessThanOrEqual(1);
    expect(sandOfPairs([{ from: speck(10, 10), to: speck(10, 40) }], { width, way: -1, random: seeded() })[0].start).toBeGreaterThan(at(10).start);
  });
});
