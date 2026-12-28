/**
 * The monthly check-in: what each account's line says before and after it's typed, what's saved, and what that does to
 * the net worth. Pure, so it can be unit-tested; drawn by `components/goals/check-in.tsx`.
 */
import { estimatedValue, latestBalances, netWorth } from "./goals";
import { owedOn } from "./plans";
import { isDebt, type Account, type BalanceSnapshot, type Dataset, type Plan } from "./types";
import { addMonths, byDate, monthOf, monthsBetween, parseAmount, round2, todayISO } from "./utils";

export interface CheckInRow {
  account: Account;
  /** its balance at the check-in before this one (or already typed for this very day) */
  last: BalanceSnapshot | null;
  /** what fills it in by itself: a loan's payment plan, or what something that loses value lost since */
  estimate: { value: number; plan: Plan | null } | null;
  /** what this check-in saves for it; null = it never had a balance, and nothing is typed */
  balance: number | null;
  /** how much that moved since the last one, as typed (what's owed, for a debt) */
  change: number | null;
  /** `needs`: nobody has looked at it yet. It's saved as it was, unless it's changed. */
  state: "needs" | "typed" | "same" | "estimated";
}

/** What was typed for each account, by its id; one that's emptied again counts as not typed */
export type Typed = Record<string, string>;

/** What's owed is always written as an amount, never below zero (some people type the minus) */
const own = (a: Account, n: number) => (isDebt(a.type) ? Math.abs(n) : n);

type CheckInData = Pick<Dataset, "accounts" | "balances" | "plans" | "transactions"> & Partial<Pick<Dataset, "settings">>;

/** The accounts of a check-in on `date`: the ones to type first, the ones that fill themselves in after them */
export function checkInRows(ds: CheckInData, date: string, typed: Typed, today = todayISO()): CheckInRow[] {
  const latest = latestBalances(ds.balances, date);
  const plans = new Map(ds.plans.filter((p) => p.accountId && p.status === "active" && p.kind !== "installments").map((p) => [p.accountId, p]));
  const rows = ds.accounts
    .filter((a) => !a.archived)
    .map((account): CheckInRow => {
      const last = latest.get(account.id) ?? null;
      const plan = plans.get(account.id);
      // a loan with a payment plan: what the plan says is owed by now, unless it was updated this month
      const estimate =
        plan && (!last || monthOf(last.date) < monthOf(date))
          ? { value: owedOn(plan, ds, date, today), plan }
          : account.depreciation > 0 && last && last.date < date
            ? { value: estimatedValue(account, last, date), plan: null }
            : null;
      const text = typed[account.id] ?? "";
      const said = /\d/.test(text) ? own(account, round2(parseAmount(text))) : null;
      const was = last ? own(account, last.balance) : null;
      const balance = said ?? estimate?.value ?? was;
      const state = said !== null ? (said === was ? "same" : "typed") : estimate ? "estimated" : last?.date === date ? "same" : "needs";
      return { account, last, estimate, balance, change: was === null || balance === null ? null : round2(balance - was), state };
    });
  return [...rows.filter((r) => !r.estimate), ...rows.filter((r) => r.estimate)];
}

/** What it saves: every account with a balance, the ones left as they were too */
export const balancesOf = (rows: CheckInRow[], date: string): BalanceSnapshot[] => rows.flatMap((r) => (r.balance === null ? [] : [{ accountId: r.account.id, date, balance: r.balance }]));

/** The balances with these ones in: a second check-in on the same day takes the place of the first */
function withThese(balances: BalanceSnapshot[], these: BalanceSnapshot[]) {
  const key = (b: BalanceSnapshot) => `${b.accountId}|${b.date}`;
  const now = new Set(these.map(key));
  return [...balances.filter((b) => !now.has(key(b))), ...these];
}

/** The net worth that day without this check-in, and with it. Both count the installments still to pay, or the difference would be off by them. */
export function checkInWorth(ds: CheckInData, rows: CheckInRow[], date: string): { before: number; after: number } {
  return { before: netWorth(ds, date).total, after: netWorth({ ...ds, balances: withThese(ds.balances, balancesOf(rows, date)) }, date).total };
}

/** The day of the check-in before this one, any account's */
export const checkInBefore = (balances: BalanceSnapshot[], date: string): string | null => balances.reduce<string | null>((d, b) => (b.date < date && (d === null || b.date > d) ? b.date : d), null);

/** An account's balances over the year up to `date`, this check-in's at the end; always with the one before it, however old */
export function yearOf(row: CheckInRow, balances: BalanceSnapshot[], date: string): { date: string; balance: number }[] {
  const past = balances
    .filter((b) => b.accountId === row.account.id && b.date < date)
    .sort(byDate)
    .map((b) => ({ date: b.date, balance: own(row.account, b.balance) }));
  const since = `${addMonths(monthOf(date), -12)}-01`;
  const lately = past.filter((b) => b.date >= since);
  return [...(lately.length ? lately : past.slice(-1)), ...(row.balance === null ? [] : [{ date, balance: row.balance }])];
}

/** How much it moved a month over the last six months of it; null with less than two */
export function paceOf(year: { date: string; balance: number }[]): number | null {
  const from = year.find((p) => p.date >= `${addMonths(monthOf(year[year.length - 1].date), -6)}-01`) ?? year[0];
  const to = year[year.length - 1];
  const months = monthsBetween(monthOf(from.date), monthOf(to.date));
  return months > 1 ? round2((to.balance - from.balance) / months) : null;
}
