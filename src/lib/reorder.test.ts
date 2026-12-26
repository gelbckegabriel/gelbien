import { describe, expect, it } from "vitest";
import { edgeScroll, inOrder, moved, placeInGrid, placeInList, shiftsFor, type Place } from "./reorder";

const rows = (...heights: number[]): Place[] => heights.map((height, i) => ({ left: 0, width: 300, height, top: heights.slice(0, i).reduce((a, b) => a + b, 0) }));
const grid = (n: number, columns: number): Place[] => Array.from({ length: n }, (_, i) => ({ left: (i % columns) * 110, top: Math.floor(i / columns) * 110, width: 100, height: 100 }));

describe("placeInList", () => {
  const list = rows(50, 50, 50, 50, 50);
  it("stays until half of the next row is covered", () => {
    expect(placeInList(list, 2, 100)).toBe(2);
    expect(placeInList(list, 2, 124)).toBe(2);
    expect(placeInList(list, 2, 126)).toBe(3);
    expect(placeInList(list, 2, 76)).toBe(2);
    expect(placeInList(list, 2, 74)).toBe(1);
  });
  it("goes any distance at once, to either end", () => {
    expect(placeInList(list, 4, -8)).toBe(0);
    expect(placeInList(list, 0, 230)).toBe(4);
  });
  it("counts rows of different heights by their own half", () => {
    expect(placeInList(rows(50, 200, 50), 0, 99)).toBe(0);
    expect(placeInList(rows(50, 200, 50), 0, 101)).toBe(1);
  });
});

describe("shiftsFor", () => {
  it("makes room in a list and says where the row lands", () => {
    expect(shiftsFor(rows(50, 80, 30), 0, 1, false)).toEqual([{ x: 0, y: 80 }, { x: 0, y: -50 }, { x: 0, y: 0 }]);
    expect(shiftsFor(rows(50, 80, 30), 2, 0, false)).toEqual([{ x: 0, y: 30 }, { x: 0, y: 30 }, { x: 0, y: -130 }]);
  });
  it("lands every piece where the new order lays it out", () => {
    for (const heights of [[50, 80, 30, 60], [40, 40, 40, 40]])
      for (let from = 0; from < 4; from++)
        for (let to = 0; to < 4; to++) {
          const drawn = shiftsFor(rows(...heights), from, to, false).map((s, i) => rows(...heights)[i].top + s.y);
          expect(moved(drawn, from, to)).toEqual(rows(...moved(heights, from, to)).map((r) => r.top));
        }
  });
  it("wraps round the lines of a grid", () => {
    const cells = grid(5, 2);
    for (let from = 0; from < 5; from++)
      for (let to = 0; to < 5; to++) {
        const drawn = shiftsFor(cells, from, to, true).map((s, i) => ({ left: cells[i].left + s.x, top: cells[i].top + s.y }));
        expect(moved(drawn, from, to)).toEqual(cells.map(({ left, top }) => ({ left, top })));
      }
  });
});

describe("placeInGrid", () => {
  it("takes the nearest place", () => {
    expect(placeInGrid(grid(5, 2), 100, 10)).toBe(1);
    expect(placeInGrid(grid(5, 2), 20, 190)).toBe(4);
  });
});

describe("edgeScroll", () => {
  const screen = { top: 70, bottom: 700, zone: 80 };
  it("scrolls near an edge, faster the nearer, while the list goes on", () => {
    expect(edgeScroll(400, screen, { top: -500, bottom: 1500 })).toBe(0);
    expect(edgeScroll(640, screen, { top: -500, bottom: 1500 })).toBeGreaterThan(0);
    expect(edgeScroll(700, screen, { top: -500, bottom: 1500 })).toBe(14);
    expect(edgeScroll(60, screen, { top: -500, bottom: 1500 })).toBe(-14);
  });
  it("stops once the end of the list is in view", () => {
    expect(edgeScroll(700, screen, { top: -500, bottom: 650 })).toBe(0);
    expect(edgeScroll(60, screen, { top: 90, bottom: 1500 })).toBe(0);
  });
});

describe("inOrder", () => {
  const id = (x: { id: string }) => x.id;
  it("follows the ids, with what they don't mention after them as it was", () => {
    const list = ["new", "a", "b", "newer", "c"].map((x) => ({ id: x }));
    expect(inOrder(list, ["c", "a", "gone", "b"], id).map(id)).toEqual(["c", "a", "b", "new", "newer"]);
    expect(list[0].id).toBe("new");
  });
});
