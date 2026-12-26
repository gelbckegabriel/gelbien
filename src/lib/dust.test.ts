import { describe, expect, it } from "vitest";
import { DUST, grainsBetween, groundAt, placeGrain, wordsAt, type Speck, type Spot } from "./dust";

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

  it("shares the specks of the side with fewer among all the grains", () => {
    const grains = grainsBetween(block(0, 0, 30), block(0, 100, 200), 340);
    expect(grains).toHaveLength(200);
    expect(new Set(grains.map((g) => g.from)).size).toBe(30);
  });

  it("keeps what's in a corner around it", () => {
    const grains = grainsBetween([...block(0, 0, 100), ...block(300, 500, 100)], [...block(310, 480, 100), ...block(10, 20, 100)], 340);
    for (const g of grains) expect(Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y)).toBeLessThan(60);
  });

  it("has none when there's nothing to go from or to", () => {
    expect(grainsBetween([], block(0, 0, 10), 340)).toEqual([]);
    expect(grainsBetween(block(0, 0, 10), [], 340)).toEqual([]);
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

describe("groundAt", () => {
  const moments = Array.from({ length: 101 }, (_, i) => i / 100);
  /** how solid what's in all of these layers is */
  const solid = (...layers: number[]) => 1 - layers.reduce((left, seen) => left * (1 - seen), 1);

  it("goes from one side's to the other's, and never empties the page on the way", () => {
    for (const t of moments) {
      const [words, ground] = [wordsAt(t), groundAt(t)];
      expect(solid(words.leaving, ground.leaving, ground.arriving, words.arriving)).toBeGreaterThan(0.75);
      expect(solid(words.leaving, ground.only, words.arriving)).toBeGreaterThan(0.75);
    }
  });

  it("isn't there twice, where it can be seen through", () => {
    for (const t of moments) expect(wordsAt(t).leaving + groundAt(t).only + wordsAt(t).arriving).toBeLessThan(1.3);
  });

  it("leaves nothing behind", () => {
    expect(groundAt(1)).toEqual({ leaving: 0, arriving: 0, only: 0 });
  });
});
