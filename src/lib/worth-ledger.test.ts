import { describe, expect, it } from "vitest";
import { buildDemoDataset } from "./demo";
import type { Dataset, Transaction } from "./types";
import { addDays, dayOf, daysBetween, monthOf, round2 } from "./utils";
import { historyOf } from "./worth-ledger";

const demo = buildDemoDataset("en", "2026-12-16");
const today = "2026-12-05";
/**
 * An account that's paid into on its paydays and out of every day, checked in on `checks`, in the morning: nothing that
 * happens that day is in the balance yet. Everything is written down but `lost` a month.
 */
function account(isPayday: (day: string) => number, checks: string[], { rent = 0, lost = 0 } = {}): Dataset {
  const transactions: Transaction[] = [];
  const balances: Dataset["balances"] = [];
  let bank = 8000;
  const log = (date: string, amount: number) => transactions.push({ ...demo.transactions[0], id: `${transactions.length}`, date, amount, category: "Groceries", merchant: "", description: "", billId: "", group: "", prices: [] });
  for (let day = "2026-01-01"; day <= today; day = addDays(day, 1)) {
    if (checks.includes(day)) balances.push({ accountId: "bank", date: day, balance: round2(bank) });
    bank += isPayday(day) - 60 - lost / 30.44;
    log(day, 60);
    if (rent && dayOf(day) === 1) {
      bank -= rent;
      log(day, rent);
    }
  }
  const held = { ...demo.accounts[0], id: "bank", type: "chequing" as const, archived: false, depreciation: 0, hadBefore: false };
  return { ...demo, incomes: [{ month: "default", gross: 0, net: 5200, note: "" }], accounts: [held], balances, transactions, subscriptions: [], plans: [], moneyIn: [] };
}
const monthly = (from: number, day = "01") => Array.from({ length: 13 - from }, (_, i) => `2026-${String(from + i).padStart(2, "0")}-${day}`);
const everyTwo = (day: string) => (daysBetween("2026-01-09", day) % 14 === 0 && day >= "2026-01-09" ? 2400 : 0);

describe("when pay comes in", () => {
  it("is told from the check-ins, every two weeks", () => {
    const h = historyOf(account(everyTwo, monthly(3)), today);
    // some months have three
    const counts = monthly(3).slice(1).map((day, i) => h.morePaydays(h.moment(monthly(3)[i]), h.moment(day)));
    expect(counts).toEqual(monthly(3).slice(1).map((day, i) => {
      let n = 0;
      for (let d = monthly(3)[i]; d < day; d = addDays(d, 1)) if (everyTwo(d)) n++;
      return n > 2 ? n : null;
    }));
    expect(counts).toContain(3);
    // shared out by day, those months would look $1,200 better than the others
    expect(Math.abs(h.monthly!)).toBeLessThan(60);
    expect(Math.sqrt(h.uneven!)).toBeLessThan(250);
  });

  it("is on a day of the month for others, or shared out by day when nothing says so", () => {
    const h = historyOf(account((day) => (dayOf(day) === 15 ? 5200 : 0), ["2026-04-01", "2026-05-20", "2026-06-02", "2026-07-18", "2026-08-01", "2026-09-22", "2026-10-03", "2026-11-19", "2026-12-01"]), today);
    // these check-ins say it's between the 3rd and the 18th, not which day
    expect(h.paid("2026-12-02", "2026-12-18")).toBeGreaterThan(5000);
    expect(h.paid("2026-12-18", "2026-12-31")).toBeLessThan(200);
    // two check-ins could be anything
    const few = historyOf(account(everyTwo, monthly(11)), today);
    expect(few.morePaydays("2026-01-01", "2026-12-31")).toBeNull();
    expect(few.paid("2026-11-30", "2026-12-31")).toBeCloseTo(5200, 0);
  });

  it("knows whether the rent was gone by a check-in on its day", () => {
    // some on the 1st before it's paid, and some after
    const checks = ["2026-03-01", "2026-04-03", "2026-05-01", "2026-06-02", "2026-07-01", "2026-08-04", "2026-09-01", "2026-10-02", "2026-11-01", "2026-12-03"];
    const h = historyOf(account((day) => (dayOf(day) === 15 ? 5200 : 0), checks, { rent: 1500, lost: 300 }), today);
    expect(h.moment("2026-12-01")).toBe("2026-11-30");
    expect(h.monthly!).toBeLessThan(-230);
    expect(h.monthly!).toBeGreaterThan(-370);
    expect(Math.sqrt(h.uneven!)).toBeLessThan(150);
  });

  it("is as they say, from the first check-ins", () => {
    const ds = account(everyTwo, monthly(10));
    const told = historyOf({ ...ds, settings: { ...ds.settings, payday: "biweekly:2026-01-09" } }, today);
    // October has three, by the check-ins on the 1st
    expect(told.morePaydays("2026-09-30", "2026-10-31")).toBe(3);
    expect(told.paid("2026-09-30", "2026-10-31")).toBeCloseTo(7200, 0);
    expect(Math.abs(told.monthly!)).toBeLessThan(60);
    expect(Math.abs(historyOf(ds, today).monthly!)).toBeGreaterThan(200);
  });

  it("goes by the check-ins for what's behind when they clearly say another way", () => {
    // paid every two weeks all year, and on the 15th from the job that starts now
    const ds = account(everyTwo, monthly(2));
    const h = historyOf({ ...ds, settings: { ...ds.settings, payday: "monthly:15" } }, today);
    expect(Math.sqrt(h.uneven!)).toBeLessThan(250);
    expect(h.paid("2026-12-31", "2027-01-14")).toBe(0);
    expect(h.paid("2026-12-31", "2027-01-15")).toBeCloseTo(5200, 0);
  });

  it("doesn't see paydays in balances that follow none", () => {
    // the demo's go up and down as they please
    let seen = 0;
    for (let i = 0; i < 30; i++) {
      const day = addDays("2026-02-03", i * 17);
      if (historyOf(buildDemoDataset("en", day), day).morePaydays("2025-12-31", "2026-12-31")) seen++;
    }
    for (const day of ["2026-12-16", "2026-12-31"]) if (historyOf(buildDemoDataset("en", day), day).morePaydays("2025-12-31", "2026-12-31")) seen++;
    expect(seen).toBe(0);
  });

  it("has nothing to say without check-ins to compare", () => {
    const h = historyOf({ ...account(everyTwo, []), balances: [] }, today);
    expect([h.dates, h.monthly, h.uneven, h.morePaydays("2026-01-01", "2026-12-31")]).toEqual([[], null, null, null]);
    expect(monthOf(h.moment(today))).toBe("2026-12");
  });
});
