/**
 * Goals, accounts and net worth — pure functions so they can be unit-tested.
 *
 * Money growth model: an amount `current` today, `monthly` added at the end of
 * every month, compounding monthly at the rate equivalent to `annualReturn` %.
 * A schedule can hold the contributions back (a later start, skipped months of the
 * year); the money already there keeps growing through those months.
 */
import { monthsUsed, recentAverages, summarizeMonth, usualPlan } from "./finance";
import { installmentsOwed } from "./plans";
import { isDebt, isLongTerm, type Account, type BalanceSnapshot, type Dataset, type Goal } from "./types";
import { addDays, addMonths, byDate, clamp, currentMonth, daysBetween, lastDayOf, monthOf, monthRange, monthsBetween, pad, round2, sum, todayISO } from "./utils";

/** Cap projections at 50 years — anything later is "not reachable" for planning purposes. */
export const MAX_MONTHS = 600;

/** The monthly growth that adds up to `annualReturnPct` % in a year */
export function monthlyRate(annualReturnPct: number): number {
  return Math.pow(1 + annualReturnPct / 100, 1 / 12) - 1;
}

// ---------------------------------------------------------------------------
// Contribution schedules
// ---------------------------------------------------------------------------

/**
 * Which months a goal's contribution goes in: from `start` (YYYY-MM; null = never, e.g. waiting for a
 * goal that won't be reached), except the `paused` months of the year (1–12). The k-th contribution
 * from now is the one for month `now + k`.
 */
export interface Schedule {
  start: string | null;
  paused: readonly number[];
}

/** Whether the contribution for `month` (YYYY-MM) goes in */
export function contributes(s: Schedule, month: string): boolean {
  return s.start !== null && month >= s.start && !s.paused.includes(Number(month.slice(5, 7)));
}

/** Every contribution from the next one on goes in: the closed-form maths applies. */
function everyMonth(s: Schedule | undefined, nowMonth: string): boolean {
  return !s || (s.start !== null && s.start <= addMonths(nowMonth, 1) && s.paused.length === 0);
}

/** Whole months until `current` (plus contributions and growth) reaches `target`; null if never. */
export function monthsToTarget(current: number, target: number, monthly: number, annualReturnPct: number, schedule?: Schedule, nowMonth = currentMonth()): number | null {
  if (current >= target) return 0;
  const i = monthlyRate(annualReturnPct);
  if (!everyMonth(schedule, nowMonth)) {
    let v = current;
    for (let k = 1; k <= MAX_MONTHS; k++) {
      v = v * (1 + i) + (contributes(schedule!, addMonths(nowMonth, k)) ? monthly : 0);
      if (v >= target - 1e-9) return k;
    }
    return null;
  }
  let n: number;
  if (Math.abs(i) < 1e-12) {
    if (monthly <= 0) return null;
    n = (target - current) / monthly;
  } else {
    // FV(n) = C(1+i)^n + M((1+i)^n - 1)/i  ≥  T   →   (1+i)^n ≥ (T·i + M) / (C·i + M)
    const num = target * i + monthly;
    const den = current * i + monthly;
    if (den <= 0 || num / den <= 0) return null;
    n = Math.log(num / den) / Math.log(1 + i);
    if (!Number.isFinite(n) || n < 0) return null;
  }
  const months = Math.ceil(n - 1e-9);
  return months > MAX_MONTHS ? null : months;
}

/**
 * Monthly amount needed to go from `current` to `target` in `months` months — Infinity when the
 * schedule leaves no contribution before then.
 */
export function requiredMonthly(current: number, target: number, months: number, annualReturnPct: number, schedule?: Schedule, nowMonth = currentMonth()): number {
  if (current >= target) return 0;
  if (months <= 0) return target - current;
  const i = monthlyRate(annualReturnPct);
  if (!everyMonth(schedule, nowMonth)) {
    // each contribution that goes in grows until the deadline: their weights add up
    let weight = 0;
    for (let k = 1; k <= months; k++) if (contributes(schedule!, addMonths(nowMonth, k))) weight += Math.pow(1 + i, months - k);
    return weight > 0 ? Math.max(0, (target - current * Math.pow(1 + i, months)) / weight) : Infinity;
  }
  if (Math.abs(i) < 1e-12) return (target - current) / months;
  const g = Math.pow(1 + i, months);
  return Math.max(0, ((target - current * g) * i) / (g - 1));
}

/** Balance at the end of each month, index 0 = today. */
export function projectBalance(current: number, monthly: number, annualReturnPct: number, months: number, schedule?: Schedule, nowMonth = currentMonth()): number[] {
  const i = monthlyRate(annualReturnPct);
  const out = [round2(current)];
  let v = current;
  for (let m = 1; m <= months; m++) {
    v = v * (1 + i) + (!schedule || contributes(schedule, addMonths(nowMonth, m)) ? monthly : 0);
    out.push(round2(v));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Accounts & balances
// ---------------------------------------------------------------------------

/** Debt accounts (cards, lines of credit, loans, mortgages) store what you owe; count it against net worth. */
export function signedBalance(account: Pick<Account, "type">, balance: number): number {
  return isDebt(account.type) ? -Math.abs(balance) : balance;
}

/** Most recent snapshot per account on or before `asOf`. */
export function latestBalances(balances: BalanceSnapshot[], asOf = todayISO()): Map<string, BalanceSnapshot> {
  const out = new Map<string, BalanceSnapshot>();
  for (const b of balances) {
    if (b.date > asOf) continue;
    const cur = out.get(b.accountId);
    if (!cur || b.date >= cur.date) out.set(b.accountId, b);
  }
  return out;
}

/** An account's check-ins up to `asOf`, oldest first */
const checkInsOf = (balances: BalanceSnapshot[], accountId: string, asOf: string) => balances.filter((b) => b.accountId === accountId && b.date <= asOf).sort(byDate);

/** What net worth reads: account balances, and the installments still to pay on purchases (a debt too) */
type WorthData = Pick<Dataset, "accounts" | "balances"> & Partial<Pick<Dataset, "plans" | "transactions">>;

/**
 * An account's story from its first check-in to this month: its balance at the end of each month (as typed,
 * what's owed for a debt; a month without a check-in keeps the one before), which months had one, and how
 * much it moved a month lately (over the last six months of check-ins; null with fewer than two months).
 */
export function accountHistory(balances: BalanceSnapshot[], accountId: string, nowMonth = currentMonth(), asOf = todayISO()) {
  const own = checkInsOf(balances, accountId, asOf);
  if (!own.length) return { start: null, values: [] as number[], checks: [] as number[], first: null, last: null, monthly: null };
  const first = own[0];
  const last = own[own.length - 1];
  const start = monthOf(first.date);
  const values: number[] = [];
  const checks: number[] = [];
  let k = 0; // the next check-in to go through
  let value = first.balance;
  for (let m = start, i = 0; m <= nowMonth; m = addMonths(m, 1), i++) {
    let checked = false;
    while (k < own.length && monthOf(own[k].date) <= m) {
      value = own[k++].balance;
      checked = true;
    }
    values.push(value);
    if (checked) checks.push(i);
  }
  // the earliest check-in within six months of the last one
  const from = own.find((b) => monthsBetween(monthOf(b.date), monthOf(last.date)) <= 6)!;
  const months = monthsBetween(monthOf(from.date), monthOf(last.date));
  const monthly = months > 0 ? round2((last.balance - from.balance) / months) : null;
  return { start, values, checks, first, last, monthly };
}

/**
 * Where an account is heading at its pace: a debt being paid down is paid off in some month (within 50 years);
 * otherwise what it's worth a year from now (what's owed, for a debt). Property that loses value follows that
 * instead of its past. Nothing to say without a pace.
 */
export function accountAhead(
  account: Pick<Account, "type" | "depreciation">,
  balance: number,
  monthly: number | null,
  nowMonth = currentMonth(),
): { paidOff: string } | { inYear: number } | null {
  if (account.type === "property" && account.depreciation > 0) {
    return { inYear: estimatedValue(account, { date: `${nowMonth}-01`, balance }, `${addMonths(nowMonth, 12)}-01`) };
  }
  if (monthly === null) return null;
  if (isDebt(account.type) && monthly < 0 && balance > 0) {
    const months = Math.ceil(balance / -monthly - 1e-9);
    if (months <= MAX_MONTHS) return { paidOff: addMonths(nowMonth, months) };
  }
  return { inYear: round2(Math.max(0, balance + 12 * monthly)) };
}

/** The months (YYYY-MM) with a check-in: a balance typed for any account that month. */
export function checkInMonths(balances: BalanceSnapshot[]): Set<string> {
  return new Set(balances.map((b) => monthOf(b.date)));
}

/** An account's last `count` balances, oldest first, as typed (what's owed, for a debt), and the change since the one before the latest (null with a single balance). */
export function balanceHistory(balances: BalanceSnapshot[], accountId: string, count = 12, asOf = todayISO()): { values: number[]; change: number | null } {
  const own = checkInsOf(balances, accountId, asOf);
  const values = own.slice(-count).map((b) => b.balance);
  const change = own.length > 1 ? round2(own[own.length - 1].balance - own[own.length - 2].balance) : null;
  return { values, change };
}

/**
 * What something that loses value (a car) is likely worth on `asOf`: its last recorded value less its
 * yearly depreciation since then, compounded. What a check-in starts from; the user types the real one.
 */
export function estimatedValue(account: Pick<Account, "depreciation">, last: Pick<BalanceSnapshot, "date" | "balance">, asOf = todayISO()): number {
  // in calendar months, so a year later it's lost exactly its yearly share
  const [y0, m0, d0] = last.date.split("-").map(Number);
  const [y1, m1, d1] = asOf.split("-").map(Number);
  const years = ((y1 - y0) * 12 + (m1 - m0) + (d1 - d0) / 30.44) / 12;
  if (!(account.depreciation > 0) || !(years > 0)) return last.balance;
  return round2(last.balance * (1 - Math.min(100, account.depreciation) / 100) ** years);
}

export function netWorth(ds: WorthData, asOf = todayISO()) {
  const latest = latestBalances(ds.balances, asOf);
  let assets = 0;
  // installments still to pay are owed just like a card balance (unless a plan says its card already counts them)
  let debts = installmentsOwed(ds, asOf);
  for (const a of ds.accounts) {
    const b = latest.get(a.id);
    if (!b) continue;
    const v = signedBalance(a, b.balance);
    if (v >= 0) assets += v;
    else debts += -v;
  }
  return { assets: round2(assets), debts: round2(debts), total: round2(assets - debts) };
}

/**
 * What the user could live on from their accounts today: bank accounts, cash and investments, minus
 * credit cards and lines of credit — not a home, a loan or a mortgage (see isLongTerm). The reserve the
 * runway and the reserve projection start from. null until such a balance has been recorded.
 */
export function accountsReserve(ds: Pick<Dataset, "accounts" | "balances">, asOf = todayISO()): number | null {
  const latest = latestBalances(ds.balances, asOf);
  let total = 0;
  let any = false;
  for (const a of ds.accounts) {
    const b = latest.get(a.id);
    if (!b || isLongTerm(a.type)) continue;
    any = true;
    total += signedBalance(a, b.balance);
  }
  return any ? round2(total) : null;
}

/**
 * How much net worth grew from one day to another. An account that was there before it was added (`hadBefore`) brings
 * its balance along: that's not growth, so it's left out and said apart (`brought`). Null when nothing was recorded
 * by the first day.
 */
export function worthChange(ds: WorthData, from: string, to: string): { change: number; brought: number } | null {
  if (!ds.balances.some((b) => b.date <= from)) return null;
  let brought = 0;
  for (const a of ds.accounts) {
    if (!a.hadBefore) continue;
    const [first] = checkInsOf(ds.balances, a.id, to);
    if (first && first.date > from) brought += signedBalance(a, first.balance);
  }
  return { change: round2(netWorth(ds, to).total - netWorth(ds, from).total - brought), brought: round2(brought) };
}

/** Month-end net worth for the last `count` months, carrying each account's last known balance forward. */
export function netWorthSeries(ds: WorthData, endMonth = currentMonth(), count = 12) {
  if (!ds.balances.length) return [];
  const first = monthOf(ds.balances.reduce((m, b) => (b.date < m ? b.date : m), ds.balances[0].date));
  const months = monthRange(endMonth, count).filter((m) => m >= first);
  return months.map((m) => {
    return { month: m, ...netWorth(ds, lastDayOf(m)) };
  });
}

/** What the given accounts grow by a month together: each at its own pace, going by its check-ins over the last `months` months. */
export function accountsMonthlyGrowth(ds: Pick<Dataset, "accounts" | "balances">, accountIds: string[], months = 6, today = todayISO()): number | null {
  if (!accountIds.length) return null;
  const since = `${addMonths(monthOf(today), -months)}-01`;
  let total = 0;
  let any = false;
  for (const id of accountIds) {
    const account = ds.accounts.find((a) => a.id === id);
    if (!account) continue;
    const lately = checkInsOf(ds.balances, id, today).filter((b) => b.date >= since);
    if (lately.length < 2) continue;
    const first = lately[0];
    const last = lately[lately.length - 1];
    const days = daysBetween(first.date, last.date);
    // two check-ins days apart say nothing about a month
    if (days < 20) continue;
    total += (signedBalance(account, last.balance) - signedBalance(account, first.balance)) / (days / 30.44);
    any = true;
  }
  return any ? round2(total) : null;
}

export interface CheckInStatus {
  /** Most recent check-in date across all accounts */
  last: string | null;
  /** This month's check-in date */
  dueDate: string;
  /** A check-in is due: we're past this month's check-in day and haven't checked in since */
  due: boolean;
  /** Active accounts whose latest balance is older than ~5 weeks */
  stale: Account[];
  nextDate: string;
}

export function checkInStatus(ds: Pick<Dataset, "accounts" | "balances" | "settings">, today = todayISO()): CheckInStatus {
  const day = pad(clamp(ds.settings.checkInDay || 1, 1, 28));
  const month = monthOf(today);
  const dueDate = `${month}-${day}`;
  const active = ds.accounts.filter((a) => !a.archived);
  const latest = latestBalances(ds.balances, today);
  const dates = active.flatMap((a) => latest.get(a.id)?.date ?? []).sort();
  const last = dates.at(-1) ?? null;
  const cutoff = addDays(today, -35);
  return {
    last,
    dueDate,
    due: active.length > 0 && today >= dueDate && (last === null || last < dueDate),
    stale: active.filter((a) => (latest.get(a.id)?.date ?? "") < cutoff),
    nextDate: today < dueDate ? dueDate : `${addMonths(month, 1)}-${day}`,
  };
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

/** What a goal has today: its linked accounts' balances, or the amount tracked by hand. */
export function goalCurrent(ds: Pick<Dataset, "accounts" | "balances">, goal: Goal, asOf = todayISO()): number {
  if (!goal.accountIds.length) return goal.saved;
  const latest = latestBalances(ds.balances, asOf);
  let total = 0;
  for (const id of goal.accountIds) {
    const account = ds.accounts.find((a) => a.id === id);
    const b = latest.get(id);
    if (account && b && !isDebt(account.type)) total += b.balance;
  }
  return round2(total);
}

export interface PlanInput {
  current: number;
  target: number;
  monthly: number;
  annualReturn: number;
  /** YYYY-MM-DD or "" */
  targetDate: string;
  /** When the contributions go in; every month from now when absent */
  schedule?: Schedule;
}

export interface GoalPlan extends PlanInput {
  remaining: number;
  progress: number;
  /** Months until reached from now; null = never at this pace */
  months: number | null;
  /** YYYY-MM the goal is reached; null = never */
  eta: string | null;
  /** Months left until the deadline (null = no deadline) */
  monthsToDeadline: number | null;
  /** Monthly amount needed to make the deadline (null = no deadline) */
  requiredMonthly: number | null;
  /** null when there is no deadline */
  onTrack: boolean | null;
  achieved: boolean;
}

export function planGoal(input: PlanInput, today = todayISO()): GoalPlan {
  const { current, target, monthly, annualReturn, targetDate, schedule } = input;
  const achieved = current >= target && target > 0;
  const nowMonth = monthOf(today);
  const months = monthsToTarget(current, target, monthly, annualReturn, schedule, nowMonth);
  const eta = months === null ? null : addMonths(nowMonth, months);
  const monthsToDeadline = targetDate ? Math.max(0, monthsBetween(nowMonth, monthOf(targetDate))) : null;
  const needed = monthsToDeadline === null ? null : requiredMonthly(current, target, monthsToDeadline, annualReturn, schedule, nowMonth);
  // no contribution before the deadline: nothing per month would make it
  const required = needed === null || !Number.isFinite(needed) ? null : round2(needed);
  const onTrack = targetDate ? achieved || (eta !== null && eta <= monthOf(targetDate)) : null;
  return {
    ...input,
    remaining: round2(Math.max(0, target - current)),
    progress: target > 0 ? Math.min(1, Math.max(0, current / target)) : 0,
    months,
    eta,
    monthsToDeadline,
    requiredMonthly: required,
    onTrack,
    achieved,
  };
}

/**
 * When a goal's contributions go in. Waiting for another goal: from the month after that one is
 * reached — at once if it already is, never if it's paused or won't be reached (or if the two wait for
 * each other). Otherwise from its start month, or now. Its paused months are skipped either way.
 * (A goal it waits for that's been deleted no longer holds it back.)
 */
export function goalSchedule(
  ds: Pick<Dataset, "accounts" | "balances" | "goals">,
  goal: Pick<Goal, "id" | "startMonth" | "afterGoalId" | "pausedMonths">,
  today = todayISO(),
  /** the goals gone through on the way here: two waiting for each other never start */
  seen: ReadonlySet<string> = new Set(),
): Schedule {
  const nowMonth = monthOf(today);
  const paused = goal.pausedMonths;
  const other = goal.afterGoalId ? ds.goals.find((g) => g.id === goal.afterGoalId && g.id !== goal.id) : undefined;
  if (other) {
    if (seen.has(other.id) || other.status === "paused") return { start: null, paused };
    if (other.status === "achieved") return { start: nowMonth, paused };
    const plan = goalPlanFor(ds, other, today, new Set([...seen, goal.id]));
    if (plan.achieved) return { start: nowMonth, paused };
    return { start: plan.eta ? addMonths(plan.eta, 1) : null, paused };
  }
  return { start: goal.startMonth > nowMonth ? goal.startMonth : nowMonth, paused };
}

/** A goal as it stands: what it has, and when it's reached at its contribution */
export function goalPlanFor(ds: Pick<Dataset, "accounts" | "balances" | "goals">, goal: Goal, today = todayISO(), seen: ReadonlySet<string> = new Set()): GoalPlan {
  return planGoal(
    {
      current: goalCurrent(ds, goal, today),
      target: goal.target,
      monthly: goal.monthlyContribution,
      annualReturn: goal.annualReturn,
      targetDate: goal.targetDate,
      schedule: goalSchedule(ds, goal, today, seen),
    },
    today,
  );
}

/** Goals waiting for `goal`, directly or through others — it can't wait for any of them in turn. */
export function goalsWaitingFor(goals: Goal[], goalId: string): Set<string> {
  const out = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const g of goals) {
      if (!out.has(g.id) && (g.afterGoalId === goalId || out.has(g.afterGoalId))) {
        out.add(g.id);
        grew = true;
      }
    }
  }
  return out;
}

/** Average monthly spending marked "superfluous" over the previous `n` complete months that have any expense. */
export function avgSuperfluous(ds: Pick<Dataset, "transactions">, today = todayISO(), n = 3): number {
  const months = monthRange(addMonths(monthOf(today), -1), n);
  const superfluous = ds.transactions.filter((t) => t.priority === "superfluous" && months.includes(monthOf(t.date)));
  return round2(Math.max(0, sum(superfluous, (t) => t.amount) / Math.max(1, monthsUsed(ds, months))));
}

/**
 * Goal contributions against what's there to save each month. The yardstick is the budget's
 * planned savings (income − planned spending), the number the user set out to save; without a
 * budget, what was actually saved lately. The actual average comes along either way, as a check.
 */
export function savingsPlan(ds: Dataset, month = currentMonth(), today = todayISO()) {
  const open = ds.goals.filter((g) => g.status === "active" && !goalPlanFor(ds, g, today).achieved);
  const schedules = new Map(open.map((g) => [g.id, goalSchedule(ds, g, today)]));
  // only the goals that get their contribution this month count against this month's savings
  const active = open.filter((g) => contributes(schedules.get(g.id)!, month));
  /** open goals with nothing going in this month: starting later (`from`; null = not before the goal they wait for), or skipping it */
  const waiting = open
    .filter((g) => !contributes(schedules.get(g.id)!, month))
    .map((g) => {
      const { start } = schedules.get(g.id)!;
      return { goal: g, from: start !== null && start > month ? start : null, skipping: start !== null && start <= month };
    });
  const allocated = round2(sum(active, (g) => g.monthlyContribution));
  const s = summarizeMonth(ds, month);
  const planned = s.budgetTotal > 0 && s.income.net > 0 ? { saved: round2(s.income.net - usualPlan(s)), income: s.income.net, spending: usualPlan(s) } : null;
  const r = recentAverages(ds, month);
  // full months only: with none, recentAverages falls back on the plan, which isn't "actual"
  const actual = r.months > 0 && r.income > 0 ? r : null;
  const basis = planned?.saved ?? actual?.saved ?? null;
  return { active, waiting, allocated, planned, actual, basis, free: basis === null ? null : round2(basis - allocated) };
}
