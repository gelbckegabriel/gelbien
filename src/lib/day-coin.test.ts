import { describe, expect, it } from "vitest";
import { clearOf, dayCoin } from "./day-coin";
import { buildDemoDataset } from "./demo";
import { summarizeMonth } from "./finance";
import type { Dataset, Transaction } from "./types";

const today = "2026-12-16";
const demo = buildDemoDataset("en", today);
const tx = (amount: number, more: Partial<Transaction> = {}): Transaction => ({ ...demo.transactions[0], id: `t${amount}${more.date ?? ""}`, date: today, amount, category: "Leisure", subcategory: "", type: "variable", billId: "", recurring: false, group: "", prices: [], ...more });
const ds = (transactions: Transaction[], more: Partial<Dataset> = {}): Dataset => ({ ...demo, transactions, budgets: [{ month: "default", category: "Leisure", amount: 1600 }], plans: [], subscriptions: [], moneyIn: [], ...more });
const coin = (d: Dataset, bills = 0, day = today, month = "2026-12") => dayCoin(d, summarizeMonth(d, month, day), bills, day);

describe("the day's coin", () => {
  it("shares what's left among the days to go, today with them", () => {
    // 1600 for the 16 days left, this one included
    expect(coin(ds([]))).toEqual({ full: 100, left: 100, spent: 0 });
    expect(coin(ds([tx(400, { date: "2026-12-03" })]), 400)).toEqual({ full: 50, left: 50, spent: 0 });
  });

  it("empties as the day's expenses are logged, without what it started with moving", () => {
    expect(coin(ds([tx(30)]))).toEqual({ full: 100, left: 70, spent: 30 });
    expect(coin(ds([tx(30), tx(95)]))).toEqual({ full: 100, left: -25, spent: 125 });
    // money back fills it
    expect(coin(ds([tx(-20)]))).toEqual({ full: 100, left: 120, spent: -20 });
  });

  it("gives what's left, or what's missing, to the days after", () => {
    const morrow = "2026-12-17";
    expect(coin(ds([tx(25)]), 0, morrow)!.full).toBe(105);
    expect(coin(ds([tx(250)]), 0, morrow)!.full).toBe(90);
  });

  it("isn't touched by a bill paid today, which was set aside already", () => {
    // 160 set aside before; paid, it's spent and no longer waiting
    const before = coin(ds([]), 160)!;
    for (const paid of [{ billId: "rent" }, { type: "fixed" as const }]) expect(coin(ds([tx(160, paid)]))).toEqual({ ...before, spent: 0 });
  });

  it("has nothing once the month has nothing left", () => {
    expect(coin(ds([tx(1700, { date: "2026-12-03" })]))).toEqual({ full: 0, left: 0, spent: 0 });
    expect(coin(ds([tx(1700, { date: "2026-12-03" }), tx(12)]))).toEqual({ full: 0, left: 0, spent: 12 });
  });

  it("is only for this month, with a budget", () => {
    expect(coin(ds([]), 0, today, "2026-11")).toBeNull();
    expect(coin(ds([]), 0, today, "2027-01")).toBeNull();
    expect(coin(ds([], { budgets: [] }))).toBeNull();
    // the last day has all that's left
    expect(coin(ds([]), 0, "2026-12-31")!.full).toBe(1600);
  });
});

describe("the gold's edge", () => {
  const written = [
    { from: 25, to: 35 },
    { from: 35, to: 41 },
  ];
  it("goes to the nearest side of what's written, never across it", () => {
    expect([13, 25, 28, 33, 35, 37, 39, 41, 50].map((y) => clearOf(y, written))).toEqual([13, 25, 25, 35, 35, 35, 41, 41, 50]);
    for (let y = 8; y <= 50.4; y += 0.1) expect(written.some((w) => clearOf(y, written) > w.from && clearOf(y, written) < w.to)).toBe(false);
  });
});
