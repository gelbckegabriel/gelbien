/**
 * What the commitments take each month, together: a line that goes down a step as each one ends, over a road with a stop
 * for each. Pure, so it can be unit-tested; drawn by `components/charts/road-steps.tsx`.
 */
import { monthOf, monthsBetween, round2 } from "./utils";

/** One of them, by months from now (0 is this month) */
export interface Strand {
  /** what it takes each month; nothing after its last one */
  amounts: number[];
  /** the month of its last payment */
  end: number;
}

/** A plan's payments by month, from this one on; null with none left */
export function strandOf(payments: { date: string; amount: number }[], nowMonth: string): Strand | null {
  const amounts: number[] = [];
  for (const p of payments) {
    const m = monthsBetween(nowMonth, monthOf(p.date));
    if (m < 0 || !(p.amount > 0)) continue;
    while (amounts.length <= m) amounts.push(0);
    amounts[m] = round2(amounts[m] + p.amount);
  }
  return amounts.length ? { amounts, end: amounts.length - 1 } : null;
}

/** Its last payment is only what was left: less than the ones before it (paying extra leaves a loan with one of those) */
export const endsOnLess = ({ amounts, end }: Strand): boolean => end > 0 && amounts[end] < amounts[end - 1] - 1;

/** The same, with a smaller last payment as big as the ones before: it's where it ends, not a step on the way there */
export const evened = <T extends Strand>(s: T): T => (endsOnLess(s) ? { ...s, amounts: s.amounts.map((a, m) => (m === s.end ? s.amounts[m - 1] : a)) } : s);

/** What they take together, for each of `span` months */
export const inAll = (strands: Strand[], span: number): number[] => Array.from({ length: span }, (_, m) => round2(strands.reduce((n, s) => n + (s.amounts[m] ?? 0), 0)));

export interface Step {
  /** its first month, and the one after its last */
  from: number;
  to: number;
  amount: number;
}

/** The months in a row with the same total. A last installment a few cents off isn't a step of its own. */
export function stepsOf(values: number[]): Step[] {
  const out: Step[] = [];
  values.forEach((v, m) => {
    const last = out[out.length - 1];
    if (last && Math.abs(v - last.amount) < 1) last.to = m + 1;
    else out.push({ from: m, to: m + 1, amount: v });
  });
  return out;
}

/** The room the first one to end gets, at least, as a share of the whole */
const NEAR = 0.14;

/**
 * Where a month sits along `span` of them, 0–1. Every month takes the same room, unless something ends so soon beside
 * the rest (a phone beside a mortgage) that it couldn't be told apart: then near months take more, just enough.
 */
export function monthScale(firstEnd: number, span: number): (m: number) => number {
  const first = Math.max(1, firstEnd) / Math.max(1, span);
  const bend = first >= NEAR || first >= 1 ? 1 : Math.max(0.35, Math.log(NEAR) / Math.log(first));
  return (m) => Math.min(1, Math.max(0, m / Math.max(1, span))) ** bend;
}

/** Places along a line kept `gap` apart between `lo` and `hi`, each as near as can be to where it wants to be (given in order) */
export function spread(want: number[], gap: number, lo: number, hi: number): number[] {
  const n = want.length;
  // no room for all of them: evenly, closer
  const step = n > 1 ? Math.min(gap, (hi - lo) / (n - 1)) : 0;
  // groups that push each other share the distance
  const groups: { at: number; size: number }[] = [];
  want.forEach((w, i) => {
    groups.push({ at: w - i * step, size: 1 });
    while (groups.length > 1 && groups[groups.length - 2].at > groups[groups.length - 1].at) {
      const b = groups.pop()!;
      const a = groups.pop()!;
      groups.push({ at: (a.at * a.size + b.at * b.size) / (a.size + b.size), size: a.size + b.size });
    }
  });
  const flat = groups.flatMap((g) => Array.from({ length: g.size }, () => g.at));
  return flat.map((at, i) => Math.min(Math.max(at, lo), hi - (n - 1) * step) + i * step);
}
