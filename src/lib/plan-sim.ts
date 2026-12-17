/** What paying more does to a loan: an extra every month, a one-time payment, and how that compares. Pure. */
import { extraIn, financed, planSchedule, type PlanPayment } from "./plans";
import type { Course } from "./plot";
import type { Plan, PrepayMode } from "./types";
import { addMonths, round2 } from "./utils";

/** What's being tried on a loan */
export interface PayMore {
  /** on top of every payment, from the next one on */
  extra: number;
  oneTime: number;
  /** when the one-time payment is made, YYYY-MM-DD */
  date: string;
  /** finish sooner, or keep the end and pay less each month */
  mode: PrepayMode;
}

/**
 * When a one-time payment is made until a day is picked: always one to come. With the next payment overdue
 * its month has gone by, and a past date would mean money already paid.
 */
export function plannedDate(month: string, today: string): string {
  return month > today.slice(0, 7) ? `${month}-01` : `${addMonths(today.slice(0, 7), 1)}-01`;
}

/**
 * The loan with what's being tried. The extra only changes when it was moved (from what `from`, the month of
 * the next payment, already has): trying just a one-time payment keeps the loan's extras as they are.
 */
export function payingMore(plan: Plan, more: PayMore, from: string): Plan {
  const extras = round2(more.extra) === extraIn(plan.extras, from) ? plan.extras : [...plan.extras.filter((e) => e.from < from), { from, amount: round2(Math.max(0, more.extra)) }];
  const prepayments = more.oneTime > 0 ? [...plan.prepayments, { month: more.date.slice(0, 7), amount: round2(more.oneTime), mode: more.mode }] : plan.prepayments;
  return extras === plan.extras && prepayments === plan.prepayments ? plan : { ...plan, extras, prepayments };
}

export interface LoanComparison {
  /** months sooner (negative: later) */
  sooner: number;
  /** interest still to pay: as it is, and with what's tried */
  interestBase: number;
  interestNext: number;
  /** the payment after a one-time one that lowers it */
  lowered: PlanPayment | null;
}

/** How the two compare from a payment on (`seq`, the first not made yet) */
export function compareLoans(base: PlanPayment[], next: PlanPayment[], more: PayMore, seq = 1): LoanComparison {
  const interest = (xs: PlanPayment[]) => round2(xs.reduce((a, p) => (p.seq >= seq ? a + p.interest : a), 0));
  const month = more.date.slice(0, 7);
  return {
    sooner: base.length - next.length,
    interestBase: interest(base),
    interestNext: interest(next),
    lowered: more.oneTime > 0 && more.mode === "lower" ? (next.find((p) => p.date.slice(0, 7) > month) ?? null) : null,
  };
}

/** What's owed month by month: what's borrowed first, then what's left after each payment */
export function loanCourse(plan: Plan, currency = ""): Course {
  const schedule = planSchedule(plan, currency);
  return { values: [financed(plan), ...schedule.map((p) => p.balance)], done: schedule.length || null };
}
