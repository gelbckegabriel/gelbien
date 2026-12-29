import { describe, expect, it } from "vitest";
import { balancesOf, checkInBefore, checkInRows, checkInWorth, paceOf, yearOf } from "./check-in";
import { netWorth } from "./goals";
import { installmentTransactions } from "./plans";
import type { Account, BalanceSnapshot, Dataset, Plan, Transaction } from "./types";

const acct = (id: string, type: Account["type"] = "savings", patch: Partial<Account> = {}): Account => ({ id, name: id, institution: "", type, color: "#000", archived: false, notes: "", depreciation: 0, hadBefore: false, ...patch });
const bal = (accountId: string, date: string, balance: number): BalanceSnapshot => ({ accountId, date, balance });
const plan = (patch: Partial<Plan>): Plan => ({
  id: "p",
  kind: "carLoan",
  name: "Car loan",
  category: "Transportation",
  subcategory: "",
  merchant: "",
  payment: "Debit",
  price: 1200,
  downPayment: 0,
  rate: 0,
  count: 12,
  amortization: "price",
  firstDate: "2026-01-15",
  extras: [],
  prepayments: [],
  rateChanges: [],
  accountId: "",
  countAsDebt: true,
  status: "active",
  notes: "",
  createdAt: "",
  endedOn: "",
  ...patch,
});

const part: Omit<Transaction, "id" | "date" | "amount" | "description" | "billId" | "group" | "prices"> = {
  category: "Shopping", subcategory: "", payment: "Credit", type: "variable", priority: "important", merchant: "", recurring: false,
  notes: "", receiptUrl: "", createdAt: "", updatedAt: "",
};

const DAY = "2026-12-27";
const base: Pick<Dataset, "accounts" | "balances" | "plans" | "transactions"> = {
  accounts: [acct("car", "property", { depreciation: 15 }), acct("savings"), acct("visa", "credit"), acct("old", "savings", { archived: true }), acct("new")],
  balances: [bal("savings", "2026-10-01", 900), bal("savings", "2026-11-01", 1000), bal("visa", "2026-11-01", 500), bal("car", "2026-11-01", 20000), bal("old", "2026-11-01", 7)],
  plans: [],
  transactions: [],
};
const by = (rows: ReturnType<typeof checkInRows>, id: string) => rows.find((r) => r.account.id === id)!;

describe("the lines of a check-in", () => {
  it("puts the ones to type first, and leaves closed accounts out", () => {
    expect(checkInRows(base, DAY, {}, DAY).map((r) => [r.account.id, r.state])).toEqual([
      ["savings", "needs"],
      ["visa", "needs"],
      ["new", "needs"],
      ["car", "estimated"],
    ]);
  });

  it("starts from the last balance, and says how much it moved once typed", () => {
    expect(by(checkInRows(base, DAY, {}, DAY), "savings")).toMatchObject({ balance: 1000, change: 0, state: "needs" });
    expect(by(checkInRows(base, DAY, { savings: "1,250.50" }, DAY), "savings")).toMatchObject({ balance: 1250.5, change: 250.5, state: "typed" });
    expect(by(checkInRows(base, DAY, { savings: "1000" }, DAY), "savings")).toMatchObject({ balance: 1000, change: 0, state: "same" });
    expect(by(checkInRows(base, DAY, { new: "80" }, DAY), "new")).toMatchObject({ last: null, balance: 80, change: null, state: "typed" });
  });

  it("goes back to the last one when what was typed is emptied", () => {
    for (const text of ["", " ", "-", "."]) expect(by(checkInRows(base, DAY, { savings: text }, DAY), "savings")).toMatchObject({ balance: 1000, state: "needs" });
    expect(by(checkInRows(base, DAY, { savings: "0" }, DAY), "savings")).toMatchObject({ balance: 0, change: -1000, state: "typed" });
  });

  it("reads what's owed with or without a minus", () => {
    expect(by(checkInRows(base, DAY, { visa: "-431.77" }, DAY), "visa")).toMatchObject({ balance: 431.77, change: -68.23 });
    const minus = { ...base, balances: [bal("visa", "2026-11-01", -500)] };
    expect(by(checkInRows(minus, DAY, {}, DAY), "visa")).toMatchObject({ balance: 500, change: 0 });
    // money in the bank can be below zero
    expect(by(checkInRows(base, DAY, { savings: "-20" }, DAY), "savings")).toMatchObject({ balance: -20 });
  });

  it("estimates a car from what it loses, and it can be the same as last time", () => {
    const car = by(checkInRows(base, DAY, {}, DAY), "car");
    expect(car.balance).toBeLessThan(20000);
    expect(car.balance).toBeGreaterThan(19000);
    expect(by(checkInRows(base, DAY, { car: "20000" }, DAY), "car")).toMatchObject({ balance: 20000, state: "same" });
  });

  it("estimates a loan from its plan, unless it was typed this month", () => {
    const loan = { ...base, accounts: [acct("loan", "loan")], plans: [plan({ accountId: "loan" })], balances: [bal("loan", "2026-11-01", 555)] };
    const row = by(checkInRows(loan, DAY, {}, DAY), "loan");
    expect(row.state).toBe("estimated");
    expect(row.estimate?.plan?.id).toBe("p");
    expect(by(checkInRows({ ...loan, balances: [bal("loan", "2026-12-02", 555)] }, DAY, {}, DAY), "loan")).toMatchObject({ estimate: null, balance: 555, state: "needs" });
    expect(by(checkInRows({ ...loan, plans: [plan({ accountId: "loan", status: "cancelled" })] }, DAY, {}, DAY), "loan").estimate).toBeNull();
  });

  it("goes by the day it's for: what came after isn't the last one", () => {
    const rows = checkInRows(base, "2026-10-15", {}, DAY);
    expect(by(rows, "savings")).toMatchObject({ balance: 900 });
    expect(by(rows, "visa")).toMatchObject({ last: null, balance: null });
    expect(checkInBefore(base.balances, DAY)).toBe("2026-11-01");
    expect(checkInBefore(base.balances, "2026-11-01")).toBe("2026-10-01");
    expect(checkInBefore(base.balances, "2026-10-01")).toBeNull();
  });

  it("has nothing left to ask on the day it was done", () => {
    const done = { ...base, balances: [...base.balances, bal("savings", DAY, 1100)] };
    expect(by(checkInRows(done, DAY, {}, DAY), "savings")).toMatchObject({ balance: 1100, state: "same" });
  });
});

describe("what a check-in does", () => {
  it("saves every account that has a balance", () => {
    expect(balancesOf(checkInRows({ ...base, accounts: base.accounts.slice(1) }, DAY, { savings: "1200" }, DAY), DAY)).toEqual([bal("savings", DAY, 1200), bal("visa", DAY, 500)]);
  });

  it("moves the net worth by what was typed, with installments still to pay on both sides", () => {
    let n = 0;
    const phone = plan({ id: "phone", kind: "installments", firstDate: "2026-11-05", count: 10, price: 1000 });
    const ds = { ...base, accounts: [acct("savings"), acct("visa", "credit")], plans: [phone], transactions: installmentTransactions(phone, part, () => `t${n++}`) };
    const rows = checkInRows(ds, DAY, { savings: "1200", visa: "450" }, DAY);
    const { before, after } = checkInWorth(ds, rows, DAY);
    expect(after - before).toBeCloseTo(200 + 50, 2);
    // 8 of 10 still to pay
    expect(after).toBe(1200 - 450 - 800);
    // and it's what the app says once it's saved
    expect(netWorth({ ...ds, balances: [...ds.balances, ...balancesOf(rows, DAY)] }, DAY).total).toBe(after);
  });

  it("replaces a check-in of the same day", () => {
    const done = { ...base, accounts: [acct("savings")], balances: [bal("savings", DAY, 1100)] };
    expect(checkInWorth(done, checkInRows(done, DAY, { savings: "1000" }, DAY), DAY)).toEqual({ before: 1100, after: 1000 });
  });
});

describe("an account's year", () => {
  const row = (balances: BalanceSnapshot[], typed = {}) => by(checkInRows({ ...base, accounts: [acct("savings")], balances }, DAY, typed, DAY), "savings");

  it("ends with this check-in, and starts a year before", () => {
    const list = [bal("savings", "2025-10-01", 1), bal("savings", "2026-11-01", 1000), bal("savings", "2026-01-01", 400), bal("visa", "2026-11-01", 9)];
    expect(yearOf(row(list, { savings: "1100" }), list, DAY)).toEqual([
      { date: "2026-01-01", balance: 400 },
      { date: "2026-11-01", balance: 1000 },
      { date: DAY, balance: 1100 },
    ]);
  });

  it("keeps the one before, however old, and has nothing before a first one", () => {
    const old = [bal("savings", "2024-05-01", 300)];
    expect(yearOf(row(old), old, DAY)).toHaveLength(2);
    expect(yearOf(row([]), [], DAY)).toEqual([]);
    expect(yearOf(row([], { savings: "5" }), [], DAY)).toEqual([{ date: DAY, balance: 5 }]);
  });

  it("says how much it moves a month lately, over six months at most", () => {
    const p = (date: string, balance: number) => ({ date, balance });
    expect(paceOf([p("2026-01-01", 0), p("2026-06-01", 1000), p("2026-12-27", 1600)])).toBe(100);
    expect(paceOf([p("2026-02-01", 0), p("2026-12-27", 1000)])).toBeNull();
    expect(paceOf([p("2026-11-01", 0), p("2026-12-27", 100)])).toBeNull();
    expect(paceOf([p("2026-10-01", 0), p("2026-12-27", 100)])).toBe(50);
  });
});
