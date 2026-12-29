/**
 * Whether an expense pays a bill's charge: linked to it, or typed in by hand looking like it. Shared by
 * the bills (bills.ts) and the loans whose payments show up as bills (plans.ts).
 */
import type { Subscription, Transaction } from "./types";
import { addDays, monthOf, normalize } from "./utils";

/** An expense logged by hand for this bill: same category, and the bill's name in merchant or description (or the bill's merchant). */
export function looksLikeBill(t: Pick<Transaction, "category" | "merchant" | "description">, sub: Subscription): boolean {
  if (t.category !== sub.category) return false;
  const name = normalize(sub.name);
  const merchant = normalize(sub.merchant);
  if (merchant && normalize(t.merchant) === merchant) return true;
  return [t.merchant, t.description].some((x) => {
    const v = normalize(x);
    return !!v && !!name && (v.includes(name) || (v.length >= 4 && name.includes(v)));
  });
}

type Payment = Pick<Transaction, "date" | "billId" | "category" | "merchant" | "description">;

/**
 * The expenses that could cover each of these charges of a bill (linked, or matching ones typed by hand), the closest ones
 * first; of two as close, the one that comes first in `txs`.
 */
function candidates<T extends Payment>(sub: Subscription, dates: string[], txs: T[]): { date: string; t: T; gap: number }[] {
  const tolerance = sub.cycle === "weekly" ? 3 : sub.cycle === "monthly" ? 7 : 20;
  const windows = dates.map((date) => ({ date, lo: addDays(date, -tolerance), hi: addDays(date, tolerance), at: Date.parse(date) }));
  const out: { date: string; t: T; gap: number }[] = [];
  for (const t of txs) {
    // a monthly bill paid any day of its month counts (early or late)
    const near = windows.filter((w) => (t.date >= w.lo && t.date <= w.hi) || (sub.cycle === "monthly" && monthOf(t.date) === monthOf(w.date)));
    if (!near.length || !(t.billId === sub.id || (!t.billId && looksLikeBill(t, sub)))) continue;
    for (const w of near) out.push({ date: w.date, t, gap: Math.abs(Date.parse(t.date) - w.at) });
  }
  return out.sort((a, b) => a.gap - b.gap);
}

/** The expense that covers the charge on `date`, if one was logged: the closest to that date, when more than one could. */
export const paidBy = <T extends Payment>(sub: Subscription, date: string, txs: T[]): T | undefined => candidates(sub, [date], txs)[0]?.t;

/**
 * Which expense paid each of a bill's charges, by its date. One pays for one: rent due on the 30th and paid on the 2nd is last
 * month's, and this month's is still to pay. So `dates` has the charges around the ones asked about too (see chargesOf).
 */
export function paymentsByCharge<T extends Payment>(sub: Subscription, dates: string[], txs: T[]): Map<string, T> {
  const paid = new Map<string, T>();
  const used = new Set<T>();
  for (const { date, t } of candidates(sub, dates, txs)) {
    if (paid.has(date) || used.has(t)) continue;
    paid.set(date, t);
    used.add(t);
  }
  return paid;
}
