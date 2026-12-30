import { describe, expect, it } from "vitest";
import { daySpots, labelRoom } from "./day-line";
import { buildDemoDataset } from "./demo";
import { committedBills } from "./bills";
import { summarizeMonth } from "./finance";
import { round2, sum } from "./utils";

const today = "2026-12-16";
const ds = buildDemoDataset("en", today);
const names = (spots: ReturnType<typeof daySpots>) => spots.flatMap((s) => s.ahead.map((x) => `${s.date.slice(5)} ${x.name}`));

describe("the month day by day", () => {
  it("has what went out on each day, bills apart", () => {
    const spots = daySpots(ds, "2026-12", today);
    expect(spots).toHaveLength(31);
    expect(round2(sum(spots, (s) => s.free + s.fixed))).toBe(summarizeMonth(ds, "2026-12", today).total);
    // rent is a bill
    expect(spots[0]).toMatchObject({ date: "2026-12-01", day: 1, free: 0, next: false });
    expect(spots[0].fixed).toBeGreaterThan(1000);
  });

  it("puts the bills to come on their days, and not the ones that are late", () => {
    const spots = daySpots(ds, "2026-12", today);
    expect(spots.slice(0, 15).every((s) => s.ahead.length === 0)).toBe(true);
    const coming = committedBills(ds, "2026-12", today).filter((c) => c.date >= today);
    expect(coming.length).toBeGreaterThan(0);
    expect(round2(sum(spots.flatMap((s) => s.ahead).filter((x) => x.state !== "auto"), (x) => x.amount))).toBe(round2(sum(coming, (c) => c.sub.amount)));
  });

  it("runs into the next month near the end of this one", () => {
    expect(daySpots(ds, "2026-12", "2026-12-24")).toHaveLength(31);
    const late = daySpots(ds, "2026-12", "2026-12-29");
    expect(late).toHaveLength(36);
    expect(late.slice(31).map((s) => [s.date, s.day, s.next])[0]).toEqual(["2027-01-01", 1, true]);
    expect(names(late)).toContain("01-01 Rent");
    // only this month does
    expect(daySpots(ds, "2026-11", "2026-12-29")).toHaveLength(30);
  });

  it("has only what's to come in a month that hasn't started, and nothing to come in one that's over", () => {
    const next = daySpots(ds, "2027-01", today);
    expect(next.every((s) => s.free + s.fixed === 0)).toBe(true);
    expect(names(next)).toContain("01-01 Rent");
    // installments are all logged with their purchase: they're to come all the same
    expect(names(next)).toContain("01-08 Sofa");
    expect(names(daySpots(ds, "2026-11", today))).toEqual([]);
  });

  it("keeps one that was paid ahead on its day", () => {
    const bill = committedBills(ds, "2026-12", today).find((c) => c.date > today && !c.plan)!;
    const paid = { ...ds, transactions: [{ ...ds.transactions[0], id: "early", date: today, amount: bill.sub.amount, category: bill.sub.category, description: bill.sub.name, billId: bill.sub.id, type: "fixed" as const }, ...ds.transactions] };
    expect(daySpots(paid, "2026-12", today).flatMap((s) => s.ahead).find((x) => x.id === bill.sub.id)?.state).toBe("paid");
  });
});

describe("what's written over the bills", () => {
  const at = (...places: number[]) => places.map((p) => ({ at: p, all: 80, amount: 40 }));
  const said = (...args: Parameters<typeof labelRoom>) => labelRoom(...args).map((l) => l.as);
  it("fits what it can, the soonest first", () => {
    expect(said(at(100, 300), 0, 500)).toEqual(["all", "all"]);
    // too near for both names
    expect(said(at(100, 165), 0, 500)).toEqual(["all", "amount"]);
    expect(said(at(100, 130, 220), 0, 500)).toEqual(["all", "none", "all"]);
  });
  it("moves aside a little rather than leave a name out", () => {
    // rent on the 1st: its day is at the card's edge
    expect(labelRoom(at(30), 0, 500)).toEqual([{ as: "all", at: 40 }]);
    expect(labelRoom(at(470), 0, 500)).toEqual([{ as: "all", at: 460 }]);
    expect(labelRoom(at(100, 180), 0, 500)).toEqual([
      { as: "all", at: 100 },
      { as: "all", at: 190 },
    ]);
  });
  it("stays between today and the card's edge", () => {
    expect(said(at(25), 0, 500)).toEqual(["amount"]);
    expect(said(at(485), 0, 500)).toEqual(["amount"]);
    expect(said(at(499), 0, 500)).toEqual(["none"]);
  });
});
