import { describe, expect, it } from "vitest";
import { NOTHING_PICKED } from "./expense-list";
import { makeFormatters, translate, type TFn } from "./i18n";
import { buildStatement } from "./statement";
import { drawPages, paperFor, spellArcs, type Pen } from "./statement-draw";
import type { Transaction } from "./types";

describe("spellArcs", () => {
  it("separates an arc's flags from what follows them", () => {
    expect(spellArcs("M21 8.517V5a2 2 0 00-2-2H5")).toBe("M21 8.517V5a2 2 0 0 0 -2 -2H5");
    expect(spellArcs("a.5.5 0 01.471.666L8 20")).toBe("a.5 .5 0 0 1 .471 .666L8 20");
    // several in a row; already spelled out
    expect(spellArcs("a2 2 0 001.999 2 5 5 0 014 2z")).toBe("a2 2 0 0 0 1.999 2 5 5 0 0 1 4 2z");
    expect(spellArcs("A2 2 0 0 1 4 6")).toBe("A2 2 0 0 1 4 6");
  });
});

describe("drawPages", () => {
  const f = makeFormatters("en", "CAD");
  const t: TFn = (key, vars) => translate("en", key, vars);
  const tx = (i: number, category: string) => ({ id: String(i), date: "2026-12-05", amount: 10, category, subcategory: "", description: `Thing ${i}`, merchant: "Shop", payment: "Credit", priority: "important", notes: "" }) as Transaction;
  /** what was written on each page, and how low */
  const write = (rows: Transaction[]) => {
    const pages: { str: string; y: number }[][] = [];
    const pen: Pen = { page: () => pages.push([]), width: (str, s) => str.length * (s?.size ?? 12.5) * 0.55, text: (str, _x, y) => void pages.at(-1)!.push({ str, y }), path: () => undefined };
    const s = buildStatement({ rows, ins: [], period: { from: "2026-12-01", to: "2026-12-31" }, picked: NOTHING_PICKED, query: "", looks: new Map(), name: "Ana", today: "2026-12-16", t, f });
    const count = drawPages(pen, s, new Map(), paperFor("CAD"), 9);
    return { pages, count };
  };

  it("writes every expense once, whatever the number, never over the foot of a page", () => {
    for (const n of [1, 25, 29, 31, 140]) {
      const { pages, count } = write(Array.from({ length: n }, (_, i) => tx(i, i % 3 ? "Groceries" : "Health")));
      expect(count).toBe(pages.length);
      const all = pages.flat();
      expect(new Set(all.filter((x) => /^Thing /.test(x.str)).map((x) => x.str)).size).toBe(n);
      expect(all.filter((x) => /^Thing /.test(x.str))).toHaveLength(n);
      for (const x of all.filter((x) => !/^(Page|Made)/.test(x.str))) expect(x.y).toBeLessThan(1056 - 50);
    }
  });

  it("says a category goes on when it's cut by a page", () => {
    const { pages } = write(Array.from({ length: 60 }, (_, i) => tx(i, "Groceries")));
    expect(pages[0].some((x) => x.str === "(continued)")).toBe(false);
    expect(pages[1].map((x) => x.str)).toContain("(continued)");
  });

  it("prints on Letter or A4", () => {
    expect(paperFor("CAD").height).toBe(1056);
    expect(paperFor("BRL").height).toBe(1123);
  });
});
