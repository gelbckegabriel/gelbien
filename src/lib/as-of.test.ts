import { describe, expect, it } from "vitest";
import { asOf } from "./as-of";
import { buildDemoDataset } from "./demo";
import { anyone, live } from "./made-up-lives";
import type { Dataset } from "./types";
import { addMonths, dayOf, lastDayOf, monthOf } from "./utils";
import { worthAhead } from "./worth-ahead";

const today = "2026-12-28";
const ds = buildDemoDataset("en", today);
const day = "2026-11-30";

describe("what was known by a day", () => {
  it("has nothing from later, but the installments that were already to come", () => {
    const then = asOf(ds, day);
    expect(then.balances.every((b) => b.date <= day)).toBe(true);
    expect(then.moneyIn.every((m) => m.date <= day)).toBe(true);
    const later = then.transactions.filter((t) => t.date > day);
    expect(later.length).toBeGreaterThan(0);
    expect(later.every((t) => then.plans.some((p) => p.id === t.billId && p.kind === "installments"))).toBe(true);
    // a check-in of December's isn't in November's net worth, nor in where it was heading
    const more = { ...ds, balances: [...ds.balances, ...ds.accounts.map((a) => ({ accountId: a.id, date: "2026-12-20", balance: 99999 }))] };
    expect(worthAhead(asOf(more, day), 5, 7, day)).toEqual(worthAhead(then, 5, 7, day));
    // the sofa bought in October isn't in September's
    expect(asOf(ds, "2026-09-30").plans.map((p) => p.name)).not.toContain("Sofa");
  });

  it("goes by the salary there was, not by one from later on", () => {
    const raised = { ...ds, incomes: [...ds.incomes, { month: "2026-12+", gross: 0, net: 9000, note: "" }] };
    expect(worthAhead(asOf(raised, day), 5, 7, day).saving.income).toBe(5750);
    expect(worthAhead(asOf(raised, "2026-12-31"), 5, 7, "2026-12-31").saving.income).toBe(9000);
  });

  it("knows the bills by what was paid for them", () => {
    const bills = (d: Dataset) => asOf(d, day).subscriptions.map((s) => [s.amount, s.cycle, s.varies]);
    // the rent and the insurance, typed by hand, and electricity, which is never the same
    expect(bills(ds)).toContainEqual([1650, "monthly", false]);
    expect(bills(ds)).toContainEqual([168, "monthly", false]);
    expect(bills(ds).some(([, , varies]) => varies)).toBe(true);
    // linked to one of the list, whatever the list says now
    const rent = ds.transactions.filter((t) => t.amount === 1650);
    const linked = { ...ds, subscriptions: [], transactions: ds.transactions.map((t) => (rent.includes(t) ? { ...t, billId: "rent" } : t)) };
    expect(asOf(linked, day).subscriptions.find((s) => s.id === "rent")).toMatchObject({ amount: 1650, cycle: "monthly", billingDay: dayOf(rent[0].date) });
    // one that stopped being paid half a year before isn't to come again
    const stopped = { ...ds, transactions: ds.transactions.filter((t) => t.amount !== 1650 || t.date < "2026-06-01") };
    expect(bills(stopped)).not.toContainEqual([1650, "monthly", false]);
  });

  it("says about what was said at the time", () => {
    // people made up for it: what the app said that day, and what it says of it half a year later (a bill that's never
    // logged can't be known from what was paid)
    const off: number[] = [];
    for (let i = 0; i < 30; i++) {
      const { writtenBy } = live({ ...anyone(i), logsRent: true }, 800 + i);
      const then = "2026-04-30";
      const said = worthAhead(writtenBy(then), 5, 7, then);
      const now = worthAhead(asOf(writtenBy(lastDayOf(addMonths(monthOf(then), 6))), then), 5, 7, then);
      expect(now.past.map((p) => p.total)).toEqual(said.past.map((p) => p.total));
      if (said.ahead.length) off.push(Math.abs(now.ahead[6].total - said.ahead[6].total) / Math.max(1, said.ahead[6].high - said.ahead[6].low));
    }
    off.sort((a, b) => a - b);
    expect(off[off.length >> 1]).toBeLessThan(0.05);
    expect(off[Math.floor(off.length * 0.9)]).toBeLessThan(0.3);
  });
});
