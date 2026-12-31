/**
 * When the take-home pay comes in: every week or two from a day it did, or on one or two days of the month. It's one word
 * in the settings ("biweekly:2027-01-08", "monthly:15,31"), "" when it isn't said. The amount is always the month's net
 * income: this only says on which days. Pure.
 */
import { addDays, addMonths, daysBetween, daysInMonth, isValidISODate, monthOf, monthRange, monthsBetween, pad } from "./utils";

export type Payday = { weeks: 1 | 2; from: string } | { days: number[] };

export function readPayday(code: string): Payday | null {
  const [kind, value = ""] = code.toLowerCase().split(":").map((x) => x.trim());
  if (kind === "weekly" || kind === "biweekly") return isValidISODate(value) ? { weeks: kind === "weekly" ? 1 : 2, from: value } : null;
  if (kind !== "monthly") return null;
  const days = [...new Set(value.split(",").map(Number))].sort((a, b) => a - b);
  return days.length > 0 && days.length <= 2 && days.every((d) => Number.isInteger(d) && d >= 1 && d <= 31) ? { days } : null;
}

export const writePayday = (p: Payday | null): string => (!p ? "" : "weeks" in p ? `${p.weeks === 1 ? "weekly" : "biweekly"}:${p.from}` : `monthly:${[...p.days].sort((a, b) => a - b).join(",")}`);

/** What's typed in a cell, as the app writes it; "" when it can't be made out */
export const paydayCode = (text: string): string => writePayday(readPayday(text));

/** A pay on a weekend comes the Friday before */
const workday = (day: string) => {
  const week = new Date(`${day}T12:00:00Z`).getUTCDay();
  return week === 6 ? addDays(day, -1) : week === 0 ? addDays(day, -2) : day;
};

/** The paydays after `from` and up to `to`, each with the part of a month's pay it brings. The 31st is the last day of any month. */
export function paydaysBetween(p: Payday, from: string, to: string): { date: string; part: number }[] {
  const out: { date: string; part: number }[] = [];
  if ("weeks" in p) {
    const step = 7 * p.weeks;
    const since = daysBetween(p.from, from) % step;
    for (let date = addDays(from, step - ((since + step) % step)); date <= to; date = addDays(date, step)) out.push({ date, part: (12 * p.weeks) / 52 });
    return out;
  }
  // the 1st of the next month can come in this one
  for (const m of monthRange(addMonths(monthOf(to), 1), monthsBetween(monthOf(from), monthOf(to)) + 2)) {
    for (const d of p.days) {
      const date = workday(`${m}-${pad(Math.min(d, daysInMonth(m)))}`);
      if (date > from && date <= to) out.push({ date, part: 1 / p.days.length });
    }
  }
  return out;
}

/** The next one, today included */
export const nextPayday = (p: Payday, today: string) => paydaysBetween(p, addDays(today, -1), addDays(today, 45))[0];

/** How many come in a usual month: some have one more */
export const usualPaydays = (p: Payday) => ("weeks" in p ? 4 / p.weeks : p.days.length);
