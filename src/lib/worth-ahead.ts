/**
 * Net worth over the last months and the next ones: where it goes if months go on as they do, with what's known already (a
 * new salary, a loan ending, a yearly bill). It starts from the last check-in, not from today, and it's for the day of the
 * month those are made: that's when it can be compared. Its rules were tried on people made up for it, whose money was
 * known every day, against what then happened to them. Pure.
 */
import { effectiveIncome, summarizeMonth, usualPlan } from "./finance";
import { accountHistory, estimatedValue, latestBalances, netWorth, netWorthSeries } from "./goals";
import { balanceAt, commitments, commitmentsIn, installmentsOwed, planPaymentTest } from "./plans";
import { isLongTerm, type Account, type Dataset, type Plan, type Subscription } from "./types";
import { addDays, addMonths, dayOf, daysBetween, daysInMonth, lastDayOf, localDay, monthOf, monthRange, pad, round2, sum, todayISO } from "./utils";
import { beganOf, heldAt, historyOf, isHeld, ledger, monthsTo, type History } from "./worth-ledger";

/** What moves net worth in a month, each as it adds to it */
export interface WorthMoves {
  /** what comes in and isn't spent */
  saved: number;
  /** what's owed less: loans and installments paid down, less what's usually bought in new ones */
  owed: number;
  /** what things (a car) lose of their value */
  lost: number;
  /** what the accounts do that isn't in the expenses: spent without being logged, or grown by itself */
  unlogged: number;
}

/** What the accounts did between two check-ins, against what income and expenses say they should have */
export interface Unlogged {
  from: string;
  to: string;
  expected: number;
  moved: number;
  /** a month, above zero when they did better. A few months only say so much: it's less than the difference then */
  monthly: number;
}

/** What "you save" is made of, in a usual month of the ones ahead */
export interface Saving {
  income: number;
  /** money in that comes in most months */
  side: number;
  everyday: number;
  /** bills, loans and installments */
  committed: number;
}

export interface WorthAhead {
  /** month ends, and the last one today */
  past: { month: string; assets: number; debts: number; total: number }[];
  /** `paydays`: how many come in it, when it's more than usual (three, for someone paid every two weeks) */
  ahead: { month: string; total: number; low: number; high: number; paydays: number | null }[];
  /** nothing ahead without the take-home pay, or some days of expenses to go by */
  waits: "income" | "days" | null;
  /** an average month of the ones ahead */
  moves: WorthMoves & { total: number };
  saving: Saving;
  /** what's bought in installments a month, for someone who does it again and again */
  buys: number;
  losing: Account[];
  unlogged: Unlogged | null;
  /** the last check-in, when it's from a month before this one: what happened since is in the first month ahead */
  since: string | null;
  /** commitments that are paid off in the months ahead, with what they took a month */
  ends: { month: string; plan: Plan; monthly: number }[];
}

/** Check-ins at least this far apart, or a payday between them could be all of the difference */
const APART = 56;
/** What's likely to go unwritten a month, of the pay: a difference this big or smaller is believed once it's steady */
const USUAL_GAP = 0.08;
/** An expense that takes this much of a month's pay is one of those that come now and then */
const BIG = 0.08;
/** How many of its own spreads the range goes to each side */
const WIDE = 1.13;
/** Months until one counts for half as much as the last */
const FADES = 4;

const middle = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0;
};
/** How unlike each other they are (squared), leaning on `guess` while they're few */
const uneven = (values: number[], guess: number) => {
  const mean = sum(values, (n) => n) / Math.max(1, values.length);
  return (sum(values, (n) => (n - mean) ** 2) + 2 * guess ** 2) / (Math.max(0, values.length - 1) + 2);
};
/** How unlike the months are in what isn't written down, the same way */
const gapsOf = (h: History, base: number) => {
  const n = h.dates.length - 1;
  return h.uneven === null ? (0.1 * base) ** 2 : (h.uneven * (n - 1) + 2 * (0.08 * base) ** 2) / (n + 1);
};

/**
 * What the accounts do that isn't in the expenses, going by the last year of check-ins. It's believed as far as it's been
 * steady: months that go up and down by thousands (investments, pay that isn't the same) say little of the next ones.
 */
export function unloggedLately(ds: Dataset, today = todayISO(), h = historyOf(ds, today)): Unlogged | null {
  const [from, to] = [h.dates[0], h.dates[h.dates.length - 1]];
  if (!from || h.monthly === null || daysBetween(from, to) < APART || monthRange(monthOf(to), 13).some((m) => m >= monthOf(from) && effectiveIncome(ds.incomes, m).net <= 0)) return null;
  const base = effectiveIncome(ds.incomes, monthOf(today)).net;
  const months = monthsTo(from, to);
  const moved = heldAt(ds, to) - heldAt(ds, from);
  return { from, to, expected: round2(moved - h.gap(from, to)), moved: round2(moved), monthly: round2((h.monthly * months) / (months + gapsOf(h, base) / (USUAL_GAP * base) ** 2)) };
}

/** `back` months before this one and `ahead` after it */
export function worthAhead(ds: Dataset, back: number, ahead: number, today = todayISO()): WorthAhead {
  const now = monthOf(today);
  // this month's is today's, as on the Goals page: an installment that's still to come is still owed
  const past = netWorthSeries(ds, now, back + 1).map((m) => (m.month === now ? { month: now, ...netWorth(ds, today) } : m));
  const none = (waits: WorthAhead["waits"]): WorthAhead => ({ past, ahead: [], waits, moves: { saved: 0, owed: 0, lost: 0, unlogged: 0, total: 0 }, saving: { income: 0, side: 0, everyday: 0, committed: 0 }, buys: 0, losing: [], unlogged: null, since: null, ends: [] });
  const months = Array.from({ length: ahead }, (_, i) => addMonths(now, i + 1));
  if (!past.length) return none(null);
  if (months.some((m) => effectiveIncome(ds.incomes, m).net <= 0)) return none("income");

  const { within, income, charges, unpaid, extra, others } = ledger(ds);
  const paysPlan = planPaymentTest(ds.plans);
  const base = effectiveIncome(ds.incomes, now).net;
  const began = beganOf(ds, today);
  const dayBefore = (month: string) => addDays(`${month}-01`, -1);

  // Everyday spending, the last year of it, the latest months counting for more. What's on the lists (bills, loans,
  // installments) isn't in it: those are known one by one, also the one that was just added, or cancelled. What only comes
  // now and then (a repair, a flight) is counted over the last two years alike: once in the last months isn't every month.
  const lastMonth = dayBefore(now);
  // the days since the last one written down aren't days with nothing spent (installments write themselves down)
  const logged = ds.transactions.reduce((d, x) => (x.date > d && x.date <= today && !paysPlan(x) ? x.date : d), began);
  const startOf = (back: number) => [addDays(began, -1), dayBefore(addMonths(now, -back))].reduce((a, b) => (a > b ? a : b));
  const [start, longAgo] = [startOf(12), startOf(24)];
  const over = monthRange(addMonths(now, -1), 12).filter((m) => lastDayOf(m) > start && lastDayOf(m) <= addDays(logged, 3));
  const lastOver = over.length ? lastDayOf(over[over.length - 1]) : start;
  // with less than two months of it, the one that isn't over counts too
  const byMonth = monthsTo(start, lastOver) >= 2;
  const until = byMonth ? lastOver : logged;
  const bills = charges(longAgo, today).filter((c) => c.paid);
  const paid = new Set(bills.map((c) => c.paid!.id));
  /** one that's never the same (electricity) takes what it lately did, not what was guessed when it was added */
  const price = (sub: Subscription) => {
    const own = sub.varies ? bills.filter((c) => c.sub.id === sub.id && c.date > start) : [];
    return own.length ? sum(own, (c) => c.paid!.amount) / own.length : sub.amount;
  };
  const own = within(ds.transactions, longAgo, until).filter((x) => !x.billId && !paysPlan(x) && !paid.has(x.id));
  const isBig = (x: { amount: number }) => x.amount >= BIG * base;
  const rare = own.filter(isBig);
  const long = monthsTo(longAgo, until);
  const lately = (byMonth ? over : []).map((m, i, all) => {
    const from = dayBefore(m) > start ? dayBefore(m) : start;
    return { spent: sum(within(own, from, lastDayOf(m)).filter((x) => !isBig(x)), (x) => x.amount), long: monthsTo(from, lastDayOf(m)), counts: 0.5 ** ((all.length - 1 - i) / FADES) };
  });
  const daily = lately.length ? sum(lately, (m) => m.spent * m.counts) / sum(lately, (m) => m.long * m.counts) : sum(own.filter((x) => !isBig(x)), (x) => x.amount) / long;
  const days = daysBetween(start, until);
  const plan = usualPlan(summarizeMonth(ds, now, today));
  if (days < 14 && !plan) return none("days");
  const everyday = days >= 28 || !plan ? daily + sum(rare, (x) => x.amount) / long : Math.max(0, plan - commitmentsIn(ds, now).planned - sum(charges(lastMonth, lastDayOf(now)).filter((c) => !c.plan), (c) => c.sub.amount));
  const full = monthRange(addMonths(now, -1), 6).filter((m) => m >= monthOf(addDays(began, 27)));
  // a gift once isn't counted on; a side job most months is
  const side = full.length >= 3 ? middle(full.map((m) => extra(dayBefore(m), lastDayOf(m)))) : 0;
  const bought = ds.plans.filter((p) => p.kind === "installments" && p.countAsDebt && localDay(p.createdAt) > addDays(today, -365) && localDay(p.createdAt) <= today);
  const buys = bought.length > 1 ? round2(sum(bought, (p) => p.price - p.downPayment) / Math.min(12, Math.max(6, monthsTo(began, today)))) : 0;

  const latest = latestBalances(ds.balances, today);
  const held = ds.accounts.some((a) => isHeld(a) && latest.has(a.id));
  const typed = ds.balances.filter((b) => b.date <= today && (!held || ds.accounts.some((a) => a.id === b.accountId && isHeld(a)))).map((b) => b.date);
  const checked = typed.reduce((a, b) => (a > b ? a : b));
  const history = historyOf(ds, today);
  const unlogged = held ? unloggedLately(ds, today, history) : null;
  const later = (day: string) => Math.max(0, monthsTo(logged, day));
  const since = (day: string) => Math.max(0, monthsTo(checked, day));
  /** what's on the lists after `from` and up to `to` */
  const committed = (from: string, to: string) => unpaid(from, to, price) + sum(within(ds.transactions, from, to).filter(paysPlan), (x) => x.amount);

  /** each part of it on a day to come, all since the last check-in: as it's written down until the last day something was, as usual from then on */
  const from = history.moment(checked);
  const partsOn = (on: string): WorthMoves => {
    const day = history.moment(on);
    const known = day < logged ? day : logged < from ? from : logged;
    const things = (of: (a: Account, b: { date: string; balance: number }) => number, property: boolean) =>
      sum(ds.accounts.filter((a) => isLongTerm(a.type) && (a.type === "property") === property), (a) => {
        const b = latest.get(a.id);
        return b && !a.archived ? of(a, b) : 0;
      });
    return {
      // without an account it would go to, it isn't seen
      saved: held && day > from ? others(from, known) + extra(known, today) + history.paid(from, day) + (side - everyday) * Math.min(later(day), since(on)) - committed(known, day) : 0,
      owed:
        things((a, b) => {
          const loan = ds.plans.find((p) => p.accountId === a.id && p.kind !== "installments" && p.status === "active");
          // one without its plan goes down as its balances did
          const down = loan ? balanceAt(loan, b.date, ds.settings.currency) - balanceAt(loan, day, ds.settings.currency) : Math.max(0, -(accountHistory(ds.balances, a.id, now, today).monthly ?? 0)) * Math.max(0, monthsTo(b.date, day));
          return Math.min(b.balance, Math.max(0, down));
        }, false) -
        installmentsOwed(ds, day) -
        buys * later(day),
      lost: things((a, b) => estimatedValue(a, b, day) - b.balance, true),
      unlogged: (unlogged?.monthly ?? 0) * since(day),
    };
  };
  const all = (x: WorthMoves) => x.saved + x.owed + x.lost + x.unlogged;
  const onDay = (m: string) => `${m}-${pad(Math.min(dayOf(checked), daysInMonth(m)))}`;
  const total = past[past.length - 1].total + installmentsOwed(ds, today);
  const parts = months.map((m) => partsOn(onDay(m)));
  const here = partsOn(onDay(now));

  // How sure it is: months aren't alike (what's left of them, one by one), and the usual month isn't known that well either
  // (all of them together), less so with little to go by.
  const whole = lately.filter((m) => m.long > 0.9);
  const spending = uneven(whole.map((m) => m.spent), 0.1 * base);
  const surprises = (sum(rare, (x) => x.amount ** 2) + (0.15 * base) ** 2) / (long + 1);
  const gaps = gapsOf(history, base) / 2;
  const seen = unlogged ? monthsTo(unlogged.from, unlogged.to) : 0;
  const each = spending + surprises + gaps;
  const usual = spending / Math.max(1, Math.min(8, whole.length)) + surprises / Math.max(1, long) + (seen ? gaps / seen : (0.06 * base) ** 2) + (base * (0.035 + 0.3 / (whole.length + 2))) ** 2;

  const n = Math.max(1, ahead);
  const a = (key: keyof WorthMoves) => round2(((parts[ahead - 1]?.[key] ?? 0) - here[key]) / n);
  // the usual month of these, all of it: what's written down of the first one already is only in the line
  const [first, last] = [onDay(now), onDay(months[ahead - 1] ?? now)];
  const installments = new Set(ds.plans.filter((p) => p.kind === "installments").map((p) => p.id));
  const lists = sum(charges(first, last), (c) => price(c.sub)) + sum(within(ds.transactions, first, last).filter((x) => installments.has(x.billId)), (x) => x.amount);
  const saving = { income: round2(income(first, last) / n), side: round2(side), everyday: round2(everyday), committed: round2(lists / n) };
  const moves = { saved: held ? round2(saving.income + saving.side - saving.everyday - saving.committed) : 0, owed: a("owed"), lost: a("lost"), unlogged: a("unlogged") };
  return {
    past,
    ahead: months.map((month, i) => {
      const day = onDay(month);
      const at = total + all(parts[i]);
      const by = WIDE * Math.sqrt(each * Math.max(0.25, later(day)) + usual * since(day) ** 2);
      return { month, total: round2(at), low: round2(at - by), high: round2(at + by), paydays: history.morePaydays(history.moment(onDay(addMonths(month, -1))), history.moment(day)) };
    }),
    waits: null,
    // what's said of each adds up to the cent
    moves: { ...moves, total: round2(all(moves)) },
    saving,
    buys,
    losing: ds.accounts.filter((x) => x.depreciation > 0 && !x.archived && (latest.get(x.id)?.balance ?? 0) > 0),
    unlogged,
    since: monthOf(checked) < now ? checked : null,
    ends: commitments(ds, today).lines.flatMap(({ plan, monthly, standing }) => {
      const end = standing.schedule[standing.schedule.length - 1];
      return end && months.includes(monthOf(end.date)) ? [{ month: monthOf(end.date), plan, monthly }] : [];
    }),
  };
}
