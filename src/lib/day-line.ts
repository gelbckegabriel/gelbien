/** The month day by day, for the dashboard: what went out on each one, and the bills still to come on theirs. Pure. */
import { monthDays, type DayItem } from "./month-days";
import { planPaymentTest } from "./plans";
import type { Dataset } from "./types";
import { addMonths, dayOf, daysInMonth, monthOf, pad, round2, todayISO } from "./utils";

export interface DaySpot {
  date: string;
  /** of its own month */
  day: number;
  /** spent day to day */
  free: number;
  /** bills, loans, installments and other fixed costs */
  fixed: number;
  /** bills and installments to come on it, and the ones for it that were paid ahead */
  ahead: DayItem[];
  /** in the month after: only for what's to come */
  next: boolean;
}

/** However late in the month it is, this many days ahead are in sight: rent on the 1st is no surprise on the 29th */
export const IN_SIGHT = 7;

/** Every day of `month`, and near its end the first ones of the next. */
export function daySpots(ds: Pick<Dataset, "transactions" | "subscriptions" | "plans" | "settings">, month: string, today = todayISO(), skipped: ReadonlySet<string> = new Set()): DaySpot[] {
  const paysPlan = planPaymentTest(ds.plans);
  const count = daysInMonth(month);
  const more = monthOf(today) === month ? Math.max(0, IN_SIGHT - (count - dayOf(today))) : 0;
  const after = addMonths(month, 1);
  const spots: DaySpot[] = Array.from({ length: count + more }, (_, i) => {
    const next = i >= count;
    const day = next ? i - count + 1 : i + 1;
    return { date: `${next ? after : month}-${pad(day)}`, day, free: 0, fixed: 0, ahead: [], next };
  });
  const by = new Map(spots.map((s) => [s.date, s]));
  for (const t of ds.transactions) {
    const spot = by.get(t.date);
    const plan = paysPlan(t);
    // the installments of a purchase are all logged with it: the ones ahead are still to come
    if (!spot || spot.next || (plan && t.date > today)) continue;
    if (t.billId || t.type === "fixed" || plan) spot.fixed = round2(spot.fixed + t.amount);
    else spot.free = round2(spot.free + t.amount);
  }
  for (const item of [...monthDays(ds, month, today, skipped), ...(more ? monthDays(ds, after, today, skipped) : [])]) {
    // one whose day passed is asked about at the top of the page
    if (item.state === "today" || item.state === "soon" || ((item.state === "paid" || item.state === "auto") && item.date > today)) by.get(item.date)?.ahead.push(item);
  }
  return spots;
}

/** What's written over a bill, and where its middle is: its name and amount, only the amount, or nothing */
export interface LabelSpot {
  as: "all" | "amount" | "none";
  at: number;
}

/**
 * Labels centred on `at`, the soonest first: each takes as much as fits after the one before it, between `lo` and `hi`,
 * up to `nudge` aside to fit. One that doesn't is still a press away.
 */
export function labelRoom(labels: { at: number; all: number; amount: number }[], lo: number, hi: number, { gap = 10, nudge = 14 } = {}): LabelSpot[] {
  let end = lo - gap;
  return labels.map(({ at, all, amount }) => {
    const put = (w: number) => Math.min(Math.max(at, end + gap + w / 2), hi - w / 2);
    const fits = (w: number) => Math.abs(put(w) - at) <= nudge && put(w) - w / 2 >= end + gap;
    const as = fits(all) ? "all" : fits(amount) ? "amount" : "none";
    if (as === "none") return { as, at };
    const w = as === "all" ? all : amount;
    const middle = put(w);
    end = middle + w / 2;
    return { as, at: middle };
  });
}
