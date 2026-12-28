import { describe, expect, it } from "vitest";
import { pairsBetween, type Speck } from "./dust";

const speck = (x: number, y: number): Speck => ({ x, y, r: 255, g: 255, b: 255, a: 1 });
const block = (left: number, top: number, n: number) => Array.from({ length: n }, (_, i) => speck(left + (i % 20), top + Math.floor(i / 20)));
const far = ({ from, to }: { from: Speck; to: Speck }) => Math.hypot(to.x - from.x, to.y - from.y);

describe("pairsBetween", () => {
  it("takes every speck of one side to one of the other", () => {
    const [from, to] = [block(0, 0, 200), block(100, 300, 200)];
    const pairs = pairsBetween(from, to, 340);
    expect(new Set(pairs.map((g) => g.from))).toEqual(new Set(from));
    expect(new Set(pairs.map((g) => g.to))).toEqual(new Set(to));
  });

  it("shares the specks of the side with fewer, two grains each at most", () => {
    const pairs = pairsBetween(block(0, 0, 120), block(0, 100, 200), 340);
    expect(pairs).toHaveLength(200);
    expect(new Set(pairs.map((g) => g.from)).size).toBe(120);
    expect(pairs.some((g) => g.loose)).toBe(false);
  });

  it("doesn't pull a whole page into its only row: what's far from it dissolves where it is", () => {
    const [page, row] = [Array.from({ length: 10 }, (_, i) => block(0, i * 60, 100)).flat(), block(0, 0, 50)];
    const pairs = pairsBetween(page, row, 340);
    const [flying, loose] = [pairs.filter((g) => !g.loose), pairs.filter((g) => g.loose === "leaving")];
    expect([flying.length, loose.length]).toEqual([100, 900]);
    for (const g of flying) expect(g.from.y).toBeLessThan(60);
    for (const g of loose) expect(far(g)).toBeLessThan(40);
  });

  it("brings a page back the same way", () => {
    const pairs = pairsBetween(block(0, 0, 50), Array.from({ length: 10 }, (_, i) => block(0, i * 60, 100)).flat(), 340);
    expect(pairs.filter((g) => g.loose === "landing")).toHaveLength(900);
  });

  it("keeps what's in a corner around it", () => {
    const pairs = pairsBetween([...block(0, 0, 100), ...block(300, 500, 100)], [...block(310, 480, 100), ...block(10, 20, 100)], 340);
    for (const g of pairs) expect(far(g)).toBeLessThan(60);
  });

  it("has nothing to pair with nothing there", () => {
    expect(pairsBetween([], [], 340)).toEqual([]);
    expect(pairsBetween([], block(0, 0, 40), 340).every((g) => g.loose === "landing")).toBe(true);
  });
});
