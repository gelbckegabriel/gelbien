import { describe, expect, it } from "vitest";
import { applyMutationToDataset } from "./data/reducer";
import { buildDemoDataset } from "./demo";
import { budgetStreak, expectedPace, extraPlan, limitsOf, moneyFlow, summarizeMonth, usualPlan } from "./finance";
import { savingsPlan } from "./goals";
import { cellToGoes, extraSources, goesDraft, goesOf, goesToCell, moneyUse, newLine, SAVED, AUTO, shareOut } from "./money-goes";
import { localInsights } from "./insights";
import { monthReview } from "./review";
import type { Dataset, MoneyGoes, MoneyIn, Transaction } from "./types";

const entry = (amount: number, goes: MoneyGoes[] = [], date = "2026-11-12"): MoneyIn => ({ id: `in${amount}${date}`, date, amount, kind: "gift", from: "", description: "", notes: "", createdAt: "", updatedAt: "", goes });
const to = (category: string, amount: number): MoneyGoes => ({ category, amount });

describe("what money in does", () => {
  it("is automatic unless it's said", () => {
    expect(moneyUse([entry(200), entry(50, [to("", 50)]), entry(300, [to("Leisure", 100), to("Gifts", 150), to("", 50)]), entry(20, [to("Leisure", 20)])])).toEqual({ given: { Leisure: 120, Gifts: 150 }, pool: 200, kept: 100 });
    expect(moneyUse([])).toEqual({ given: {}, pool: 0, kept: 0 });
  });

  it("never gives more than came in, nor loses any, when a sheet says so", () => {
    expect(moneyUse([entry(100, [to("Leisure", 80), to("Gifts", 80)])])).toEqual({ given: { Leisure: 80, Gifts: 20 }, pool: 0, kept: 0 });
    expect(moneyUse([entry(100, [to("Leisure", 30)])])).toEqual({ given: { Leisure: 30 }, pool: 0, kept: 70 });
  });
});

describe("as it's typed", () => {
  const lines = (...texts: string[]) => texts.map((text, i) => newLine(["Leisure", "Gifts", "Health"][i], text));

  it("one left empty takes the rest, and with all of them typed the rest is saved", () => {
    expect(shareOut(lines(""), 200)).toEqual({ amounts: [200], saved: 0, over: 0 });
    expect(shareOut(lines("", "50"), 200)).toEqual({ amounts: [150, 50], saved: 0, over: 0 });
    expect(shareOut(lines("100"), 200)).toEqual({ amounts: [100], saved: 100, over: 0 });
    expect(shareOut(lines("", "", "50"), 200)).toEqual({ amounts: [150, 0, 50], saved: 0, over: 0 });
    expect(shareOut(lines("", "250"), 200)).toEqual({ amounts: [0, 250], saved: 0, over: 50 });
  });

  it("is saved adding up to the amount, and opens the same", () => {
    const draft = (...texts: string[]) => ({ to: "categories" as const, lines: lines(...texts) });
    expect(goesOf({ to: AUTO, lines: [] }, 200)).toEqual([]);
    expect(goesOf({ to: SAVED, lines: [] }, 200)).toEqual([to("", 200)]);
    expect(goesOf(draft(""), 200)).toEqual([to("Leisure", 200)]);
    expect(goesOf(draft("100"), 200)).toEqual([to("Leisure", 100), to("", 100)]);
    // nothing for the second one: it isn't there
    expect(goesOf(draft("", ""), 200)).toEqual([to("Leisure", 200)]);
    for (const goes of [[], [to("", 200)], [to("Leisure", 200)], [to("Leisure", 100), to("", 100)], [to("Leisure", 150), to("Gifts", 50)]]) expect(goesOf(goesDraft({ goes, amount: 200 }), 200)).toEqual(goes);
    // one that took it all follows the amount as it changes
    expect(goesOf(goesDraft({ goes: [to("Leisure", 200)], amount: 200 }), 250)).toEqual([to("Leisure", 250)]);
  });

  it("fits in a cell that can be read, whatever a category is called", () => {
    const goes = [to("Leisure", 100), to("Kids | school: 50%", 25.5), to("(saved) up", 4), to("", 70.5)];
    expect(goesToCell(goes.slice(0, 1))).toBe("Leisure:100");
    expect(goesToCell([to("Leisure", 100), to("", 50)])).toBe("Leisure:100|(saved):50");
    expect(cellToGoes(goesToCell(goes))).toEqual(goes);
    expect([cellToGoes(""), cellToGoes("nonsense"), cellToGoes("Leisure:"), cellToGoes(":20")]).toEqual([[], [], [], []]);
  });
});

describe("a month with it", () => {
  const today = "2026-12-28";
  const base: Dataset = { ...buildDemoDataset("en", today), moneyIn: [] };
  const month = "2026-11";
  const with_ = (...moneyIn: MoneyIn[]) => ({ ...base, moneyIn });
  const at = (d: Dataset) => summarizeMonth(d, month, today);
  const leisure = (d: Dataset) => at(d).byCategory.find((c) => c.name === "Leisure")!;
  const plain = at(base);

  it("raises the limit of what it's for, that month only, and the plan with it", () => {
    const d = with_(entry(200, [to("Leisure", 200)]));
    expect(leisure(d)).toMatchObject({ budget: 370, status: "within" });
    expect(leisure(base)).toMatchObject({ budget: 170, status: "over" });
    expect(at(d).budgetTotal).toBeCloseTo(plain.budgetTotal + 200, 2);
    expect(usualPlan(at(d))).toBe(plain.budgetTotal);
    expect(summarizeMonth(d, "2026-10", today)).toEqual(summarizeMonth(base, "2026-10", today));
    // it's money that came in all the same
    expect(at(d).saved).toBeCloseTo(plain.saved + 200, 2);
    // one that had no limit has one now
    expect(at(with_(entry(80, [to("Financial", 80)]))).byCategory.find((c) => c.name === "Financial")).toMatchObject({ budget: 80 });
  });

  it("covers overspending only with what's automatic", () => {
    const cover = (d: Dataset) => { const { covered, used, saved } = at(d).cover; return { covered: Object.fromEntries(covered), used, saved }; };
    expect(cover(with_(entry(100)))).toEqual({ covered: { Leisure: 88.69, "Eating out": 11.31 }, used: 100, saved: 0 });
    expect(cover(with_(entry(100, [to("", 100)])))).toEqual({ covered: {}, used: 0, saved: 100 });
    // what's given pays its own category first, and the automatic one goes to the next
    expect(cover(with_(entry(100, [to("Leisure", 100)]), entry(50)))).toEqual({ covered: { "Eating out": 36.1 }, used: 36.1, saved: 13.9 });
    expect(cover(with_(entry(100, [to("Leisure", 50), to("", 50)])))).toEqual({ covered: {}, used: 0, saved: 50 });
  });

  it("is all used in the flow, from where it came to where it was said to go", () => {
    for (const goes of [[], [to("", 200)], [to("Leisure", 200)], [to("Housing", 50), to("", 150)]]) {
      const flow = moneyFlow(at(with_(entry(200, goes))))!;
      expect(flow.categories.reduce((n, c) => n + c.from.extra, 0) + flow.savedFrom.extra).toBeCloseTo(200, 2);
      expect(flow.categories.reduce((n, c) => n + c.value, 0) + flow.saved).toBeCloseTo(flow.income + flow.extra + flow.deficit, 2);
    }
    expect(moneyFlow(at(with_(entry(200, [to("Leisure", 200)]))))!.categories.find((c) => c.name === "Leisure")!.from.extra).toBeCloseTo(200, 2);
    expect(moneyFlow(at(with_(entry(200, [to("", 200)]))))!.savedFrom.extra).toBe(200);
  });

  it("doesn't make the review, the streak or the savings plan count it twice", () => {
    const better = (d: Dataset) => monthReview(d, month, today).verdict.better!;
    // 200 more came in: as much better than planned, wherever it's said to go
    for (const goes of [[], [to("", 200)], [to("Leisure", 200)]]) expect(better(with_(entry(200, goes)))).toBeCloseTo(better(base) + 200, 2);
    const r = monthReview(with_(entry(200, [to("Leisure", 150), to("", 50)])), month, today);
    expect(r.ungiven).toBe(50);
    const diff = r.differences.rows.reduce((n, d) => n + d.diff, 0) + (r.differences.others?.diff ?? 0);
    expect(diff).toBeCloseTo(r.spent - r.planned, 0);
    expect(savingsPlan(with_(entry(200, [to("Leisure", 200)], "2026-12-05")), "2026-12").planned).toEqual(savingsPlan(base, "2026-12").planned);
    // spent past the usual plan with money that was for it: the month is still within it
    const tight = { ...base, budgets: base.budgets.map((b) => ({ ...b, amount: b.category === "Groceries" ? 0 : b.amount })).filter((b) => b.amount > 0) };
    const short = summarizeMonth(tight, month, today);
    if (short.total > short.budgetTotal) expect(budgetStreak({ ...tight, moneyIn: [entry(2000, [to("Groceries", 2000)])] }, month, today).kept).toBeGreaterThan(budgetStreak(tight, month, today).kept);
  });

  it("is only saved without a plan, and follows a category that's renamed", () => {
    const d = with_(entry(200, [to("Leisure", 150), to("", 50)]));
    const none = at({ ...d, budgets: [] });
    expect([none.budgetTotal, none.given, none.cover.saved]).toEqual([0, {}, 200]);
    const renamed = applyMutationToDataset(d, { op: "saveCategories", categories: d.categories.map((c) => (c.name === "Leisure" ? { ...c, name: "Fun" } : c)), renames: [{ from: "Leisure", to: "Fun" }] });
    expect(renamed.moneyIn[0].goes).toEqual([to("Fun", 150), to("", 50)]);
    expect(at(renamed).byCategory.find((c) => c.name === "Fun")!.budget).toBe(320);
  });
});

describe("which record paid for what", () => {
  const said = (sources: ReturnType<typeof extraSources>) => Object.fromEntries([...sources].map(([name, list]) => [name, list.map((x) => `${x.entry.id} ${x.amount}${x.auto ? " auto" : ""}`)]));
  const named = (id: string, amount: number, goes: MoneyGoes[] = [], createdAt = "") => ({ ...entry(amount, goes), id, createdAt });

  it("names only the ones that did", () => {
    const entries = [named("bonus", 600, [to("Vacation", 600)]), named("welcome", 300, [to("Vacation", 300)]), named("cashback", 10), named("aside", 50, [to("", 50)])];
    expect(said(extraSources(entries, { Vacation: 900 }, new Map([["Leisure", 10]])))).toEqual({ Vacation: ["bonus 600", "welcome 300"], Leisure: ["cashback 10 auto"] });
  });

  it("uses the automatic ones in the order they were written down, to the cent", () => {
    const entries = [named("second", 50, [], "2026-11-20T10:00:00Z"), named("first", 30.05, [], "2026-11-13T10:00:00Z")];
    expect(said(extraSources(entries, {}, new Map([["Leisure", 40.1], ["Gifts", 20]])))).toEqual({ Leisure: ["first 30.05 auto", "second 10.05 auto"], Gifts: ["second 20 auto"] });
  });

  it("says both when a category was given some and still went over", () => {
    expect(said(extraSources([named("auto", 40), named("for", 100, [to("Leisure", 60), to("", 40)])], { Leisure: 60 }, new Map([["Leisure", 25]])))).toEqual({ Leisure: ["for 60", "auto 25 auto"] });
    // without a plan nothing was given: it's only saved
    expect(extraSources([named("for", 100, [to("Leisure", 100)])], {}, new Map()).size).toBe(0);
  });
});

describe("a month partly paid by extra money", () => {
  // two bonuses for a vacation without a limit of its own, and a forgotten cashback on automatic
  const today = "2026-12-28";
  const month = "2026-12";
  const demo = buildDemoDataset("en", today);
  const spent = (category: string, amount: number) => ({ ...demo.transactions[0], id: category, date: `${month}-03`, amount, category, subcategory: "", type: "variable", billId: "", recurring: false, group: "", prices: [] }) as Transaction;
  const cat = (name: string) => ({ ...demo.categories[0], name });
  const ds = (moneyIn: MoneyIn[], more: Partial<Dataset> = {}): Dataset => ({
    ...demo,
    categories: ["Leisure", "Vacation", "Housing"].map(cat),
    transactions: [spent("Leisure", 350), spent("Vacation", 880), spent("Housing", 1000)],
    budgets: [{ month: "default", category: "Leisure", amount: 200 }, { month: "default", category: "Housing", amount: 1000 }],
    incomes: [{ month: "default", gross: 0, net: 3000, note: "" }],
    plans: [],
    subscriptions: [],
    moneyIn,
    ...more,
  });
  const december = (amount: number, goes: MoneyGoes[] = []) => entry(amount, goes, `${month}-05`);
  const at = (d: Dataset) => summarizeMonth(d, month, today);
  const mine = ds([december(600, [to("Vacation", 600)]), december(300, [to("Vacation", 300)]), december(10)]);

  it("tells what the income paid from what extra money did", () => {
    const s = at(mine);
    expect(s.cover).toMatchObject({ used: 10, saved: 0 });
    // 880 of the 900 for the vacation, and the 10
    expect(s.paidByExtra).toBe(890);
    expect([usualPlan(s), extraPlan(s), s.budgetTotal]).toEqual([1200, 910, 2110]);
    expect(s.remaining).toBe(round(2110 - 2230));
    const sources = extraSources(mine.moneyIn, s.given, s.cover.covered);
    expect([...sources.values()].flat().reduce((n, x) => n + x.amount, 0)).toBeCloseTo(extraPlan(s), 2);
    // and the flow chart says the same
    expect(moneyFlow(s)!.categories.find((c) => c.name === "Vacation")!.from.extra).toBeCloseTo(880, 2);
  });

  it("isn't over the plan by what extra money paid for, said to or by itself", () => {
    const enough = at(ds([december(150), december(880, [to("Vacation", 880)])]));
    const named = at(ds([december(150, [to("Leisure", 150)]), december(880, [to("Vacation", 880)])]));
    expect([enough.remaining, enough.budgetTotal]).toEqual([named.remaining, named.budgetTotal]);
    expect(enough.remaining).toBe(0);
    const pace = (s: typeof enough) => expectedPace(mine, month, limitsOf(s), today).at(-1);
    expect(pace(enough)).toBeCloseTo(enough.budgetTotal, 1);
    expect(pace(enough)).toBe(pace(named));
    // once it's over it counts as kept, as it would with the money given to it
    const streak = (moneyIn: MoneyIn[]) => budgetStreak(ds(moneyIn), month, "2027-01-10").kept;
    expect([streak([]), streak([december(150), december(880, [to("Vacation", 880)])]), streak([december(100), december(880, [to("Vacation", 880)])])]).toEqual([0, 1, 0]);
  });

  it("doesn't warn about a category it covered whole", () => {
    const warned = (moneyIn: MoneyIn[]) => localInsights(ds(moneyIn), month, today).map((x) => x.id);
    expect(warned([])).toContain("over-Leisure");
    expect(warned([december(100)])).toContain("over-Leisure");
    expect(warned([december(150)])).not.toContain("over-Leisure");
  });

  it("adds up in the review, saved or short", () => {
    for (const net of [3000, 1000]) {
      const r = monthReview({ ...mine, incomes: [{ month: "default", gross: 0, net, note: "" }] }, month, "2027-01-10");
      const diff = r.differences.rows.reduce((n, d) => n + d.diff, 0) + (r.differences.others?.diff ?? 0);
      expect(r.verdict.kind).toBe(net === 3000 ? "saved" : "short");
      expect(r.verdict.better).toBeCloseTo((r.verdict.kind === "saved" ? r.ungiven : r.covered) - diff, 2);
    }
  });

  it("leaves loans out of what a category was given", () => {
    // money for a category only has room for what counts against its limit
    const s = at(ds([december(500, [to("Housing", 500)])]));
    expect(s.paidByExtra).toBe(500);
    expect(at(ds([december(500, [to("Housing", 500)])], { transactions: [spent("Leisure", 100)] })).paidByExtra).toBe(0);
  });
});

const round = (n: number) => Math.round(n * 100) / 100;
