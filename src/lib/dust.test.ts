import { describe, expect, it } from "vitest";
import { eachInto, inPlaceOf, wordInto, type Place, type Speck } from "./dust";

const speck = (x: number, y: number): Speck => ({ x, y, r: 255, g: 255, b: 255, a: 1 });
const block = (left: number, top: number, n: number) => Array.from({ length: n }, (_, i) => speck(left + (i % 20), top + Math.floor(i / 20)));
const place = (left: number, top: number, wide: number, tall: number): Place => ({ left, top, right: left + wide, bottom: top + tall });
const far = ({ from, to }: { from: Speck; to: Speck }) => Math.hypot(to.x - from.x, to.y - from.y);

describe("inPlaceOf", () => {
  it("turns an amount into the amount and a name into the name, wherever they moved to", () => {
    // name, chips, amount, field — and on the other side name, amount, field
    const was = [place(120, 20, 80, 18), place(90, 60, 70, 16), place(100, 100, 120, 52), place(20, 190, 60, 16)];
    const now = [place(135, 20, 40, 18), place(105, 45, 110, 52), place(20, 170, 60, 16)];
    expect(inPlaceOf(was, now)).toEqual([[0, 0], [1, undefined], [2, 1], [3, 2]]);
  });

  it("doesn't send a word across the page, nor small ones as far as a tall one goes", () => {
    expect(inPlaceOf([place(0, 0, 40, 16)], [place(0, 400, 40, 16)])).toEqual([[0, undefined], [undefined, 0]]);
    expect(inPlaceOf([place(0, 0, 40, 16)], [place(0, 65, 40, 16)])).toEqual([[0, undefined], [undefined, 0]]);
    expect(inPlaceOf([place(0, 0, 120, 52)], [place(0, 65, 120, 52)])).toEqual([[0, 0]]);
  });

  it("gives each word one other at most", () => {
    const row = [place(0, 0, 40, 16), place(0, 20, 40, 16), place(0, 40, 40, 16)];
    const pairs = inPlaceOf(row, [place(0, 18, 40, 16)]);
    expect(pairs.filter(([, j]) => j === 0)).toEqual([[1, 0]]);
    expect(pairs).toHaveLength(3);
  });

  it("has nothing to do with nothing there", () => {
    expect(inPlaceOf([], [])).toEqual([]);
  });
});

describe("wordInto", () => {
  it("takes every speck of both, as many grains as the larger is made of", () => {
    const [from, to] = [block(0, 0, 200), block(30, 40, 120)];
    const pairs = wordInto(from, to);
    expect(pairs).toHaveLength(200);
    expect(new Set(pairs.map((g) => g.from))).toEqual(new Set(from));
    expect(new Set(pairs.map((g) => g.to))).toEqual(new Set(to));
    expect(pairs.some((g) => g.loose)).toBe(false);
  });

  it("keeps the word's shape on its way: its left to the left, its top to the top", () => {
    const pairs = wordInto(block(0, 0, 400), block(100, 50, 400));
    for (const { from, to } of pairs) {
      expect(Math.abs(to.x - 100 - from.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(to.y - 50 - from.y)).toBeLessThanOrEqual(1);
    }
  });

  it("is blown away from where it is, or in, with nothing in its place", () => {
    const [away, back] = [wordInto(block(0, 0, 60), []), wordInto([], block(0, 0, 60))];
    expect(away.every((g) => g.loose === "leaving" && far(g) < 25)).toBe(true);
    expect(back.every((g) => g.loose === "landing" && far(g) < 25)).toBe(true);
  });
});

describe("eachInto", () => {
  /** every one of both is part of it */
  const all = (pairs: [number, number][], was: number, now: number) => {
    expect(new Set(pairs.map((p) => p[0])).size).toBe(was);
    expect(new Set(pairs.map((p) => p[1])).size).toBe(now);
  };

  it("leaves none out, however many there are of each", () => {
    for (const [was, now] of [[6, 13], [13, 6], [1, 9], [9, 1], [4, 4]]) {
      all(eachInto(was, now), was, now);
      all(eachInto(was, now, [0, 0]), was, now);
      all(eachInto(was, now, [was - 1, Math.floor(now / 2)]), was, now);
    }
  });

  it("keeps their order, so they don't cross", () => {
    const pairs = eachInto(5, 12, [2, 3]);
    for (const [k, [i, j]] of pairs.entries()) if (k) expect(i >= pairs[k - 1][0] && j >= pairs[k - 1][1]).toBe(true);
  });

  it("turns the one that's picked into the one that's picked, and what has no side left into it", () => {
    // three before the picked one, on a side that starts with it
    const pairs = eachInto(5, 3, [3, 0]);
    expect(pairs).toEqual([[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [4, 2]]);
  });

  it("is one to one with as many on both sides, and nothing with nothing", () => {
    expect(eachInto(3, 3, [1, 1])).toEqual([[0, 0], [1, 1], [2, 2]]);
    expect(eachInto(0, 4)).toEqual([]);
  });
});
