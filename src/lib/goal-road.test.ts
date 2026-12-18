import { describe, expect, it } from "vitest";
import { buildRoad, roadX, spacedYears } from "./goal-road";
import { goalPlanFor } from "./goals";
import type { Account, BalanceSnapshot, Goal } from "./types";

const TODAY = "2026-12-18";
const goal = (patch: Partial<Goal>): Goal => ({
  id: "g", name: "Goal", icon: "Target", color: "#000", target: 10000, targetDate: "", accountIds: [], saved: 0, monthlyContribution: 500, annualReturn: 0,
  status: "active", order: 0, notes: "", createdAt: "2026-01-01T00:00:00.000Z", startMonth: "", afterGoalId: "", pausedMonths: [], ...patch,
});
const road = (goals: Goal[], accounts: Account[] = [], balances: BalanceSnapshot[] = []) => {
  const ds = { goals, accounts, balances };
  return buildRoad(goals.map((g) => ({ goal: g, plan: goalPlanFor(ds, g, TODAY) })), "2026-12");
};

describe("roadX", () => {
  it("runs from 0 today to 1 at the end, nearer months taking more room", () => {
    expect(roadX(0, 84)).toBe(0);
    expect(roadX(84, 84)).toBe(1);
    expect(roadX(21, 84)).toBeCloseTo(0.5);
    expect(roadX(-3, 84)).toBe(0);
    expect(roadX(200, 84)).toBe(1);
  });
});

describe("buildRoad", () => {
  it("goes in from this month, arrives when the plan says, and flags the date wanted", () => {
    const r = road([goal({ id: "a", saved: 1000, monthlyContribution: 1000, targetDate: "2027-12-01" })]);
    expect(r.lanes[0]).toEqual({ id: "a", start: 0, hold: null, eta: 9, deadline: 12 });
  });

  it("starts after a skipped month", () => {
    const r = road([goal({ id: "a", saved: 1200, target: 3500, monthlyContribution: 250, targetDate: "2027-09-01", pausedMonths: [12] })]);
    expect(r.lanes[0]).toMatchObject({ start: 1, hold: "skip", eta: 10, deadline: 9 });
  });

  it("waits for the goal before it, from the month after that one is reached", () => {
    const first = goal({ id: "a", saved: 9000, monthlyContribution: 500 });
    const second = goal({ id: "b", afterGoalId: "a", target: 6000 });
    const r = road([first, second]);
    expect(r.lanes[0]).toMatchObject({ start: 0, eta: 2 });
    expect(r.lanes[1]).toMatchObject({ start: 3, hold: "wait", eta: 14 });
  });

  it("starts in a later month picked for it", () => {
    const r = road([goal({ id: "a", startMonth: "2027-06" })]);
    expect(r.lanes[0]).toMatchObject({ start: 6, hold: "later" });
  });

  it("has nothing ahead for a paused goal, or one waiting for a goal that won't be reached", () => {
    const paused = goal({ id: "p", status: "paused", targetDate: "2027-03-01" });
    const never = goal({ id: "n", monthlyContribution: 0 });
    const behind = goal({ id: "w", afterGoalId: "n" });
    const r = road([paused, never, behind]);
    expect(r.lanes[0]).toEqual({ id: "p", start: null, hold: "paused", eta: null, deadline: 3 });
    expect(r.lanes[1]).toMatchObject({ start: 0, eta: null });
    expect(r.lanes[2]).toMatchObject({ start: null, hold: "wait", eta: null });
  });

  it("counts a date that has passed as today", () => {
    expect(road([goal({ targetDate: "2026-05-01" })]).lanes[0].deadline).toBe(0);
  });

  it("covers two years at least, else to December of the furthest date's year", () => {
    expect(road([goal({ saved: 9500 })]).span).toBe(24);
    const r = road([goal({ target: 60000, monthlyContribution: 600, saved: 5000 })]);
    expect(r.lanes[0].eta).toBe(92);
    expect(r.span).toBe(96);
    expect(r.years[0]).toEqual({ at: 1, year: "2027" });
    expect(r.years[r.years.length - 1]).toEqual({ at: 85, year: "2034" });
  });
});

describe("spacedYears", () => {
  const r = { span: 84, lanes: [], years: [1, 13, 25, 37, 49, 61, 73].map((at, i) => ({ at, year: String(2027 + i) })) };
  it("keeps every year when there's room", () => {
    expect(spacedYears(r, 0.06).map((y) => y.year)).toEqual(["2027", "2028", "2029", "2030", "2031", "2032", "2033"]);
  });
  it("drops years too close to the one before, always labelling the last", () => {
    expect(spacedYears(r, 0.14).map((y) => y.year)).toEqual(["2028", "2029", "2031", "2033"]);
    expect(spacedYears(r, 0.3).map((y) => y.year)).toEqual(["2028", "2033"]);
  });
});
