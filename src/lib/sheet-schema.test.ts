import { describe, expect, it } from "vitest";
import { defaultCategories, defaultSettings } from "./defaults";
import {
  colLetter,
  wholeTab,
  datasetFromRanges,
  datasetToRanges,
  rowToPlan,
  rowToSubscription,
  rowToTransaction,
  rowsToSettings,
  subscriptionToRow,
  TAB_KEYS,
  TABS,
} from "./sheet-schema";
import type { Dataset } from "./types";
import { amountText, dateFromText, localDay, parseAmount, parseRate } from "./utils";

describe("sheet schema", () => {
  it("builds A1 ranges", () => {
    expect(colLetter(1)).toBe("A");
    expect(colLetter(15)).toBe("O");
    expect(colLetter(27)).toBe("AA");
    expect(wholeTab("transactions")).toBe("Transactions!A1:R");
  });

  it("round-trips a whole dataset through sheet rows", () => {
    const data: Omit<Dataset, "meta"> = {
      transactions: [
        {
          id: "t1", date: "2026-09-20", category: "Groceries", subcategory: "Bakery", description: "=SUM(A1)", amount: 12.5,
          payment: "Debit", type: "variable", priority: "essential", merchant: "Cobs", recurring: false, notes: "",
          receiptUrl: "", createdAt: "2026-09-20T10:00:00.000Z", updatedAt: "2026-09-20T10:00:00.000Z",
          group: "g1", billId: "s1", prices: [5.5, 11, -4],
        },
      ],
      categories: defaultCategories("en"),
      budgets: [{ month: "default", category: "Groceries", amount: 500 }],
      incomes: [{ month: "default", gross: 6000, net: 4800, note: "" }],
      subscriptions: [
        { id: "s1", name: "Spotify", category: "Subscriptions", amount: 11.99, cycle: "monthly", billingDay: 5, payment: "Credit", status: "active", trialEnd: "", priority: "important", notes: "", nextCharge: "2026-10-05", kind: "subscription", subcategory: "Music streaming", merchant: "Spotify AB", varies: true },
      ],
      accounts: [
        { id: "a1", name: "HISA", institution: "Neo Financial", type: "savings", color: "#199e70", archived: false, notes: "", depreciation: 0, hadBefore: true },
        { id: "a2", name: "Visa", institution: "Scotiabank", type: "lineOfCredit", color: "#e0707a", archived: true, notes: "closed", depreciation: 0, hadBefore: false },
      ],
      balances: [
        { accountId: "a1", date: "2026-08-01", balance: 4200.5 },
        { accountId: "a2", date: "2026-09-01", balance: 310 },
      ],
      goals: [
        {
          id: "g1", name: "Car", icon: "Car", color: "#3987e5", target: 18000, targetDate: "2027-12-01", accountIds: ["a1", "a2"], saved: 0,
          monthlyContribution: 500, annualReturn: 3.5, status: "active", order: 0, notes: "", createdAt: "2026-09-26T00:00:00.000Z",
          startMonth: "2027-01", afterGoalId: "g0", pausedMonths: [7, 12],
        },
        {
          id: "g2", name: "Trip", icon: "Plane", color: "#d9b45f", target: 3500, targetDate: "", accountIds: [], saved: 1200,
          monthlyContribution: 150, annualReturn: 0, status: "paused", order: 1, notes: "Brazil", createdAt: "", startMonth: "", afterGoalId: "", pausedMonths: [],
        },
      ],
      plans: [
        {
          id: "p1", kind: "mortgage", name: "Our home", category: "Housing", subcategory: "Mortgage", merchant: "RBC", payment: "Debit", price: 480000,
          downPayment: 96000, rate: 4.89, count: 300, amortization: "sac", firstDate: "2026-11-01", extras: [{ from: "2027-01", amount: 300 }],
          prepayments: [{ month: "2027-10", amount: 10000, mode: "shorten" }, { month: "2028-10", amount: 5000.5, mode: "lower" }], accountId: "a2",
          rateChanges: [{ from: "2031-11", rate: 4.29, keep: "end" }, { from: "2036-11", rate: 3.9, keep: "payment" }],
          countAsDebt: true, status: "active", notes: "", createdAt: "2026-10-10T00:00:00.000Z", endedOn: "",
        },
        {
          id: "p2", kind: "installments", name: "MacBook Air", category: "Shopping", subcategory: "", merchant: "Apple", payment: "Credit", price: 1299.99,
          downPayment: 0, rate: 0, count: 12, amortization: "price", firstDate: "2026-10-10", extras: [], prepayments: [], rateChanges: [], accountId: "",
          countAsDebt: false, status: "cancelled", notes: "refunded", createdAt: "2026-10-10T00:00:00.000Z", endedOn: "2026-12-05",
        },
      ],
      // camelCase kinds come back spelled the same (they used to read back as "other")
      moneyIn: [
        { id: "m2", date: "2026-12-14", amount: 200, kind: "gift", from: "Grandma", description: "Christmas gift", notes: "", createdAt: "2026-12-14T10:00:00.000Z", updatedAt: "2026-12-14T10:00:00.000Z", goes: [] },
        { id: "m1", date: "2026-11-30", amount: 450.75, kind: "sideJob", from: "", description: "Logo design", notes: "paid by e-transfer", createdAt: "2026-11-30T10:00:00.000Z", updatedAt: "2026-11-30T10:00:00.000Z", goes: [{ category: "Leisure | fun: 50%", amount: 100.5 }, { category: "", amount: 49.5 }] },
      ],
      settings: { ...defaultSettings("en"), reserve: 15000, checkInDay: 5, tourSeen: 1, paymentStyles: { Credit: { icon: "Gift", color: "#d55181" } } },
    };
    const back = datasetFromRanges(datasetToRanges(data), "en");
    expect(back).toEqual(data);
  });

  it("tolerates hand-edited cells (serial dates, comma decimals, missing enums)", () => {
    const t = rowToTransaction(["x", 46265, "Food", "", "", "31,90", "", "", "Supérfluo"]);
    expect(t?.date).toBe("2026-08-31");
    expect(t?.amount).toBe(31.9);
    expect(t?.type).toBe("variable");
    expect(t?.priority).toBe("important");
    expect(rowToTransaction(["", "2026-01-01"])).toBeNull();
  });

  it("parses settings with defaults for missing keys", () => {
    const s = rowsToSettings([["currency", "BRL"], ["warnAt", 2], ["paymentMethods", "Pix|Cartão"]], "pt");
    expect(s.currency).toBe("BRL");
    expect(s.warnAt).toBe(0.85);
    expect(s.paymentMethods).toEqual(["Pix", "Cartão"]);
    expect(s.locale).toBe("pt");
    expect(s.paymentStyles).toEqual({});
    const styled = rowsToSettings([["paymentStyles", JSON.stringify({ Pix: { icon: "QrCode", color: "#199e70" } })]], "pt");
    expect(styled.paymentStyles).toEqual({ Pix: { icon: "QrCode", color: "#199e70" } });
  });

  it("reads a recurring payment's priority, and gives one to rows from before (their old rating, or their logged payments)", () => {
    const row = (id: string, worth: string, priority = "") => [id, "Gym", "Health", 50, "monthly", 1, "", "active", "", worth, "", "", "subscription", "", "", priority];
    const ranges = Object.fromEntries(TAB_KEYS.map((k) => [k, []])) as unknown as Parameters<typeof datasetFromRanges>[0];
    ranges.subscriptions = [row("a", "no"), row("b", "yes"), row("c", "yes", "essential")];
    ranges.transactions = [["t1", "2026-09-01", "Health", "", "Gym", 50, "", "fixed", "important", "", true, "", "", "", "", "", "b"]];
    expect(datasetFromRanges(ranges, "en").subscriptions.map((s) => [s.id, s.priority])).toEqual([
      ["a", "superfluous"],
      ["b", "important"],
      ["c", "essential"],
    ]);
    // written back: the old column emptied, the priority in its own
    const back = subscriptionToRow(datasetFromRanges(ranges, "en").subscriptions[0]);
    expect([back[9], back[15]]).toEqual(["", "superfluous"]);
  });

  it("tells bills from subscriptions on rows saved before the kind column", () => {
    expect(rowToSubscription(["s1", "Netflix", "Subscriptions", 18.99, "monthly", 5])?.kind).toBe("subscription");
    expect(rowToSubscription(["s2", "Rent", "Housing", 1650, "monthly", 1])?.kind).toBe("bill");
    expect(rowToSubscription(["s3", "Gym", "Health", 50, "monthly", 1, "", "active", "", "yes", "", "", "subscription"])?.kind).toBe("subscription");
  });

  it("parses human-typed amounts", () => {
    expect(parseAmount("31,90")).toBe(31.9);
    expect(parseAmount("$1,234.50")).toBe(1234.5);
    expect(parseAmount("1.234,50")).toBe(1234.5);
    expect(parseAmount("1,234")).toBe(1234);
    expect(parseAmount("-12,5")).toBe(-12.5);
    expect(parseAmount("abc")).toBe(0);
  });

  it("takes three digits after a sign as thousands, whichever way they're written", () => {
    for (const s of ["1.500", "1,500", "R$ 1.500", "1.500,00", "1,500.00", "1 500,00"]) expect(parseAmount(s), s).toBe(1500);
    for (const s of ["1.234.567", "1,234,567", "1.234.567,00"]) expect(parseAmount(s), s).toBe(1234567);
    expect(parseAmount("-1.500")).toBe(-1500);
    // not thousands: there's nothing before them, or too much
    expect([parseAmount("0.125"), parseAmount("0,125"), parseAmount("1234.567")]).toEqual([0.125, 0.125, 1234.567]);
    expect([parseAmount("1.50"), parseAmount("1,5"), parseAmount(".5"), parseAmount("12.")]).toEqual([1.5, 1.5, 0.5, 12]);
  });

  it("reads a rate with as many decimals as it has", () => {
    expect([parseRate("4,125"), parseRate("4.125"), parseRate("5"), parseRate(4.89), parseRate("-2,5"), parseRate("")]).toEqual([4.125, 4.125, 5, 4.89, -2.5, 0]);
    const loan = { rate: "4,125", rateChanges: "2031-11:5.125:keep", price: "350.000" };
    const row = TABS.plans.headers.map((h) => ({ id: "p", kind: "mortgage", name: "Home", firstDate: "2026-11-01", ...loan })[h as string] ?? "");
    expect(rowToPlan(row)).toMatchObject({ rate: 4.125, price: 350000, rateChanges: [{ from: "2031-11", rate: 5.125 }] });
  });

  it("fills a field in with what it reads back", () => {
    // a third decimal, from a sheet edited by hand, would be thousands
    for (const n of [12.345, 1234.5, 0.1 + 0.2, 1500, 1234567.891]) expect(parseAmount(amountText(n))).toBeCloseTo(n, 1);
  });

  it("reads dates typed by hand", () => {
    for (const s of ["2026-12-31", "2026/12/31", "31/12/2026", "31.12.2026", "31-12-2026", "12/31/2026", " 2026-12-31T10:00:00Z "]) expect(dateFromText(s), s).toBe("2026-12-31");
    expect(dateFromText("5/3/2026")).toBe("2026-03-05");
    for (const s of ["", "last Friday", "31/02/2026", "2026-13-01", "31/12", "2026-12-311"]) expect(dateFromText(s), s).toBe("");
    expect(rowToTransaction(["x", "31/12/2026", "Food"])?.date).toBe("2026-12-31");
    expect(rowToTransaction(["x", "last Friday", "Food"])).toBeNull();
    // a number nobody meant as a date
    expect(rowToTransaction(["x", 20261231, "Food"])).toBeNull();
  });

  it("knows the day of a timestamp where the user is", () => {
    const evening = new Date(2026, 11, 29, 21, 30);
    expect(localDay(evening.toISOString())).toBe("2026-12-29");
    expect([localDay("2026-12-29"), localDay("")]).toEqual(["2026-12-29", ""]);
  });
});
