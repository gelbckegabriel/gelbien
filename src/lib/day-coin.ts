/** What there is to spend today: the dashboard's coin, full in the morning and emptying as the day's expenses are logged. Pure. */
import type { MonthSummary } from "./finance";
import { planPaymentTest } from "./plans";
import type { Dataset } from "./types";
import { round2, sum, todayISO } from "./utils";

export interface DayCoin {
  /** what the day started with: what was left of the month, bills set aside, shared out among the days to go */
  full: number;
  /** what's left of it; negative once more than that was spent. What's left at night goes to the days after. */
  left: number;
  /** what went on it so far */
  spent: number;
}

/**
 * Bills, loans, installments and other fixed costs aren't the day's: they were in the plan already, and one paid today
 * would empty the coin with nothing really spent. Null for any month but this one, and without a budget. With nothing
 * left in the month, the day has nothing either.
 */
export function dayCoin(ds: Pick<Dataset, "transactions" | "plans">, s: MonthSummary, bills: number, today = todayISO()): DayCoin | null {
  if (!s.isCurrent || !(s.budgetTotal > 0) || s.daysLeft < 1) return null;
  const paysPlan = planPaymentTest(ds.plans);
  const spent = round2(sum(ds.transactions.filter((t) => t.date === today && !t.billId && t.type !== "fixed" && !paysPlan(t)), (t) => t.amount));
  const full = round2((s.remaining - bills + spent) / s.daysLeft);
  return full > 0 ? { full, left: round2(full - spent), spent } : { full: 0, left: 0, spent };
}

/** A height the gold's edge can be at: the nearest one to `y` that isn't across anything written (`from` to `to`, down the coin) */
export function clearOf(y: number, written: { from: number; to: number }[]): number {
  const on = written.find((w) => y > w.from && y < w.to);
  return !on ? y : y - on.from <= on.to - y ? on.from : on.to;
}
