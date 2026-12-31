/**
 * What the accounts did between check-ins beside what's written down, for the forecast of net worth (worth-ahead.ts): what
 * came in and went out, the check-ins that can be compared, and when pay comes in, worked out from them. Pure.
 */
import { chargesBetween } from "./bills";
import { effectiveIncome } from "./finance";
import { latestBalances, signedBalance } from "./goals";
import { extraPaymentLink } from "./plans";
import { isLongTerm, type Account, type Dataset, type Subscription } from "./types";
import { addDays, addTo, dayOf, daysBetween, daysInMonth, lastDayOf, localDay, monthOf, monthRange, monthsBetween, pad, sum } from "./utils";

/** Months from one day to another, a part of one by its days: February is as much of a month as the others, as its pay is */
export const monthsTo = (from: string, to: string) => monthsBetween(monthOf(from), monthOf(to)) + dayOf(to) / daysInMonth(monthOf(to)) - dayOf(from) / daysInMonth(monthOf(from));

const monthsIn = (from: string, to: string) => monthRange(monthOf(to), monthsBetween(monthOf(from), monthOf(to)) + 1);

/** What came in and went out after `from` and up to `to`, as it's written down: a bill nobody logged went out too */
export function ledger(ds: Dataset) {
  const within = <T extends { date: string }>(list: T[], from: string, to: string) => list.filter((x) => x.date > from && x.date <= to);
  /** each month's take-home pay, shared out among its days */
  const income = (from: string, to: string) => {
    if (from >= to) return 0;
    return sum(monthsIn(from, to), (m) => {
      const days = (to <= lastDayOf(m) ? dayOf(to) : daysInMonth(m)) - (from >= `${m}-01` ? dayOf(from) : 0);
      return (effectiveIncome(ds.incomes, m).net * days) / daysInMonth(m);
    });
  };
  const charges = (from: string, to: string) => (from < to ? chargesBetween(ds, addDays(from, 1), to) : []);
  const unpaid = (from: string, to: string, price = (sub: Subscription) => sub.amount) => sum(charges(from, to).filter((c) => !c.paid), (c) => price(c.sub));
  const extra = (from: string, to: string) => sum(within(ds.moneyIn, from, to), (x) => x.amount);
  /** paid from savings, not from a month's money: a down payment, or extra on a loan that isn't one of the expenses */
  const chosen = (from: string, to: string) =>
    sum(ds.plans, (p) => {
      const inside = (day: string) => day > from && day <= to;
      const logged = sum(within(ds.transactions, from, to).filter((x) => x.billId === extraPaymentLink(p.id)), (x) => x.amount);
      return (inside(localDay(p.createdAt)) ? p.downPayment : 0) + Math.max(0, sum(p.prepayments.filter((x) => inside(`${x.month}-15`)), (x) => x.amount) - logged);
    });
  /** all of it but the pay */
  const others = (from: string, to: string) => extra(from, to) - sum(within(ds.transactions, from, to), (x) => x.amount) - unpaid(from, to) - chosen(from, to);
  return { within, income, charges, unpaid, extra, others };
}

export const isHeld = (a: Account) => !isLongTerm(a.type);
/** What there is in the accounts that are paid from and into, cards included */
export function heldAt(ds: Dataset, day: string): number {
  const latest = latestBalances(ds.balances, day);
  return sum(ds.accounts.filter(isHeld), (a) => signedBalance(a, latest.get(a.id)?.balance ?? 0));
}

/** The day the expenses start being written down */
export const beganOf = (ds: Dataset, today: string) => ds.transactions.reduce((d, x) => (x.date < d ? x.date : d), today);

/**
 * The check-ins that can be compared: with most accounts in them, since expenses are written down, and since the last
 * account was added. One that was there already, or a loan, would look like money made or lost.
 */
function comparable(ds: Dataset, today: string): string[] {
  const held = new Set(ds.accounts.filter((a) => isHeld(a) && !a.archived).map((a) => a.id));
  const first = new Map<string, string>();
  const typed = new Map<string, number>();
  for (const b of ds.balances) {
    if (b.date > today) continue;
    if (b.date < (first.get(b.accountId) ?? "9")) first.set(b.accountId, b.date);
    if (held.has(b.accountId)) addTo(typed, b.date, 1);
  }
  const from = [addDays(beganOf(ds, today), -4), ...first.values()].reduce((a, b) => (a > b ? a : b));
  const dates = [...typed].filter(([d, n]) => d >= from && n * 2 >= held.size).map(([d]) => d).sort();
  return dates.filter((d) => daysBetween(d, dates[dates.length - 1]) <= 370);
}

/** When pay comes in: every two weeks, or on some days of the month; null when it can't be told, and it's shared out by day */
type Pay = { twoWeeks: number } | { days: number[] } | null;

const PAYS: Exclude<Pay, null>[] = [...Array.from({ length: 14 }, (_, twoWeeks) => ({ twoWeeks })), ...Array.from({ length: 31 }, (_, d) => ({ days: [d + 1] })), { days: [15, 31] }, { days: [1, 15] }];
const ORIGIN = "2020-01-01";

/** The paydays after `from` and up to `to`, with the part of that month's pay each one brings */
function paydays(pay: Exclude<Pay, null>, from: string, to: string): { date: string; part: number }[] {
  if ("twoWeeks" in pay) {
    const out: { date: string; part: number }[] = [];
    const since = daysBetween(ORIGIN, from) - pay.twoWeeks;
    for (let d = addDays(from, 14 - (((since % 14) + 14) % 14)); d <= to; d = addDays(d, 14)) out.push({ date: d, part: 12 / 26 });
    return out;
  }
  return monthsIn(from, to).flatMap((m) => pay.days.map((d) => ({ date: `${m}-${pad(Math.min(d, daysInMonth(m)))}`, part: 1 / pay.days.length }))).filter((p) => p.date > from && p.date <= to);
}

/** How the check-ins and the money go together, and what they say that isn't written down */
export interface History {
  /** the check-ins compared */
  dates: string[];
  /** when a check-in is made, for what's paid that day: the day before's end when it isn't in the balances yet */
  moment: (day: string) => string;
  /** the take-home pay that came in, on its days when they're known */
  paid: (from: string, to: string) => number;
  /** how many paydays there are, for someone paid every two weeks: two or three to a month. Null for anyone else */
  paydays: ((from: string, to: string) => number) | null;
  /** what the accounts did between two check-ins that income and expenses don't say */
  gap: (from: string, to: string) => number;
  /** the same a month, and how unlike each other the months are in it (squared); null with a single stretch or none */
  monthly: number | null;
  uneven: number | null;
}

/** How much likelier pay is to be shared out by day than to follow any one rhythm, until the check-ins say otherwise */
const PLAIN = 50;
/** Check-ins that say nothing yet: with a handful, some rhythm always fits, also when there is none */
const HANDFUL = 4;
/** How sure it has to be that there is a rhythm */
const CLEAR = 0.8;

/**
 * Pay every two weeks comes just before one check-in and just after the next, and rent on the 1st is or isn't gone by the
 * one made that day: up to thousands of difference that nobody spent. Both are told from the check-ins themselves: the
 * more a rhythm makes what isn't written down alike from month to month, the more it counts. Several can fit as well with
 * only a few check-ins, and then it's what they say on average.
 */
export function historyOf(ds: Dataset, today: string): History {
  const dates = comparable(ds, today);
  const { income, others } = ledger(ds);
  const net = (day: string) => effectiveIncome(ds.incomes, monthOf(day)).net;
  const moments = [(day: string) => day, (day: string) => addDays(day, -1)];
  const paidBy = (pay: Pay) => (pay ? (from: string, to: string) => sum(paydays(pay, from, to), (p) => net(p.date) * p.part) : income);
  const n = Math.max(0, dates.length - 1);
  const months = n ? monthsTo(dates[0], dates[n]) : 0;
  const between = (at: number) =>
    dates.slice(1).map((day, i) => {
      const [from, to] = [moments[at](dates[i]), moments[at](day)];
      return { from, to, months: monthsTo(from, to), rest: heldAt(ds, day) - heldAt(ds, dates[i]) - others(from, to) };
    });
  const steps = [between(0), between(1)];
  const fits = (at: number, paid: (from: string, to: string) => number) => {
    const gaps = steps[at].map((s) => ({ months: s.months, gap: s.rest - paid(s.from, s.to) }));
    const monthly = months ? sum(gaps, (g) => g.gap) / months : 0;
    return { monthly, off: sum(gaps, (g) => (g.gap - monthly * g.months) ** 2) };
  };
  // a few dollars more alike isn't better
  const least = (0.03 * net(today)) ** 2 * n;
  const tries = [0, 1].flatMap((at) => (n > HANDFUL ? [null, ...PAYS] : [null]).map((pay) => ({ at, pay, off: fits(at, paidBy(pay)).off + least, share: pay ? 1 : PLAIN })));
  const lowest = tries.reduce((a, t) => Math.min(a, t.off), Infinity);
  if (n > HANDFUL) for (const t of tries) t.share *= (lowest / t.off) ** ((n - HANDFUL) / 2);
  const all = (list: typeof tries) => sum(list, (t) => t.share);
  const at = n > HANDFUL && all(tries.filter((t) => t.at === 1)) > all(tries.filter((t) => t.at === 0)) ? 1 : 0;
  const here = tries.filter((t) => t.at === at);
  // some rhythm or other, or none at all: half believed, it would draw paydays that aren't there
  const told = all(here.filter((t) => t.pay)) > CLEAR * all(here);
  const likely = here.filter((t) => (told ? t.pay && t.share > all(here) / 500 : !t.pay));
  const whole = all(likely);
  const ways = likely.map((t) => ({ paid: paidBy(t.pay), share: t.share / whole }));
  const paid = (from: string, to: string) => sum(ways, (w) => w.paid(from, to) * w.share);
  const everyTwo = likely.filter((t) => t.pay && "twoWeeks" in t.pay);
  const { monthly, off } = fits(at, paid);
  const moment = moments[at];
  return {
    dates,
    moment,
    paid,
    paydays: all(everyTwo) > 0.9 * whole ? (from, to) => Math.round(sum(everyTwo, (t) => paydays(t.pay!, from, to).length * t.share) / all(everyTwo)) : null,
    gap: (from, to) => heldAt(ds, to) - heldAt(ds, from) - others(moment(from), moment(to)) - paid(moment(from), moment(to)),
    monthly: n ? monthly : null,
    uneven: n > 1 ? (off / (n - 1)) * (n / months) : null,
  };
}
