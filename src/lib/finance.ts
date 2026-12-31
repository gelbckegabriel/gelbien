/**
 * Pure analytics over a Dataset. Everything the dashboard, budget page and AI
 * context need is computed here so it can be unit-tested without React.
 */
import { chargesBetween, committedBills, type BillsData } from "./bills";
import { OTHER_COLOR, REST_COLOR } from "./defaults";
import { isAutomatic, moneyUse } from "./money-goes";
import { EVERY_MONTH, rowsFor } from "./plan-months";
import { commitmentsIn, planPaymentTest } from "./plans";
import type { BudgetLine, Category, Cycle, Dataset, IncomeLine, MoneyIn, Priority, Subscription, Transaction } from "./types";
import { addDays, addMonths, addTo, compare, dayOf, daysInMonth, lastDayOf, monthOf, monthRange, normalize, pad, round2, sum, todayISO } from "./utils";
import { past, under, waysOf, type Ways } from "./ways";

export type BudgetStatus = "within" | "attention" | "exact" | "over" | "none";

/** What shows as 100% of a limit, without going over: the limit used to the dollar, nothing to watch out for. */
const EXACT_FROM = 0.995;

export function budgetStatus(spent: number, budget: number, warnAt = 0.85): BudgetStatus {
  if (budget <= 0) return "none";
  if (spent > budget) return "over";
  if (spent >= budget * EXACT_FROM) return "exact";
  if (spent >= budget * warnAt) return "attention";
  return "within";
}

export function txInMonth(transactions: Transaction[], month: string): Transaction[] {
  return transactions.filter((t) => monthOf(t.date) === month);
}

/**
 * What one category's spending in a month went to, by subcategory ("" for none), biggest first. Only what
 * counts against its limit: installments and loan payments are the Commitments line's, like `own`.
 */
export function subcategorySpend(ds: Pick<Dataset, "transactions" | "plans">, month: string, category: string): { name: string; amount: number; count: number }[] {
  const paysPlan = planPaymentTest(ds.plans);
  const by = new Map<string, { amount: number; count: number }>();
  for (const t of txInMonth(ds.transactions, month)) {
    if (t.category !== category || paysPlan(t)) continue;
    const cur = by.get(t.subcategory) ?? { amount: 0, count: 0 };
    cur.amount += t.amount;
    cur.count += 1;
    by.set(t.subcategory, cur);
  }
  return [...by]
    .map(([name, v]) => ({ name, amount: round2(v.amount), count: v.count }))
    .filter((s) => s.amount !== 0)
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}

/** Money that came in during a month on top of the planned income (gifts, side jobs…), newest first. */
export function moneyInFor(entries: MoneyIn[] | undefined, month: string): MoneyIn[] {
  return (entries ?? []).filter((m) => monthOf(m.date) === month);
}

/**
 * What a month's extra money (see MoneyIn) does when nobody says where it goes: it covers the categories that went over
 * their limit, the biggest overspending first, and what's left is saved, with what was to be saved anyway (`kept`).
 */
export function coverOverspending(overs: { name: string; over: number }[], extra: number, kept = 0) {
  const covered = new Map<string, number>();
  let left = Math.max(0, extra);
  for (const o of [...overs].filter((o) => o.over > 0).sort((a, b) => b.over - a.over || a.name.localeCompare(b.name))) {
    if (left <= 0) break;
    const take = round2(Math.min(o.over, left));
    covered.set(o.name, take);
    left = round2(left - take);
  }
  return { covered, used: round2(Math.max(0, extra) - left), saved: round2(left + kept) };
}

/** What covers a month's overspending, and what's saved (coverOverspending) */
export type Cover = ReturnType<typeof coverOverspending>;

/**
 * How much of a month's spending extra money paid for: in each category what it was given goes first, then what covered it.
 * Installments and loans aren't in it: they don't count against a category's limit, which is what it's given.
 */
export function paidByExtra(categories: Pick<CategorySpend, "name" | "own">[], given: Record<string, number>, covered: ReadonlyMap<string, number>): number {
  return round2(sum(categories, (c) => extraIn(c, given, covered)));
}
const extraIn = (c: Pick<CategorySpend, "name" | "own">, given: Record<string, number>, covered: ReadonlyMap<string, number>) => Math.min(Math.max(0, c.own), (given[c.name] ?? 0) + (covered.get(c.name) ?? 0));

/** The limits a month goes by (see plan-months.ts): its own, or the ones for every month as they were then */
export function effectiveBudget(budgets: BudgetLine[], month: string): { lines: Record<string, number>; isOverride: boolean } {
  const rows = rowsFor(budgets, month);
  const lines: Record<string, number> = {};
  for (const b of rows) if (b.amount > 0) lines[b.category] = (lines[b.category] ?? 0) + b.amount;
  return { lines, isOverride: rows[0]?.month === month };
}

/**
 * A month's limits with what its money in gave them (money-goes.ts), and what the rest of that money is for. Without a
 * plan there's nothing to raise: what was for a category is only saved.
 */
export function monthLimits(ds: Pick<Dataset, "budgets" | "moneyIn">, month: string) {
  const { lines: base, isOverride } = effectiveBudget(ds.budgets, month);
  const { given, pool, kept } = moneyUse(moneyInFor(ds.moneyIn, month));
  if (!Object.keys(base).length) return { lines: base, base, isOverride, given: {}, pool, kept: round2(kept + sum(Object.values(given), (n) => n)) };
  const lines = { ...base };
  for (const [name, n] of Object.entries(given)) lines[name] = round2((lines[name] ?? 0) + n);
  return { lines, base, isOverride, given, pool, kept };
}

/** What each category has to spend in a month: its limit, and what extra money covers past it. They add up to budgetTotal, without the commitments. */
export const limitsOf = (s: Pick<MonthSummary, "byCategory" | "cover">): Record<string, number> => Object.fromEntries(s.byCategory.filter((c) => c.budget > 0).map((c) => [c.name, round2(c.budget + (s.cover.covered.get(c.name) ?? 0))]));

/** A month's whole plan: its limits, with installments and loans on top. 0 without limits (no plan to keep to). */
function planTotal(lines: Record<string, number>, commitments: number): number {
  const limits = sum(Object.values(lines), (limit) => limit);
  return limits > 0 ? round2(limits + commitments) : 0;
}

/** The month's own income when it has one, else the usual one as it was then */
export function effectiveIncome(incomes: IncomeLine[], month: string): IncomeLine {
  return rowsFor(incomes, month)[0] ?? { month: EVERY_MONTH, gross: 0, net: 0, note: "" };
}

/** How many times a month each cycle is charged */
const CYCLE_FACTOR: Record<Cycle, number> = {
  weekly: 52 / 12,
  monthly: 1,
  bimonthly: 1 / 2,
  quarterly: 1 / 3,
  semiannual: 1 / 6,
  annual: 1 / 12,
};

/** What a recurring payment comes to a month, whatever its cycle */
export function monthlyCost(sub: Pick<Subscription, "amount" | "cycle">): number {
  return sub.amount * (CYCLE_FACTOR[sub.cycle] ?? 1);
}

export interface CategorySpend {
  name: string;
  color: string;
  icon: string;
  /** everything that went to this category (where the money went) */
  spent: number;
  /** of `spent`, what paid installments and loans — those count on the budget's Commitments line */
  committed: number;
  /** what counts against the limit: `spent` less `committed` */
  own: number;
  budget: number;
  /** budget − own */
  remaining: number;
  /** own / budget (0 when no budget) */
  used: number;
  /** spent / month total */
  share: number;
  status: BudgetStatus;
  count: number;
}

export interface MonthSummary {
  month: string;
  days: number;
  /** Days of the month that have happened (full month for past months). */
  elapsed: number;
  daysLeft: number;
  isCurrent: boolean;
  isPast: boolean;
  isFuture: boolean;
  total: number;
  count: number;
  dailyAvg: number;
  fixed: number;
  variable: number;
  byCategory: CategorySpend[];
  /** the budget's Commitments line: what installments and loans take this month, and what's been logged for them */
  commitments: { planned: number; paid: number; extra: number };
  byPriority: Record<Priority, number>;
  largest: Transaction | null;
  daily: number[];
  /**
   * the categories' limits plus the month's commitments (0 without limits), and what extra money added to them: what it was
   * said to go to, and what it covered. What it paid for isn't overspending, so it's never "over the budget" here either
   */
  budgetTotal: number;
  budgetIsOverride: boolean;
  remaining: number;
  /** what money in gave categories this month: it's in their limits, and in budgetTotal */
  given: Record<string, number>;
  givenTotal: number;
  /** the money in that covers overspending by itself, and what's to be saved whatever happens */
  pool: number;
  kept: number;
  /** what the pool covers, by category, and what's saved */
  cover: Cover;
  /** of what was spent, what extra money paid for: the rest came out of the income */
  paidByExtra: number;
  /** the planned income (Budget page) */
  income: IncomeLine;
  /** money in on top of it this month (gifts, side jobs…): see MoneyIn */
  extra: number;
  /** the planned income plus the extra */
  received: number;
  /** what came in minus what was spent */
  saved: number;
  savingsRate: number;
  superfluousShare: number;
  perDayLeft: number;
}

export function categoryLookup(categories: Category[]) {
  const map = new Map(categories.map((c) => [c.name, c]));
  return (name: string) => map.get(name);
}

/** Where `month` stands as of `today`: over, going on or still to come. Today counts as one of the days left. */
function monthPosition(month: string, today: string) {
  const days = daysInMonth(month);
  const thisMonth = monthOf(today);
  if (month < thisMonth) return { days, elapsed: days, daysLeft: 0, isCurrent: false, isPast: true, isFuture: false };
  if (month > thisMonth) return { days, elapsed: 0, daysLeft: days, isCurrent: false, isPast: false, isFuture: true };
  const elapsed = dayOf(today);
  return { days, elapsed, daysLeft: days - elapsed + 1, isCurrent: true, isPast: false, isFuture: false };
}

/** Every category with spending or a limit, the most spent first. `txs` are the month's, `total` what they add up to. */
function spendByCategory(ds: Dataset, txs: Transaction[], limits: Record<string, number>, total: number): CategorySpend[] {
  const lookup = categoryLookup(ds.categories);
  const paysPlan = planPaymentTest(ds.plans);
  const warnAt = ds.settings.warnAt || 0.85;
  const by = new Map<string, { spent: number; committed: number; count: number }>();
  for (const t of txs) {
    const cur = by.get(t.category) ?? { spent: 0, committed: 0, count: 0 };
    cur.spent += t.amount;
    if (paysPlan(t)) cur.committed += t.amount;
    cur.count += 1;
    by.set(t.category, cur);
  }
  const names = new Set([...by.keys(), ...Object.keys(limits).filter((name) => limits[name] > 0)]);
  return [...names]
    .map((name): CategorySpend => {
      const spent = round2(by.get(name)?.spent ?? 0);
      const committed = round2(by.get(name)?.committed ?? 0);
      const own = round2(spent - committed);
      const budget = round2(limits[name] ?? 0);
      return {
        name,
        color: lookup(name)?.color ?? OTHER_COLOR,
        icon: lookup(name)?.icon ?? "Package",
        spent,
        committed,
        own,
        budget,
        remaining: round2(budget - own),
        used: budget > 0 ? own / budget : 0,
        share: total > 0 ? spent / total : 0,
        status: budgetStatus(own, budget, warnAt),
        count: by.get(name)?.count ?? 0,
      };
    })
    .sort((a, b) => b.spent - a.spent || b.budget - a.budget || a.name.localeCompare(b.name));
}

/** One month, added up every way the pages need it. */
export function summarizeMonth(ds: Dataset, month: string, today = todayISO()): MonthSummary {
  const position = monthPosition(month, today);
  const { days, elapsed, daysLeft } = position;
  const txs = txInMonth(ds.transactions, month);
  const total = round2(sum(txs, (t) => t.amount));

  const byPriority: Record<Priority, number> = { essential: 0, important: 0, superfluous: 0 };
  const daily = new Array<number>(days).fill(0);
  let fixed = 0;
  let variable = 0;
  for (const t of txs) {
    byPriority[t.priority] += t.amount;
    if (t.type === "fixed") fixed += t.amount;
    else variable += t.amount;
    const day = dayOf(t.date);
    if (day >= 1 && day <= days) daily[day - 1] += t.amount;
  }

  const { lines: limits, isOverride, given, pool, kept } = monthLimits(ds, month);
  // installments and loans are a line of their own, on top of the categories' limits
  const commitments = commitmentsIn(ds, month);
  const byCategory = spendByCategory(ds, txs, limits, total);
  const cover = coverOverspending(byCategory.filter((c) => c.budget > 0).map((c) => ({ name: c.name, over: round2(c.own - c.budget) })), pool, kept);
  const budgetTotal = round2(planTotal(limits, commitments.planned) + cover.used);
  const income = effectiveIncome(ds.incomes, month);
  const extra = round2(sum(moneyInFor(ds.moneyIn, month), (m) => m.amount));
  const received = round2(income.net + extra);
  const saved = round2(received - total);

  return {
    month,
    ...position,
    total,
    count: txs.length,
    dailyAvg: elapsed > 0 ? total / elapsed : 0,
    fixed: round2(fixed),
    variable: round2(variable),
    byCategory,
    commitments,
    byPriority: { essential: round2(byPriority.essential), important: round2(byPriority.important), superfluous: round2(byPriority.superfluous) },
    largest: txs.reduce<Transaction | null>((most, t) => (!most || t.amount > most.amount ? t : most), null),
    daily: daily.map(round2),
    budgetTotal,
    budgetIsOverride: isOverride,
    given,
    givenTotal: round2(sum(Object.values(given), (n) => n)),
    pool,
    kept,
    cover,
    paidByExtra: paidByExtra(byCategory, given, cover.covered),
    remaining: round2(budgetTotal - total),
    income,
    extra,
    received,
    saved,
    savingsRate: received > 0 ? saved / received : 0,
    superfluousShare: total > 0 ? byPriority.superfluous / total : 0,
    perDayLeft: daysLeft > 0 ? (budgetTotal - total) / daysLeft : 0,
  };
}

interface FixedCost {
  /** day of the month */
  day: number;
  amount: number;
  /** null: an installment or loan payment, kept apart from every category's limit */
  category: string | null;
}

/**
 * What goes out on a day that's known in `month`: bills and loan payments (the day they were paid, or are
 * due) and fixed costs typed by hand. Once the month is over, a charge nobody logged didn't happen.
 */
function fixedCosts(ds: BillsData, month: string, today: string): FixedCost[] {
  const last = lastDayOf(month);
  const out: FixedCost[] = [];
  const paysPlan = planPaymentTest(ds.plans);
  /** expenses already in `out`: one can pay two charges */
  const counted = new Set<string>();
  const addExpense = (t: Transaction, isPlan: boolean) => {
    if (counted.has(t.id)) return;
    counted.add(t.id);
    out.push({ day: dayOf(t.date), amount: t.amount, category: isPlan ? null : t.category });
  };
  for (const c of chargesBetween(ds, `${month}-01`, last)) {
    if (c.paid) {
      if (monthOf(c.paid.date) === month) addExpense(c.paid, !!c.plan || paysPlan(c.paid));
    } else if (last >= today) {
      // still to come, or due and not logged yet
      out.push({ day: dayOf(c.date), amount: c.sub.amount, category: c.plan ? null : c.sub.category });
    }
  }
  // fixed costs and bill payments not matched above (rent typed in as a fixed expense, next month's bill paid early)
  for (const t of txInMonth(ds.transactions, month)) if (t.type === "fixed" || t.billId) addExpense(t, paysPlan(t));
  return out;
}

/**
 * Spending on plan, day by day (cumulative; index 0 = day 1): recurring bills and other fixed costs
 * on the day they land, and the rest of each category's limit spread evenly over the month — so rent
 * on the 1st is a step at the start, not "overspending" for three weeks. A bill already logged counts
 * where and as much as it went out (not at all if that was in another month), one still to come on
 * its due day. A fixed cost bigger than its limit (or in a category without one) still counts in
 * full. Installments and loan payments land on their day too, but on the Commitments line: they don't
 * use up their category's limit. Empty without a budget.
 */
export function expectedPace(ds: BillsData, month: string, budget: Record<string, number>, today = todayISO()): number[] {
  const days = daysInMonth(month);
  if (!Object.values(budget).some((limit) => limit > 0)) return [];
  const steps = new Array<number>(days).fill(0);
  const fixedBy = new Map<string, number>();
  for (const c of fixedCosts(ds, month, today)) {
    steps[c.day - 1] += c.amount;
    if (c.category !== null) addTo(fixedBy, c.category, c.amount);
  }
  // what the fixed costs leave of each limit, a bit every day
  const even = sum(Object.entries(budget), ([category, limit]) => Math.max(0, limit - Math.max(0, fixedBy.get(category) ?? 0))) / days;
  let run = 0;
  return steps.map((step) => round2((run += step + even)));
}

/** expectedPace by category: what each limit would have seen spent by `day` (its bills on their day, the rest spread evenly). */
export function categoryPace(ds: BillsData, month: string, budget: Record<string, number>, day: number, today = todayISO()): Map<string, number> {
  const days = daysInMonth(month);
  const costs = fixedCosts(ds, month, today);
  return new Map(
    Object.entries(budget)
      .filter(([, limit]) => limit > 0)
      .map(([category, limit]) => {
        const own = costs.filter((c) => c.category === category);
        const rest = Math.max(0, limit - Math.max(0, sum(own, (c) => c.amount)));
        return [category, round2(sum(own.filter((c) => c.day <= day), (c) => c.amount) + (rest / days) * day)];
      }),
  );
}

/** Cumulative spend by day vs. the planned pace (see expectedPace), plus last month for context. */
export function paceSeries(ds: Dataset, month: string, today = todayISO()) {
  const s = summarizeMonth(ds, month, today);
  const prev = summarizeMonth(ds, addMonths(month, -1), today);
  const pace = expectedPace(ds, month, limitsOf(s), today);
  let run = 0;
  let prevRun = 0;
  return Array.from({ length: s.days }, (_, i) => {
    run += s.daily[i];
    prevRun += prev.daily[i] ?? 0;
    const day = i + 1;
    return {
      day,
      actual: day <= s.elapsed ? round2(run) : null,
      pace: pace[i] ?? null,
      last: i < prev.days ? round2(prevRun) : null,
    };
  });
}

export interface TrendPoint {
  month: string;
  spent: number;
  /** planned income plus the month's money in */
  income: number;
  /** of which money in (one-offs: left out of the usual averages) */
  extra: number;
  saved: number;
}

/** What was spent and what came in, month by month, for `count` months up to `endMonth` */
export function trend(ds: Dataset, endMonth: string, count = 12): TrendPoint[] {
  const totals = new Map<string, number>();
  for (const t of ds.transactions) addTo(totals, monthOf(t.date), t.amount);
  const extras = new Map<string, number>();
  for (const m of ds.moneyIn ?? []) addTo(extras, monthOf(m.date), m.amount);
  return monthRange(endMonth, count).map((month) => {
    const spent = round2(totals.get(month) ?? 0);
    const extra = round2(extras.get(month) ?? 0);
    const income = round2(effectiveIncome(ds.incomes, month).net + extra);
    return { month, spent, income, extra, saved: round2(income - spent) };
  });
}

/** Category × month matrix for a calendar year (the old "Resumo Anual" tab). */
export function yearMatrix(ds: Dataset, year: number) {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
  const cells = new Map<string, number[]>();
  for (const t of ds.transactions) {
    if (!t.date.startsWith(`${year}-`)) continue;
    const row = cells.get(t.category) ?? new Array<number>(12).fill(0);
    row[Number(t.date.slice(5, 7)) - 1] += t.amount;
    cells.set(t.category, row);
  }
  const order = new Map(ds.categories.map((c) => [c.name, c.order]));
  const rows = [...cells.entries()]
    .map(([name, values]) => ({ name, values: values.map(round2), total: round2(sum(values, (v) => v)) }))
    .sort((a, b) => (order.get(a.name) ?? 999) - (order.get(b.name) ?? 999));
  const monthTotals = months.map((_, i) => round2(sum(rows, (r) => r.values[i])));
  const activeMonths = monthTotals.filter((v) => v > 0).length;
  const yearTotal = round2(sum(monthTotals, (v) => v));
  return {
    months,
    rows,
    monthTotals,
    yearTotal,
    activeMonths,
    /** Same rule as the spreadsheet: divide by months that actually have spending. */
    monthlyAverage: activeMonths ? round2(yearTotal / activeMonths) : 0,
    max: Math.max(0, ...rows.flatMap((r) => r.values)),
  };
}

export interface BudgetStreak {
  /** finished months in a row that stayed within their plan, up to the month shown (or the last one finished) */
  count: number;
  /** how many of the last `window` months did, out of the ones that can be judged */
  kept: number;
  judged: number;
}

/**
 * Months in a row within budget. A month counts once it's over, judged like everywhere else: all that was
 * spent against its whole plan. One without a plan or anything logged can't be judged, and ends the streak;
 * neither can a first month started after its first week, which would pass with half its spending missing.
 */
export function budgetStreak(ds: Dataset, month: string, today = todayISO(), window = 12): BudgetStreak {
  const spent = new Map<string, number>();
  let first = "";
  for (const t of ds.transactions) {
    addTo(spent, monthOf(t.date), t.amount);
    if (!first || t.date < first) first = t.date;
  }
  const from = first && dayOf(first) > 7 ? addMonths(monthOf(first), 1) : monthOf(first);
  /** null: it can't be judged */
  const within = (m: string): boolean | null => {
    if (!first || m < from || !spent.has(m)) return null;
    const plan = planTotal(monthLimits(ds, m).lines, commitmentsIn(ds, m).planned);
    if (!(plan > 0)) return null;
    const total = round2(spent.get(m)!);
    // past it, extra money may have paid for that: worked out only then, since it goes by category
    return total <= plan || (moneyInFor(ds.moneyIn, m).some(isAutomatic) && total <= summarizeMonth(ds, m, today).budgetTotal);
  };
  const finished = addMonths(monthOf(today), -1);
  const out: BudgetStreak = { count: 0, kept: 0, judged: 0 };
  let running = true;
  for (let m = month < finished ? month : finished, i = 0; i < window || running; m = addMonths(m, -1), i++) {
    const ok = within(m);
    running = running && ok === true;
    if (running) out.count++;
    if (i < window && ok !== null) {
      out.judged++;
      if (ok) out.kept++;
    }
  }
  return out;
}

/** What extra money adds to a month's plan: what it was said to go to, and what it covered */
export const extraPlan = (s: Pick<MonthSummary, "givenTotal" | "cover">) => round2(s.givenTotal + s.cover.used);
/** A month's plan as it would be without any extra money: what a usual month takes */
export const usualPlan = (s: Pick<MonthSummary, "budgetTotal" | "givenTotal" | "cover">) => round2(s.budgetTotal - extraPlan(s));

/** Average monthly spend and saving over the last `n` complete months that have data. */
export function recentAverages(ds: Dataset, month: string, n = 3) {
  const points = trend(ds, addMonths(month, -1), 12).filter((p) => p.spent > 0).slice(-n);
  if (!points.length) {
    // no full month recorded yet: this month's plan stands in
    const s = summarizeMonth(ds, month);
    const spent = usualPlan(s) || s.total;
    return { spent, saved: s.income.net - spent, income: s.income.net, months: 0, from: month, to: month, missingIncome: s.income.net <= 0 };
  }
  // the usual month: one-off money in (a gift) would make the plan count on it again
  return {
    spent: round2(sum(points, (p) => p.spent) / points.length),
    saved: round2(sum(points, (p) => p.saved - p.extra) / points.length),
    income: round2(sum(points, (p) => p.income - p.extra) / points.length),
    months: points.length,
    /** the months averaged */
    from: points[0].month,
    to: points[points.length - 1].month,
    /** some of them have no income set, so the average saving is understated */
    missingIncome: points.some((p) => p.income - p.extra <= 0),
  };
}

/**
 * How many months the reserve would cover a month's cost (see runwayCost) if your income stopped: the
 * yardstick for an emergency fund (three to six months is the usual advice). null with no cost to measure by.
 */
export function runway(reserve: number, monthly: number): number | null {
  return monthly > 0 ? Math.max(0, reserve) / monthly : null;
}

/** Plans run a little optimistic: the runway counts on the budget plus this share. */
export const RUNWAY_MARGIN = 0.1;

/**
 * What a month costs, for the runway: the budget (category limits and commitments) plus a margin — steadier
 * than actual months, which swing with one-offs. Without a budget, the average of the last full months.
 */
export function runwayCost(ds: Dataset, month: string, s = summarizeMonth(ds, month)) {
  return s.budgetTotal > 0
    ? { monthly: round2(usualPlan(s) * (1 + RUNWAY_MARGIN)), planned: true }
    : { monthly: recentAverages(ds, month).spent, planned: false };
}

// ---------------------------------------------------------------------------
// Month-end forecast
// ---------------------------------------------------------------------------

/** Day-to-day spending: not a bill payment, not a fixed cost */
const dayToDay = (t: Transaction) => !t.billId && t.type !== "fixed";

/** Day-to-day spending of each day of `month`, up to day `upTo` */
function dayToDayDays(ds: Pick<Dataset, "transactions">, month: string, upTo = daysInMonth(month)): number[] {
  const days = new Array<number>(upTo).fill(0);
  for (const t of txInMonth(ds.transactions, month)) {
    const d = dayOf(t.date);
    if (d <= upTo && dayToDay(t)) days[d - 1] += t.amount;
  }
  return days;
}

export interface MonthForecast {
  /** spent by the end of the month, most likely, and the usual range around it */
  end: number;
  low: number;
  high: number;
  spent: number;
  /** bills still to pay this month (or due and not logged) */
  billsDue: number;
  /** what a day left usually takes, day to day: with the bills and what's spent it comes to `end` */
  usualDaily: number;
  daysLeft: number;
  /** all the ways it could end, how many days they're worked out from, and what's sure to be spent; `whole`: the same for a whole month of them, from nothing spent */
  ways: Ways | null;
  sample: number;
  certain: number;
  whole: Ways | null;
  /** cumulative spending from today (day `from`) to the last day; index 0 = today */
  path: { day: number; value: number; low: number; high: number }[];
}

/**
 * Where the current month is heading: what's spent so far, the bills still due on their days (one due and
 * not logged yet counts tomorrow), and what the days left take day to day (no bills or fixed costs). That's worked out
 * from the days of the last three months with any spending — this month's own when there's no history yet: every way they
 * could follow each other (ways.ts). It's heading for the middle one, with as many over it as under it, not for their
 * average: a few very big days put that where almost no month ends. Two in three of them end in the likely range. Null
 * for any month but the current one, or with nothing to go on.
 */
export function monthForecast(ds: Dataset, month: string, today = todayISO(), skipped: ReadonlySet<string> = new Set()): MonthForecast | null {
  const s = summarizeMonth(ds, month, today);
  if (!s.isCurrent) return null;
  const history = monthRange(addMonths(month, -1), 12)
    .filter((m) => txInMonth(ds.transactions, m).length > 0)
    .slice(-3);
  // this month alone says little until a few days have gone by
  const sample = history.length ? history.flatMap((m) => dayToDayDays(ds, m)) : s.elapsed >= 5 ? dayToDayDays(ds, month, s.elapsed) : [];
  if (!sample.length) return null;
  const left = s.days - s.elapsed;
  const ways = waysOf(sample, left);

  const bills = new Array<number>(s.days).fill(0);
  for (const c of committedBills(ds, month, today, skipped)) {
    const day = Math.min(s.days, Math.max(dayOf(c.date), s.elapsed + 1));
    bills[day - 1] += c.sub.amount;
  }
  const path: MonthForecast["path"] = [];
  let certain = s.total; // spent, plus the bills
  for (let day = s.elapsed; day <= s.days; day++) {
    if (day > s.elapsed) certain += bills[day - 1];
    const by = ways[day - s.elapsed - 1];
    const at = (part: number) => round2(certain + (by ? under(by, part) : 0));
    path.push({ day, value: at(1 / 2), low: at(1 / 6), high: at(5 / 6) });
  }
  const last = path[path.length - 1];
  return {
    end: last.value,
    low: last.low,
    high: last.high,
    spent: s.total,
    billsDue: round2(sum(bills, (v) => v)),
    usualDaily: left ? round2((last.value - certain) / left) : 0,
    daysLeft: left,
    ways: left ? past(ways[left - 1], certain) : null,
    sample: sample.length,
    certain: round2(certain),
    whole: left ? waysOf(sample, s.days)[s.days - 1] : null,
    path,
  };
}

// ---------------------------------------------------------------------------
// Your week, where the income goes (dashboard)
// ---------------------------------------------------------------------------

/** The day of the week of a date (0 = Sunday) */
const dowOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

export interface WeekDay {
  /** 0 = Sunday */
  dow: number;
  /** spent on an average one of these days */
  avg: number;
  superfluous: number;
  /** avg − superfluous */
  rest: number;
}

export interface WeekRhythm {
  from: string;
  to: string;
  /** whole weeks the averages cover (rounded down) */
  weeks: number;
  days: WeekDay[];
  /** the weekday with the most spending */
  priciest: number;
  /** the weekday with the most superfluous spending, and the one with the least (null without any) */
  superPeak: number | null;
  superLow: number | null;
}

/**
 * An average day of the week over the `weeks` up to `end` (or from the first expense, if later): day-to-day
 * spending only, so rent on the 1st doesn't make one weekday look expensive. Null with under two weeks of history.
 */
export function weekRhythm(ds: Pick<Dataset, "transactions">, end: string, weeks = 26): WeekRhythm | null {
  if (!ds.transactions.length) return null;
  const first = ds.transactions.reduce((m, t) => (t.date < m ? t.date : m), ds.transactions[0].date);
  const start = addDays(end, -(weeks * 7 - 1));
  const from = first > start ? first : start;
  if (from > end) return null;
  /** how many of each weekday there were */
  const count = new Array<number>(7).fill(0);
  let span = 0;
  for (let d = from; d <= end; d = addDays(d, 1)) {
    count[dowOf(d)] += 1;
    span += 1;
  }
  if (span < 14) return null;
  const total = new Array<number>(7).fill(0);
  const superfluous = new Array<number>(7).fill(0);
  for (const t of ds.transactions) {
    if (t.date < from || t.date > end || !dayToDay(t) || t.recurring) continue;
    const w = dowOf(t.date);
    total[w] += t.amount;
    if (t.priority === "superfluous") superfluous[w] += t.amount;
  }
  if (total.every((v) => v <= 0)) return null;
  const days = total.map((v, dow) => {
    const avg = round2(v / count[dow]);
    const sup = round2(Math.max(0, superfluous[dow]) / count[dow]);
    return { dow, avg, superfluous: sup, rest: round2(Math.max(0, avg - sup)) };
  });
  /** The weekday with the most (or least) of something; the earliest one, when two tie */
  const most = (key: "avg" | "superfluous") => [...days].sort((a, b) => b[key] - a[key] || a.dow - b.dow)[0].dow;
  const least = (key: "avg" | "superfluous") => [...days].sort((a, b) => a[key] - b[key] || a.dow - b.dow)[0].dow;
  const anySuper = days.some((d) => d.superfluous > 0);
  return { from, to: end, weeks: Math.floor(span / 7), days, priciest: most("avg"), superPeak: anySuper ? most("superfluous") : null, superLow: anySuper ? least("superfluous") : null };
}

export interface IncomeMonth extends Record<Priority, number> {
  month: string;
  /** take-home plus money in */
  income: number;
  spent: number;
  /** income − spent (negative: more went out than came in) */
  saved: number;
  /** what the shares are of: the income, or the spending when it was more */
  base: number;
  /** the month still going */
  partial: boolean;
}

/**
 * Where each month's income went, `count` months up to `endMonth`: essential, important and superfluous
 * spending and what was left, as shares of what came in (from the first month with spending).
 */
export function incomeSplit(ds: Pick<Dataset, "transactions" | "incomes" | "moneyIn">, endMonth: string, count = 6, today = todayISO()): IncomeMonth[] {
  const out = monthRange(endMonth, count).map((month) => {
    const by: Record<Priority, number> = { essential: 0, important: 0, superfluous: 0 };
    for (const t of txInMonth(ds.transactions, month)) by[t.priority] += t.amount;
    const spent = round2(by.essential + by.important + by.superfluous);
    const income = round2(effectiveIncome(ds.incomes, month).net + sum(moneyInFor(ds.moneyIn, month), (m) => m.amount));
    return {
      month,
      essential: round2(by.essential),
      important: round2(by.important),
      superfluous: round2(by.superfluous),
      income,
      spent,
      saved: round2(income - spent),
      base: Math.max(income, spent),
      partial: month === monthOf(today),
    };
  });
  const first = out.findIndex((p) => p.spent !== 0);
  return first === -1 ? [] : out.slice(first);
}

// ---------------------------------------------------------------------------
// Merchants
// ---------------------------------------------------------------------------

export interface MerchantSpend {
  name: string;
  /** where most of its spending went */
  category: string;
  amount: number;
  visits: number;
  /** first time this merchant shows up (only said when there's earlier history) */
  isNew: boolean;
}

/**
 * Where the month's day-to-day money went, by merchant: bills and fixed costs left out (rent would top
 * every month), refunds netted. Biggest first.
 */
export function topMerchants(ds: Pick<Dataset, "transactions">, month: string): MerchantSpend[] {
  const start = `${month}-01`;
  const before = ds.transactions.filter((t) => t.date < start);
  const seen = new Set(before.map((t) => normalize(t.merchant)).filter(Boolean));
  const groups = new Map<string, { name: string; amount: number; visits: number; cats: Map<string, number> }>();
  for (const t of txInMonth(ds.transactions, month)) {
    const key = normalize(t.merchant);
    if (!key || !dayToDay(t) || t.recurring) continue;
    const g = groups.get(key) ?? { name: t.merchant.trim(), amount: 0, visits: 0, cats: new Map<string, number>() };
    g.amount += t.amount;
    if (t.amount > 0) g.visits += 1;
    addTo(g.cats, t.category, t.amount);
    groups.set(key, g);
  }
  return [...groups.entries()]
    .map(([key, g]) => ({
      name: g.name,
      category: [...g.cats.entries()].sort((a, b) => b[1] - a[1])[0][0],
      amount: round2(g.amount),
      visits: g.visits,
      isNew: before.length > 0 && !seen.has(key),
    }))
    .filter((m) => m.amount > 0)
    .sort((a, b) => b.amount - a.amount || b.visits - a.visits);
}

/** The month's biggest day-to-day expenses, bills and fixed costs left out like in topMerchants */
export const topExpenses = (ds: Pick<Dataset, "transactions">, month: string, count = 6): Transaction[] =>
  txInMonth(ds.transactions, month)
    .filter((t) => t.amount > 0 && dayToDay(t) && !t.recurring)
    .sort((a, b) => b.amount - a.amount || compare(b.date, a.date))
    .slice(0, count);

/** How many of these months have any expense */
export const monthsUsed = (ds: Pick<Dataset, "transactions">, months: string[]): number => new Set(ds.transactions.map((t) => monthOf(t.date)).filter((m) => months.includes(m))).size;

/** Suggest a budget per category from the average of the previous `n` months: of the ones with any expense, or a first month would be spread over the empty ones before it. */
export function suggestBudget(ds: Dataset, month: string, n = 3): Record<string, number> {
  const months = monthRange(addMonths(month, -1), n);
  const used = monthsUsed(ds, months);
  const totals = new Map<string, number>();
  const paysPlan = planPaymentTest(ds.plans);
  for (const t of ds.transactions) {
    // installments and loans have their own line, filled in by themselves
    if (!months.includes(monthOf(t.date)) || paysPlan(t)) continue;
    addTo(totals, t.category, t.amount);
  }
  const out: Record<string, number> = {};
  for (const [name, total] of totals) {
    const avg = total / used;
    if (avg > 0) out[name] = Math.ceil(avg / 10) * 10;
  }
  return out;
}

/** Prefill category/priority/etc. from the most recent expense at the same merchant (in `category`, when one is given). */
export function suggestFromHistory(transactions: Transaction[], merchant: string, category?: string) {
  const key = normalize(merchant);
  if (key.length < 2) return null;
  let best: Transaction | null = null;
  for (const t of transactions) {
    if (normalize(t.merchant) !== key || (category && t.category !== category)) continue;
    if (!best || t.date > best.date) best = t;
  }
  if (!best) return null;
  return {
    merchant: best.merchant,
    category: best.category,
    subcategory: best.subcategory,
    priority: best.priority,
    payment: best.payment,
  };
}

/** Every merchant, the ones used most first */
export function knownMerchants(transactions: Transaction[]): string[] {
  const counts = new Map<string, { name: string; n: number }>();
  for (const t of transactions) {
    if (!t.merchant) continue;
    const k = normalize(t.merchant);
    const cur = counts.get(k) ?? { name: t.merchant, n: 0 };
    cur.n += 1;
    counts.set(k, cur);
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).map((c) => c.name);
}

/**
 * Money flow for the Sankey: income, extra money (and savings drawn down) → categories (+ saved).
 * Extra money first goes where it went (see coverOverspending): what it was given to or covered, then savings.
 * A category that got back more than was spent on it isn't somewhere money went: it's one more place it came from
 * (`refunds`), or what goes out would be more than what comes in.
 */
export function moneyFlow(summary: MonthSummary, maxCategories = 7) {
  const { received, extra, total } = summary;
  const spend = summary.byCategory.filter((c) => c.spent > 0);
  if (received <= 0 || total <= 0) return null;
  const income = round2(received - extra);
  const deficit = round2(Math.max(0, total - received));
  const saved = round2(Math.max(0, received - total));
  const refunds = round2(sum(summary.byCategory, (c) => Math.max(0, -c.spent)));

  /** what of a category's spending the extra money paid by itself */
  const paid = (c: (typeof spend)[number]) => extraIn(c, summary.given, summary.cover.covered);
  const left = round2(extra - sum(spend, paid));
  const savedExtra = Math.min(left, saved);
  const savedIncome = saved - savedExtra;
  // what extra money didn't cover is paid by everything else, each source in proportion
  const rest = { income: income - savedIncome, extra: left - savedExtra, deficit, refunds };
  const restTotal = rest.income + rest.extra + rest.deficit + rest.refunds;
  const share = (v: number) => (restTotal > 0 ? v / restTotal : 0);

  const line = (name: string, color: string, cats: typeof spend) => {
    const value = round2(sum(cats, (c) => c.spent));
    const own = Math.min(value, sum(cats, paid));
    const others = value - own;
    return { name, color, value, from: { income: others * share(rest.income), extra: own + others * share(rest.extra), deficit: others * share(rest.deficit), refunds: others * share(rest.refunds) } };
  };
  const tail = spend.slice(maxCategories);
  const categories = spend.slice(0, maxCategories).map((c) => line(c.name, c.color, [c]));
  if (tail.length) categories.push(line("__other__", REST_COLOR, tail));
  return { income, extra, deficit, refunds, saved, savedFrom: { income: savedIncome, extra: savedExtra }, categories, total };
}

/** Fold a category list to the top `n` plus an "Other" bucket so charts never exceed the palette. */
export function foldCategories<T extends { name: string; color: string; spent: number }>(items: T[], n = 6) {
  const positive = items.filter((i) => i.spent > 0);
  if (positive.length <= n + 1) return positive.map((i) => ({ name: i.name, color: i.color, value: i.spent }));
  const head = positive.slice(0, n).map((i) => ({ name: i.name, color: i.color, value: i.spent }));
  const rest = round2(sum(positive.slice(n), (i) => i.spent));
  return [...head, { name: "__other__", color: REST_COLOR, value: rest }];
}
