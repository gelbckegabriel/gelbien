import { describe, expect, it } from "vitest";
import { behindAt, DUST, grainsBetween, placeGrain, wordsAt, type Speck, type Spot } from "./dust";

const speck = (x: number, y: number): Speck => ({ x, y, r: 255, g: 255, b: 255, a: 1 });
const block = (left: number, top: number, n: number) => Array.from({ length: n }, (_, i) => speck(left + (i % 20), top + Math.floor(i / 20)));
const spot: Spot = { x: 0, y: 0, way: 0, seen: 0 };

describe("grainsBetween", () => {
  it("takes every speck of one side to one of the other", () => {
    const [from, to] = [block(0, 0, 200), block(100, 300, 200)];
    const grains = grainsBetween(from, to, 340);
    expect(new Set(grains.map((g) => g.from))).toEqual(new Set(from));
    expect(new Set(grains.map((g) => g.to))).toEqual(new Set(to));
  });

  it("shares the specks of the side with fewer, two grains each at most", () => {
    const grains = grainsBetween(block(0, 0, 120), block(0, 100, 200), 340);
    expect(grains).toHaveLength(200);
    expect(new Set(grains.map((g) => g.from)).size).toBe(120);
    expect(grains.some((g) => g.loose)).toBe(false);
  });

  it("doesn't pull a whole page into its only row: what's far from it dissolves where it is", () => {
    const [page, row] = [Array.from({ length: 10 }, (_, i) => block(0, i * 60, 100)).flat(), block(0, 0, 50)];
    const grains = grainsBetween(page, row, 340);
    const [flying, loose] = [grains.filter((g) => !g.loose), grains.filter((g) => g.loose === "leaving")];
    expect([flying.length, loose.length]).toEqual([100, 900]);
    for (const g of flying) expect(g.from.y).toBeLessThan(60);
    for (const g of loose) expect(Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y)).toBeLessThan(40);
  });

  it("brings a page back the same way", () => {
    const grains = grainsBetween(block(0, 0, 50), Array.from({ length: 10 }, (_, i) => block(0, i * 60, 100)).flat(), 340);
    expect(grains.filter((g) => g.loose === "landing")).toHaveLength(900);
  });

  it("keeps what's in a corner around it", () => {
    const grains = grainsBetween([...block(0, 0, 100), ...block(300, 500, 100)], [...block(310, 480, 100), ...block(10, 20, 100)], 340);
    for (const g of grains) expect(Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y)).toBeLessThan(60);
  });

  it("lets it all dissolve, or show, when there's nothing on the other side", () => {
    expect(grainsBetween([], block(0, 0, 10), 340).map((g) => g.loose)).toEqual(Array(10).fill("landing"));
    expect(grainsBetween(block(0, 0, 10), [], 340).map((g) => g.loose)).toEqual(Array(10).fill("leaving"));
  });
});

describe("placeGrain", () => {
  it("starts and lands exactly on the words, unseen", () => {
    for (const g of grainsBetween(block(0, 0, 60), block(200, 90, 60), 340)) {
      placeGrain(g, 0, spot);
      expect([spot.x, spot.y, spot.seen]).toEqual([g.from.x, g.from.y, 0]);
      placeGrain(g, 1, spot);
      expect(spot.x).toBeCloseTo(g.to.x);
      expect(spot.y).toBeCloseTo(g.to.y);
      expect(spot.seen).toBe(0);
    }
  });

  it("starts and ends unseen when it's loose too, and never jumps", () => {
    for (const g of [...grainsBetween(block(0, 0, 40), [], 340), ...grainsBetween([], block(0, 0, 40), 340)]) {
      let last: Spot | null = null;
      for (let t = 0; t <= 1.0001; t += 0.02) {
        placeGrain(g, Math.min(t, 1), spot);
        if (!last || t > 0.99) expect(spot.seen).toBeCloseTo(0);
        if (last) expect(Math.hypot(spot.x - last.x, spot.y - last.y)).toBeLessThan(6);
        last = { ...spot };
      }
    }
  });

  it("has landed before the new words are all there", () => {
    const at = DUST.back + DUST.over;
    for (const g of grainsBetween(block(0, 0, 60), block(200, 90, 60), 340)) {
      placeGrain(g, at, spot);
      expect(spot.way).toBe(1);
    }
    expect(wordsAt(at).leaving).toBe(0);
    expect(wordsAt(at).arriving).toBeCloseTo(1);
  });
});

describe("behindAt", () => {
  it("comes to one with the words' own layers, all along", () => {
    for (let t = 0; t <= 1; t += 0.01) {
      const [{ leaving, arriving }, { seen }] = [wordsAt(t), behindAt(t)];
      expect(leaving + seen + arriving).toBeCloseTo(1);
      expect(seen).toBeGreaterThanOrEqual(0);
    }
  });

  it("has turned the old cards into the new ones before the new words come", () => {
    expect(behindAt(DUST.gone).turned).toBeLessThan(0.2);
    expect(behindAt(DUST.back)).toEqual({ seen: 1, turned: 1 });
  });
});
