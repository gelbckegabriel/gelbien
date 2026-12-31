import { describe, expect, it } from "vitest";
import { buildDemoDataset } from "./demo";
import { netWorth, netWorthSeries } from "./goals";
import { anyone, chance, live, PLAIN_LIFE, type Life } from "./made-up-lives";
import type { Account, Dataset, IncomeLine, Plan, Subscription, Transaction } from "./types";
import { addDays, addMonths, daysInMonth, monthOf, monthRange, round2, sum } from "./utils";
import { unloggedLately, worthAhead } from "./worth-ahead";

const today = "2026-12-01";
const demo = buildDemoDataset("en", "2026-12-16");
const months = monthRange("2026-12", 7); // June to December
const tx = (date: string, amount: number, more: Partial<Transaction> = {}): Transaction => ({ ...demo.transactions[0], id: `${date} ${amount} ${more.billId ?? ""}`, date, amount, category: "Groceries", subcategory: "", merchant: "", description: "", type: "variable", billId: "", recurring: false, group: "", prices: [], ...more });
const account = (id: string, more: Partial<Account> = {}): Account => ({ id, name: id, institution: "", type: "savings", color: "#000", archived: false, notes: "", depreciation: 0, hadBefore: false, ...more });
const income = (month: string, net: number): IncomeLine => ({ month, gross: 0, net, note: "" });
const bill = (more: Partial<Subscription>): Subscription => ({ ...demo.subscriptions[0], id: "bill", name: "Insurance", amount: 700, cycle: "annual", billingDay: null, nextCharge: "2027-03-12", status: "active", varies: false, ...more });
const plan = (more: Partial<Plan>): Plan => ({ ...demo.plans[0], id: "p", kind: "installments", name: "Sofa", status: "active", endedOn: "", accountId: "", countAsDebt: true, rate: 0, price: 900, downPayment: 0, extras: [], prepayments: [], rateChanges: [], createdAt: "2026-05-01T12:00:00Z", ...more });
/** a bit every day, `spent` a month */
const everyDay = (spent: number, from = "2026-06-01", to = "2026-11-30") => {
  const out: Transaction[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(tx(d, round2(spent / daysInMonth(monthOf(d)))));
  return out;
};
/** $5,000 comes in and $4,000 goes out every month, and the account is `grew` higher at every check-in, on the 1st */
const steady = (grew = 1000, more: Partial<Dataset> = {}): Dataset => ({
  ...demo,
  incomes: [income("default", 5000)],
  transactions: everyDay(4000),
  budgets: [],
  subscriptions: [],
  plans: [],
  moneyIn: [],
  goals: [],
  accounts: [account("bank")],
  balances: months.map((m, i) => ({ accountId: "bank", date: `${m}-01`, balance: 10000 + grew * i })),
  ...more,
});
/** how much it grows each month ahead, to the nearest ten */
const steps = (ds: Dataset, ahead = 7, on = today) => {
  const { past, ahead: next } = worthAhead(ds, 5, ahead, on);
  return next.map((m, i) => Math.round((m.total - (i ? next[i - 1].total : past[past.length - 1].total)) / 10) * 10);
};
const near = (got: number[], wanted: number[], off = 60) => {
  expect(got.length).toBe(wanted.length);
  got.forEach((n, i) => expect(Math.abs(n - wanted[i]), `${got} instead of ${wanted}`).toBeLessThanOrEqual(off));
};

describe("the months ahead", () => {
  it("goes on by what's usually saved", () => {
    const { past, ahead, moves, saving, waits, since } = worthAhead(steady(), 5, 7, today);
    expect(past.map((m) => m.total)).toEqual([11000, 12000, 13000, 14000, 15000, 16000]);
    expect(ahead.map((m) => m.month)).toEqual(monthRange("2027-07", 7));
    near(steps(steady()), [1000, 1000, 1000, 1000, 1000, 1000, 1000], 40);
    near([moves.saved, moves.unlogged, moves.total, saving.income, saving.everyday], [1000, 0, 1000, 5000, 4000]);
    expect([moves.owed, moves.lost, saving.side, saving.committed, waits, since]).toEqual([0, 0, 0, 0, null, null]);
  });

  it("knows a raise and a yearly bill before they come, and a bill that's new or gone", () => {
    const base = steps(steady());
    // what's paid in a month is had by the next check-in (all but the 1st's share of it, as those are made that day)
    near(steps(steady(1000, { incomes: [income("default", 5000), income("2027-03+", 5600)] })).map((n, i) => n - base[i]), [0, 0, 0, 600, 600, 600, 600], 25);
    near(steps(steady(1000, { subscriptions: [bill({})] })).map((n, i) => n - base[i]), [0, 0, 0, -700, 0, 0, 0], 10);
    const gym = bill({ id: "gym", name: "Gym", cycle: "monthly", billingDay: 20, nextCharge: "" });
    const paid = months.slice(0, -1).map((m) => tx(`${m}-20`, 700, { billId: "gym" }));
    const with_ = steady(300, { subscriptions: [gym], transactions: [...everyDay(4000), ...paid] });
    near(steps(with_).map((n, i) => n - base[i]), Array(7).fill(-700), 20);
    near(steps({ ...with_, subscriptions: [{ ...gym, status: "cancelled" }] }).map((n, i) => n - base[i]), Array(7).fill(0), 20);
  });

  it("goes by the pay each month had, a one-off month too", () => {
    // a salary that went up in October, said from then on: nothing's missing in what came in
    const raised = steady(0, { incomes: [income("default", 5000), income("2026-10+", 6000)], balances: months.map((m, i) => ({ accountId: "bank", date: `${m}-01`, balance: 10000 + 1000 * i + 1000 * Math.max(0, i - 4) })) });
    expect(Math.abs(unloggedLately(raised, today)!.monthly)).toBeLessThan(30);
    near(steps(raised), Array(7).fill(2000), 40);
    // for October only (a bonus), the next ones are as they were
    near(steps({ ...raised, incomes: [income("default", 5000), income("2026-10", 6000)] }).slice(1), Array(6).fill(1000), 200);
    // one that was never said shows in the check-ins, and counts in part
    const { unlogged, moves } = worthAhead({ ...raised, incomes: [income("default", 5000)] }, 5, 7, today);
    expect(unlogged!.monthly).toBeGreaterThan(150);
    expect(moves.unlogged).toBeGreaterThan(150);
  });

  it("starts from the last check-in, with what's written down since", () => {
    const on = "2026-12-20";
    // nothing out of the usual since the 1st, or $900 more than that
    const usual = steady(1000, { transactions: everyDay(4000, "2026-06-01", on) });
    near(steps(usual, 3, on), [1000, 1000, 1000], 40);
    const more = steady(1000, { transactions: [...everyDay(4000, "2026-06-01", on), tx("2026-12-10", 900)] });
    expect(steps(usual, 1, on)[0] - steps(more, 1, on)[0]).toBe(900);
    // the last one was in October: two months more to catch up with
    const skipped = { ...usual, balances: usual.balances.filter((b) => b.date <= "2026-10-01") };
    near(steps(skipped, 3, on), [3000, 1000, 1000], 110);
    expect(worthAhead(skipped, 5, 3, on).since).toBe("2026-10-01");
  });

  it("doesn't take the days nobody wrote down for days with nothing spent", () => {
    // on the 20th, with the last expense on the 2nd
    const behind = steady(1000, { transactions: everyDay(4000, "2026-06-01", "2026-12-02") });
    near(steps(behind, 3, "2026-12-20"), [1000, 1000, 1000], 60);
    // and with none since the middle of October
    near(steps(steady(1000, { transactions: everyDay(4000, "2026-06-01", "2026-10-15") }), 3), [1000, 1000, 1000], 420);
  });

  it("counts what comes now and then over the years, not as every month's", () => {
    const year = everyDay(3000, "2025-01-01", "2026-11-30");
    const saving = (transactions: Transaction[]) => worthAhead(steady(1000, { transactions }), 5, 7, today).saving.everyday;
    // a transmission in October: a twenty-third of it a month, not a sixth
    expect(saving([...year, tx("2026-10-08", 4600)]) - saving(year)).toBeCloseTo(200, 0);
    // groceries that went up in September: most of it already
    const more = saving([...year, ...everyDay(600, "2026-09-01", "2026-11-30")]) - saving(year);
    expect(more).toBeGreaterThan(250);
    expect(more).toBeLessThan(600);
  });

  it("isn't bent by installments ending: they're owed from the day of the purchase", () => {
    const sofa = plan({ count: 9, price: 900, firstDate: "2026-06-20" });
    const parts = Array.from({ length: 9 }, (_, i) => tx(`${addMonths("2026-06", i)}-20`, 100, { billId: "p", type: "fixed" }));
    const all = steady(1000, { plans: [sofa], transactions: [...everyDay(3900), ...parts] });
    near(steps(all), Array(7).fill(1100), 40);
    expect(worthAhead(all, 5, 7, today).ends.map((e) => [e.month, e.plan.name, e.monthly])).toEqual([["2027-02", "Sofa", 100]]);
    expect(worthAhead(all, 5, 7, today).buys).toBe(0);
    // the card's own balance has it already: then its end is what's saved from there on
    near(steps({ ...all, plans: [{ ...sofa, countAsDebt: false }] }).map((n, i) => n - steps(all)[i]), [-100, -100, -100, 0, 0, 0, 0], 10);
    // bought again and again, it goes on
    const again = worthAhead({ ...all, plans: [sofa, plan({ id: "q", name: "Phone", price: 1500, count: 12, firstDate: "2026-09-10", createdAt: "2026-09-10T12:00:00Z" })] }, 5, 7, today);
    expect(again.buys).toBe(400);
  });

  it("counts a side job, not a gift, and a loan without its plan as it went down", () => {
    const gift = { ...demo.moneyIn[0], id: "g", date: "2026-10-05", amount: 900 };
    expect(worthAhead(steady(1000, { moneyIn: [gift] }), 5, 7, today).saving.side).toBe(0);
    expect(worthAhead(steady(1000, { moneyIn: months.slice(0, -1).map((m) => ({ ...gift, id: m, date: `${m}-05`, amount: 300 })) }), 5, 7, today).saving.side).toBe(300);
    const debt = { accounts: [account("bank"), account("loan", { type: "loan" })], balances: [...steady().balances, ...months.map((m, i) => ({ accountId: "loan", date: `${m}-01`, balance: 5000 - 400 * i }))] };
    const { moves, ahead } = worthAhead(steady(1000, debt), 5, 12, today);
    expect(moves.owed).toBeGreaterThan(200);
    // it's paid off before the year ends, and isn't paid beyond that
    expect(ahead[11].total - ahead[10].total).toBeLessThan(1200);
  });

  it("says what it waits for, and shows the past there is", () => {
    expect(worthAhead(steady(1000, { incomes: [] }), 5, 7, today)).toMatchObject({ ahead: [], waits: "income" });
    expect(worthAhead(steady(1000, { transactions: everyDay(4000, "2026-11-26", "2026-12-01") }), 5, 7, today)).toMatchObject({ ahead: [], waits: "days" });
    expect(worthAhead(steady(1000, { balances: [], accounts: [] }), 5, 7, today)).toMatchObject({ past: [], ahead: [], waits: null });
    const { past, ahead } = worthAhead(steady(1000, { balances: [{ accountId: "bank", date: "2026-11-20", balance: 500 }] }), 5, 3, today);
    expect([past.map((m) => m.total), ahead.length]).toEqual([[500, 500], 3]);
  });

  it("adds up, in the demo too", () => {
    for (const day of ["2026-12-16", "2026-12-31", "2027-01-01"]) {
      const ds = buildDemoDataset("en", day);
      const { past, ahead, moves, saving } = worthAhead(ds, 5, 7, day);
      expect(past.slice(0, -1)).toEqual(netWorthSeries(ds, monthOf(day), 6).slice(0, -1));
      expect(past[5].total).toBe(netWorth(ds, day).total);
      expect(round2(moves.saved + moves.owed + moves.lost + moves.unlogged)).toBe(moves.total);
      expect(round2(saving.income + saving.side - saving.everyday - saving.committed)).toBe(moves.saved);
      // no month stands out for no reason: only the first, with what happened since the last check-in
      const grows = ahead.slice(1).map((m, i) => m.total - ahead[i].total);
      expect(Math.max(...grows) - Math.min(...grows)).toBeLessThan(500);
      expect(ahead.every((m, i) => m.low < m.total && m.total < m.high && (!i || m.high - m.low > ahead[i - 1].high - ahead[i - 1].low))).toBe(true);
    }
  });
});

describe("what isn't in the expenses", () => {
  it("is what the accounts fell short of, or did better by: most of it, with half a year to go by", () => {
    const short = unloggedLately(steady(400), today)!;
    expect(short).toMatchObject({ from: "2026-06-01", to: today, moved: 2400 });
    expect(short.expected).toBeGreaterThan(5900);
    expect(short.monthly).toBeLessThan(-380);
    expect(short.monthly).toBeGreaterThan(-600);
    expect(unloggedLately(steady(1300), today)!.monthly).toBeGreaterThan(180);
  });

  it("isn't an account, a loan or a car that was only added later", () => {
    for (const [more, balance] of [[{}, 15000], [{ hadBefore: true }, 15000], [{ type: "loan" }, 20000], [{ type: "property" }, 26000]] as [Partial<Account>, number][]) {
      const ds = steady();
      const late = { ...ds, accounts: [...ds.accounts, account("late", more)], balances: [...ds.balances, ...["2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"].map((date) => ({ accountId: "late", date, balance }))] };
      expect(unloggedLately(late, today)!.from).toBe("2026-09-01");
      expect(Math.abs(unloggedLately(late, today)!.monthly)).toBeLessThan(40);
      near(steps(late), Array(7).fill(1000), 80);
    }
  });

  it("isn't a bill nobody logged, nor what was paid on a loan from savings", () => {
    const rent = bill({ id: "rent", name: "Rent", amount: 600, cycle: "monthly", billingDay: 5, nextCharge: "" });
    const ds = steady(400, { subscriptions: [rent] });
    expect(Math.abs(unloggedLately(ds, today)!.monthly)).toBeLessThan(20);
    near(steps(ds), Array(7).fill(400), 40);
    const loan = plan({ kind: "carLoan", count: 60, price: 0, firstDate: "2027-06-15", prepayments: [{ month: "2026-10", amount: 3000, mode: "shorten" }], createdAt: "2026-01-01T12:00:00Z" });
    const paid = { ...steady(), plans: [loan], balances: steady().balances.map((b) => (b.date >= "2026-11-01" ? { ...b, balance: b.balance - 3000 } : b)) };
    expect(Math.abs(unloggedLately(paid, today)!.monthly)).toBeLessThan(20);
  });

  it("needs two months between check-ins, and an income", () => {
    expect(unloggedLately(steady(400, { balances: steady(400).balances.slice(-2) }), today)).toBeNull();
    expect(unloggedLately(steady(400, { incomes: [] }), today)).toBeNull();
  });
});

/** The forecast against what then happened to people made up for it */
describe("does it come true", () => {
  const middle = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];
  const tried = (lives: Life[], days: string[]) => {
    const off = Array.from({ length: 7 }, (): number[] => []);
    const wide = Array.from({ length: 7 }, (): number[] => []);
    const inside = Array<number>(7).fill(0);
    lives.forEach((life, i) => {
      const { writtenBy, hadIn } = live(life, 500 + i);
      for (const day of days)
        worthAhead(writtenBy(day), 5, 7, day).ahead.forEach((m, k) => {
          const had = hadIn(m.month, day);
          off[k].push(m.total - had);
          wide[k].push((m.high - m.low) / life.net);
          if (had >= m.low && had <= m.high) inside[k]++;
        });
    });
    return { share: inside.map((n, k) => n / off[k].length), leans: middle(off[6]), misses: off.map((list) => middle(list.map(Math.abs))), wide: wide.map((list) => sum(list, (n) => n) / list.length) };
  };

  /**
   * Someone who knew everything about them but what's still up to chance would be in a range as wide some 90, 75 and 80
   * times in 100, one, three and seven months ahead: it can't be all of the time without a range too wide to say anything.
   */
  it("is in the likely range some seven times in ten, without it being a wide one", { timeout: 30000 }, () => {
    const { share, leans, misses, wide } = tried(Array.from({ length: 80 }, (_, i) => anyone(i)), ["2025-11-16", "2026-03-31", "2026-09-20"]);
    expect(share[0]).toBeGreaterThan(0.65);
    expect(share[2]).toBeGreaterThan(0.6);
    expect(share[6]).toBeGreaterThan(0.6);
    // in months of pay
    expect(wide[0]).toBeLessThan(0.6);
    expect(wide[2]).toBeLessThan(1.4);
    expect(wide[6]).toBeLessThan(2.65);
    // they take home some $5,700 a month
    expect(misses[0]).toBeLessThan(850);
    expect(misses[6]).toBeLessThan(5000);
    expect(Math.abs(leans)).toBeLessThan(1500);
  });

  it.each([
    ["nothing special", {}],
    ["paid every two weeks", { biweekly: true }],
    ["paid every two weeks, and says when", { biweekly: true, saysPayday: true }],
    ["a tenth never logged", { logged: 0.9 }],
    ["rent never logged", { logsRent: false }],
    ["pay that's never the same", { patchy: 0.25 }],
    ["investments", { invest: 400, invested: 60000, swing: 0.03 }],
    ["writes it down ten days late", { behind: 10 }],
    ["writes it down a month late", { behind: 35 }],
    ["a repair now and then", { trouble: 0.05 }],
    ["a car and its loan", { car: true, spend: 2100 }],
    ["a yearly bill", { yearlyBill: 1400 }],
    ["side jobs", { sideJobs: 1 }],
    ["buys in installments", { buys: 0.3 }],
    ["skips check-ins", { skips: 0.35 }],
    ["an old account added later", { late: "account" }],
    ["an old loan added later", { late: "loan" }],
    ["a raise, said", { raise: 0.12 }],
  ] as [string, Partial<Life>][])("doesn't lean to one side: %s", { timeout: 30000 }, (_, more) => {
    const r = chance(3);
    const { leans, share } = tried(Array.from({ length: 24 }, () => ({ ...PLAIN_LIFE, uneven: 0.2 + r() * 0.3, ...more })), ["2026-06-02", "2026-09-20"]);
    expect(Math.abs(leans)).toBeLessThan(2000);
    expect(share[6]).toBeGreaterThan(0.5);
  });
});
