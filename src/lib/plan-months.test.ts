import { describe, expect, it } from "vitest";
import { applyMutationToDataset } from "./data/reducer";
import { buildDemoDataset } from "./demo";
import { budgetStreak, effectiveBudget, effectiveIncome, summarizeMonth } from "./finance";
import { everyMonthFrom, laterPlan, limitsToKeep, replaces, rowsFor } from "./plan-months";
import type { BudgetLine, Dataset } from "./types";

const line = (month: string, amount: number, category = "Groceries"): BudgetLine => ({ month, category, amount });
const counts = (l: BudgetLine) => l.amount > 0;

describe("which plan a month goes by", () => {
  const rows = [line("default", 100), line("2026-10+", 200), line("2027-02+", 300), line("2026-12", 50)];
  const at = (month: string) => rowsFor(rows, month).map((r) => r.amount);

  it("its own, else the last one that had started", () => {
    expect(["2024-01", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2030-05"].map(at)).toEqual([[100], [100], [200], [200], [50], [200], [300], [300]]);
    expect(rowsFor([line("2026-10+", 200)], "2026-09")).toEqual([]);
  });

  it("a plan for every month starts where it's made, and the first one covers them all", () => {
    expect(everyMonthFrom<BudgetLine>([], "2026-12", counts)).toBe("default");
    expect(everyMonthFrom([line("default", 0)], "2026-12", counts)).toBe("default");
    // only a month of its own: nothing goes on yet
    expect(everyMonthFrom([line("2026-11", 80)], "2026-12", counts)).toBe("default");
    expect(everyMonthFrom([line("default", 100)], "2026-12", counts)).toBe("2026-12+");
    expect(everyMonthFrom([line("2026-10+", 200)], "2026-12", counts)).toBe("2026-12+");
  });

  it("takes the place of its own rows and of what was to start later, never of a month's own or of what came before", () => {
    const left = (saved: string) => rows.map((r) => r.month).filter((key) => !replaces(saved, key));
    expect(left("2026-10+")).toEqual(["default", "2026-12"]);
    expect(left("2026-12+")).toEqual(["default", "2026-10+", "2026-12"]);
    expect(left("2026-12")).toEqual(["default", "2026-10+", "2027-02+"]);
    expect(left("default")).toEqual(["2026-12"]);
    expect([laterPlan(rows, "2026-09"), laterPlan(rows, "2026-12"), laterPlan(rows, "2027-02")]).toEqual(["2026-10", "2027-02", null]);
  });

  it("can end a plan: one with no limits from a month on doesn't fall back to the one before", () => {
    const none = [line("2026-12+", 0), line("2026-12+", 0, "Leisure")];
    expect(limitsToKeep("2026-12+", none)).toEqual([none[0]]);
    expect(limitsToKeep("2026-12+", [])).toEqual([]);
    expect(limitsToKeep("2026-12", none)).toEqual([]);
    const budgets = [line("default", 100), ...limitsToKeep("2026-12+", none)];
    expect(effectiveBudget(budgets, "2026-12")).toEqual({ lines: {}, isOverride: false });
    expect(effectiveBudget(budgets, "2026-11").lines).toEqual({ Groceries: 100 });
  });
});

describe("changing the plan and the income", () => {
  const today = "2026-12-28";
  const ds = buildDemoDataset("en", today);
  const months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
  const judged = (d: Dataset) => months.map((m) => { const s = summarizeMonth(d, m, today); return [s.budgetTotal, s.remaining, s.income.net, s.saved, s.savingsRate]; });
  const save = (d: Dataset, month: string, share: number, net: number) =>
    applyMutationToDataset(d, { op: "saveBudget", month, lines: Object.entries(effectiveBudget(d.budgets, "2026-12").lines).map(([category, n]) => line(month, n * share, category)), income: { month, gross: 0, net, note: "" } });

  it("leaves every finished month as it was", () => {
    const after = save(ds, "2026-12+", 0.5, 9000);
    expect(judged(after)).toEqual(judged(ds));
    expect(budgetStreak(after, "2026-12", today)).toEqual(budgetStreak(ds, "2026-12", today));
    // from that month on it's the new one
    for (const m of ["2026-12", "2027-01", "2028-07"]) {
      expect(effectiveBudget(after.budgets, m).lines.Groceries).toBe(effectiveBudget(ds.budgets, m).lines.Groceries / 2);
      expect(effectiveIncome(after.incomes, m).net).toBe(9000);
    }
    // and again a month later, the one in between keeps its own
    const next = save(after, "2027-01+", 3, 9500);
    expect(effectiveIncome(next.incomes, "2026-12").net).toBe(9000);
    expect(judged(next)).toEqual(judged(ds));
  });
});
