/**
 * Pure analytics over a Dataset. Everything the dashboard, budget page and AI
 * context need is computed here so it can be unit-tested without React.
 */
import { chargesBetween, committedBills, type BillsData } from "./bills";
import { OTHER_COLOR, REST_COLOR } from "./defaults";
import { commitmentsIn, planPaymentTest } from "./plans";
import type {
  BudgetLine,
  Category,
  Cycle,
  Dataset,
  IncomeLine,
  MoneyIn,
  Priority,
  Subscription,
  Transaction,
} from "./types";
import { addDays, addMonths, currentMonth, daysInMonth, monthOf, monthRange, normalize, round2, sum, todayISO } from "./utils";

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
 * What a month's extra money (see MoneyIn) does: it covers the categories that went over their limit,
 * the biggest overspending first, and what's left is saved. Nobody picks where it goes: it wasn't planned.
 */
export function coverOverspending(overs: { name: string; over: number }[], extra: number) {
  const covered = new Map<string, number>();
  let left = Math.max(0, extra);
  for (const o of [...overs].filter((o) => o.over > 0).sort((a, b) => b.over - a.over || a.name.localeCompare(b.name))) {
    if (left <= 0) break;
    const take = round2(Math.min(o.over, left));
    covered.set(o.name, take);
    left = round2(left - take);
  }
  return { covered, used: round2(Math.max(0, extra) - left), saved: left };
}

/** coverOverspending for a month against its saved limits */
export function monthCover(summary: Pick<MonthSummary, "byCategory" | "extra">) {
  return coverOverspending(
    summary.byCategory.filter((c) => c.budget > 0).map((c) => ({ name: c.name, over: round2(c.own - c.budget) })),
    summary.extra,
  );
}

/** Month-specific budget lines win; otherwise the "default" lines apply. */
export function effectiveBudget(budgets: BudgetLine[], month: string): { lines: Record<string, number>; isOverride: boolean } {
  const override = budgets.filter((b) => b.month === month);
  const source = override.length ? override : budgets.filter((b) => b.month === "default");
  const lines: Record<string, number> = {};
  for (const b of source) lines[b.category] = (lines[b.category] ?? 0) + b.amount;
  return { lines, isOverride: override.length > 0 };
}

/** A month's whole plan: its limits, with installments and loans on top. 0 without limits (no plan to keep to). */
function planTotal(lines: Record<string, number>, commitments: number): number {
  const limits = Object.values(lines).reduce((a, b) => a + b, 0);
  return limits > 0 ? round2(limits + commitments) : 0;
}

export function effectiveIncome(incomes: IncomeLine[], month: string): IncomeLine {
  return (
    incomes.find((i) => i.month === month) ??
    incomes.find((i) => i.month === "default") ?? { month: "default", gross: 0, net: 0, note: "" }
  );
}

const CYCLE_FACTOR: Record<Cycle, number> = {
  weekly: 52 / 12,
  monthly: 1,
  bimonthly: 1 / 2,
  quarterly: 1 / 3,
  semiannual: 1 / 6,
  annual: 1 / 12,
};

export function monthlyCost(sub: Pick<Subscription, "amount" | "cycle">): number {
  return sub.amount * (CYCLE_FACTOR[sub.cycle] ?? 1);
}

export function subscriptionTotals(subs: Subscription[]) {
  const active = subs.filter((s) => s.status === "active");
  const trial = subs.filter((s) => s.status === "trial");
  const activeMonthly = sum(active, monthlyCost);
  const trialMonthly = sum(trial, monthlyCost);
  const subscriptions = active.filter((s) => s.kind === "subscription");
  return {
    activeCount: active.length,
    activeMonthly: round2(activeMonthly),
    activeYearly: round2(activeMonthly * 12),
    /** of the active ones: bills (rent, utilities…) vs subscriptions */
    billsMonthly: round2(sum(active.filter((s) => s.kind === "bill"), monthlyCost)),
    subscriptionCount: subscriptions.length,
    subscriptionsMonthly: round2(sum(subscriptions, monthlyCost)),
    trialCount: trial.length,
    trialMonthly: round2(trialMonthly),
    trialYearly: round2(trialMonthly * 12),
  };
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
  byPayment: { name: string; amount: number }[];
  top: Transaction[];
  largest: Transaction | null;
  daily: number[];
  /** the categories' limits plus the month's commitments (0 without limits) */
  budgetTotal: number;
  budgetIsOverride: boolean;
  remaining: number;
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

export function summarizeMonth(ds: Dataset, month: string, today = todayISO()): MonthSummary {
  const days = daysInMonth(month);
  const thisMonth = monthOf(today);
  const isCurrent = month === thisMonth;
  const isPast = month < thisMonth;
  const isFuture = month > thisMonth;
  const elapsed = isPast ? days : isCurrent ? Number(today.slice(8, 10)) : 0;
  const daysLeft = isCurrent ? days - elapsed + 1 : isFuture ? days : 0;

  const txs = txInMonth(ds.transactions, month);
  const total = round2(sum(txs, (t) => t.amount));
  const lookup = categoryLookup(ds.categories);
  const { lines: budgetLines, isOverride } = effectiveBudget(ds.budgets, month);
  const warnAt = ds.settings.warnAt || 0.85;

  const paysPlan = planPaymentTest(ds.plans);
  const spentByCat = new Map<string, { spent: number; committed: number; count: number }>();
  for (const t of txs) {
    const cur = spentByCat.get(t.category) ?? { spent: 0, committed: 0, count: 0 };
    cur.spent += t.amount;
    if (paysPlan(t)) cur.committed += t.amount;
    cur.count += 1;
    spentByCat.set(t.category, cur);
  }

  const names = new Set<string>([...spentByCat.keys(), ...Object.keys(budgetLines).filter((k) => budgetLines[k] > 0)]);
  const byCategory: CategorySpend[] = [...names].map((name) => {
    const cat = lookup(name);
    const spent = round2(spentByCat.get(name)?.spent ?? 0);
    const committed = round2(spentByCat.get(name)?.committed ?? 0);
    const own = round2(spent - committed);
    const budget = round2(budgetLines[name] ?? 0);
    return {
      name,
      color: cat?.color ?? OTHER_COLOR,
      icon: cat?.icon ?? "Package",
      spent,
      committed,
      own,
      budget,
      remaining: round2(budget - own),
      used: budget > 0 ? own / budget : 0,
      share: total > 0 ? spent / total : 0,
      status: budgetStatus(own, budget, warnAt),
      count: spentByCat.get(name)?.count ?? 0,
    };
  });
  byCategory.sort((a, b) => b.spent - a.spent || b.budget - a.budget || a.name.localeCompare(b.name));

  const byPriority: Record<Priority, number> = { essential: 0, important: 0, superfluous: 0 };
  const payments = new Map<string, number>();
  let fixed = 0;
  let variable = 0;
  const daily = Array.from({ length: days }, () => 0);
  for (const t of txs) {
    byPriority[t.priority] = (byPriority[t.priority] ?? 0) + t.amount;
    payments.set(t.payment || "—", (payments.get(t.payment || "—") ?? 0) + t.amount);
    if (t.type === "fixed") fixed += t.amount;
    else variable += t.amount;
    const d = Number(t.date.slice(8, 10));
    if (d >= 1 && d <= days) daily[d - 1] += t.amount;
  }

  const sorted = [...txs].sort((a, b) => b.amount - a.amount);
  // installments and loans are a line of their own, on top of the categories' limits
  const commitments = commitmentsIn(ds, month);
  const budgetTotal = planTotal(budgetLines, commitments.planned);
  const income = effectiveIncome(ds.incomes, month);
  const extra = round2(sum(moneyInFor(ds.moneyIn, month), (m) => m.amount));
  const received = round2(income.net + extra);
  const saved = round2(received - total);

  return {
    month,
    days,
    elapsed,
    daysLeft,
    isCurrent,
    isPast,
    isFuture,
    total,
    count: txs.length,
    dailyAvg: elapsed > 0 ? total / elapsed : 0,
    fixed: round2(fixed),
    variable: round2(variable),
    byCategory,
    commitments,
    byPriority: {
      essential: round2(byPriority.essential),
      important: round2(byPriority.important),
      superfluous: round2(byPriority.superfluous),
    },
    byPayment: [...payments.entries()]
      .map(([name, amount]) => ({ name, amount: round2(amount) }))
      .sort((a, b) => b.amount - a.amount),
    top: sorted.slice(0, 10),
    largest: sorted[0] ?? null,
    daily: daily.map(round2),
    budgetTotal,
    budgetIsOverride: isOverride,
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
  const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
  const out: FixedCost[] = [];
  const counted = new Set<string>();
  const paysPlan = planPaymentTest(ds.plans);
  const add = (date: string, amount: number, category: string | null) => out.push({ day: Number(date.slice(8, 10)), amount, category });
  for (const c of chargesBetween(ds, `${month}-01`, last)) {
    if (c.paid) {
      if (monthOf(c.paid.date) === month && !counted.has(c.paid.id)) {
        counted.add(c.paid.id);
        add(c.paid.date, c.paid.amount, c.plan || paysPlan(c.paid) ? null : c.paid.category);
      }
    } else if (last >= today) {
      // still to come, or due and not logged yet
      add(c.date, c.sub.amount, c.plan ? null : c.sub.category);
    }
  }
  // fixed costs and bill payments not matched above (rent typed in as a fixed expense, next month's bill paid early)
  for (const t of txInMonth(ds.transactions, month)) {
    if ((t.type === "fixed" || t.billId) && !counted.has(t.id)) {
      counted.add(t.id);
      add(t.date, t.amount, paysPlan(t) ? null : t.category);
    }
  }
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
  if (Object.values(budget).reduce((a, b) => a + Math.max(0, b), 0) <= 0) return [];
  const steps = new Array<number>(days).fill(0);
  const fixedBy = new Map<string, number>();
  for (const c of fixedCosts(ds, month, today)) {
    steps[c.day - 1] += c.amount;
    if (c.category !== null) fixedBy.set(c.category, (fixedBy.get(c.category) ?? 0) + c.amount);
  }
  const even = Object.entries(budget).reduce((a, [category, limit]) => a + Math.max(0, limit - Math.max(0, fixedBy.get(category) ?? 0)), 0) / days;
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
  const pace = expectedPace(ds, month, effectiveBudget(ds.budgets, month).lines, today);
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

export function trend(ds: Dataset, endMonth: string, count = 12): TrendPoint[] {
  const totals = new Map<string, number>();
  for (const t of ds.transactions) {
    const m = monthOf(t.date);
    totals.set(m, (totals.get(m) ?? 0) + t.amount);
  }
  const extras = new Map<string, number>();
  for (const x of ds.moneyIn ?? []) extras.set(monthOf(x.date), (extras.get(monthOf(x.date)) ?? 0) + x.amount);
  return monthRange(endMonth, count).map((month) => {
    const spent = round2(totals.get(month) ?? 0);
    const extra = round2(extras.get(month) ?? 0);
    const income = round2(effectiveIncome(ds.incomes, month).net + extra);
    return { month, spent, income, extra, saved: round2(income - spent) };
  });
}

/** Category × month matrix for a calendar year (the old "Resumo Anual" tab). */
export function yearMatrix(ds: Dataset, year: number) {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const cells = new Map<string, number[]>();
  for (const t of ds.transactions) {
    if (!t.date.startsWith(`${year}-`)) continue;
    const row = cells.get(t.category) ?? Array.from({ length: 12 }, () => 0);
    row[Number(t.date.slice(5, 7)) - 1] += t.amount;
    cells.set(t.category, row);
  }
  const order = new Map(ds.categories.map((c) => [c.name, c.order]));
  const rows = [...cells.entries()]
    .map(([name, values]) => ({ name, values: values.map(round2), total: round2(values.reduce((a, b) => a + b, 0)) }))
    .sort((a, b) => (order.get(a.name) ?? 999) - (order.get(b.name) ?? 999));
  const monthTotals = months.map((_, i) => round2(sum(rows, (r) => r.values[i])));
  const activeMonths = monthTotals.filter((v) => v > 0).length;
  const yearTotal = round2(monthTotals.reduce((a, b) => a + b, 0));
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
export function budgetStreak(ds: Pick<Dataset, "transactions" | "budgets" | "plans" | "settings">, month: string, today = todayISO(), window = 12): BudgetStreak {
  const spent = new Map<string, number>();
  let first = "";
  for (const t of ds.transactions) {
    const m = monthOf(t.date);
    spent.set(m, (spent.get(m) ?? 0) + t.amount);
    if (!first || t.date < first) first = t.date;
  }
  const from = first && Number(first.slice(8, 10)) > 7 ? addMonths(monthOf(first), 1) : monthOf(first);
  const within = (m: string): boolean | null => {
    if (!first || m < from || !spent.has(m)) return null;
    const plan = planTotal(effectiveBudget(ds.budgets, m).lines, commitmentsIn(ds, m).planned);
    return plan > 0 ? round2(spent.get(m)!) <= plan : null;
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

/** Average monthly spend and saving over the last `n` complete months that have data. */
export function recentAverages(ds: Dataset, month: string, n = 3) {
  const points = trend(ds, addMonths(month, -1), 12).filter((p) => p.spent > 0).slice(-n);
  if (!points.length) {
    // no full month recorded yet: this month's plan stands in
    const s = summarizeMonth(ds, month);
    const spent = s.budgetTotal || s.total;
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
    ? { monthly: round2(s.budgetTotal * (1 + RUNWAY_MARGIN)), planned: true }
    : { monthly: recentAverages(ds, month).spent, planned: false };
}

export function projection(ds: Dataset, month: string, start: number, horizon = 12) {
  const avg = recentAverages(ds, month);
  return Array.from({ length: horizon + 1 }, (_, i) => ({
    month: addMonths(month, i),
    value: round2(start + avg.saved * i),
  }));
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
    const d = Number(t.date.slice(8, 10));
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
  /** the usual day of day-to-day spending */
  usualDaily: number;
  daysLeft: number;
  /** cumulative spending from today (day `from`) to the last day; index 0 = today */
  path: { day: number; value: number; low: number; high: number }[];
}

/**
 * Where the current month is heading: what's spent so far, the bills still due on their days (one due and
 * not logged yet counts tomorrow), and a usual day of day-to-day spending (no bills or fixed costs) for every
 * day left. The usual day is the average over the last three months with any spending — this month's own
 * days when there's no history yet. The range is one standard deviation of a day, over the days left (it
 * grows with their square root). Null for any month but the current one, or with nothing to go on.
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
  const usual = sample.reduce((a, b) => a + b, 0) / sample.length;
  const sd = Math.sqrt(sample.reduce((a, b) => a + (b - usual) ** 2, 0) / sample.length);

  const bills = new Array<number>(s.days).fill(0);
  for (const c of committedBills(ds, month, today, skipped)) {
    const day = Math.min(s.days, Math.max(Number(c.date.slice(8, 10)), s.elapsed + 1));
    bills[day - 1] += c.sub.amount;
  }
  const path: MonthForecast["path"] = [];
  let run = s.total;
  let fixed = s.total;
  for (let day = s.elapsed; day <= s.days; day++) {
    if (day > s.elapsed) {
      run += bills[day - 1] + usual;
      fixed += bills[day - 1];
    }
    const spread = sd * Math.sqrt(day - s.elapsed);
    // never below what's certain: spent, plus the bills
    path.push({ day, value: round2(run), low: round2(Math.max(fixed, run - spread)), high: round2(run + spread) });
  }
  const last = path[path.length - 1];
  return {
    end: last.value,
    low: last.low,
    high: last.high,
    spent: s.total,
    billsDue: round2(bills.reduce((a, b) => a + b, 0)),
    usualDaily: round2(usual),
    daysLeft: s.days - s.elapsed,
    path,
  };
}

// ---------------------------------------------------------------------------
// Your week, where the income goes (dashboard)
// ---------------------------------------------------------------------------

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
  const count = Array.from({ length: 7 }, () => 0);
  let span = 0;
  for (let d = from; d <= end; d = addDays(d, 1)) {
    count[dowOf(d)] += 1;
    span += 1;
  }
  if (span < 14) return null;
  const total = Array.from({ length: 7 }, () => 0);
  const superfluous = Array.from({ length: 7 }, () => 0);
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
  const top = (key: "avg" | "superfluous", dir: 1 | -1) => [...days].sort((a, b) => dir * (b[key] - a[key]) || a.dow - b.dow)[0].dow;
  const anySuper = days.some((d) => d.superfluous > 0);
  return { from, to: end, weeks: Math.floor(span / 7), days, priciest: top("avg", 1), superPeak: anySuper ? top("superfluous", 1) : null, superLow: anySuper ? top("superfluous", -1) : null };
}

/** 0 = Sunday, for a YYYY-MM-DD date */
const dowOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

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
    g.cats.set(t.category, (g.cats.get(t.category) ?? 0) + t.amount);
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

/** Suggest a budget per category from the average of the previous `n` months. */
export function suggestBudget(ds: Dataset, month: string, n = 3): Record<string, number> {
  const months = monthRange(addMonths(month, -1), n);
  const totals = new Map<string, number>();
  const paysPlan = planPaymentTest(ds.plans);
  for (const t of ds.transactions) {
    // installments and loans have their own line, filled in by themselves
    if (!months.includes(monthOf(t.date)) || paysPlan(t)) continue;
    totals.set(t.category, (totals.get(t.category) ?? 0) + t.amount);
  }
  const out: Record<string, number> = {};
  for (const [name, total] of totals) {
    const avg = total / n;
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
    type: best.type,
    payment: best.payment,
  };
}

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
 * Extra money first goes where it went (see coverOverspending): what it covered, then savings.
 */
export function moneyFlow(summary: MonthSummary, maxCategories = 7) {
  const { received, extra, total } = summary;
  const spend = summary.byCategory.filter((c) => c.spent > 0);
  if (received <= 0 || total <= 0) return null;
  const income = round2(received - extra);
  const deficit = round2(Math.max(0, total - received));
  const saved = round2(Math.max(0, received - total));

  const cover = monthCover(summary);
  const savedExtra = Math.min(cover.saved, saved);
  const savedIncome = saved - savedExtra;
  // what extra money didn't cover is paid by everything else, each source in proportion
  const rest = { income: income - savedIncome, extra: cover.saved - savedExtra, deficit };
  const restTotal = rest.income + rest.extra + rest.deficit;
  const share = (v: number) => (restTotal > 0 ? v / restTotal : 0);

  const line = (name: string, color: string, cats: typeof spend) => {
    const value = round2(sum(cats, (c) => c.spent));
    const covered = Math.min(value, sum(cats, (c) => cover.covered.get(c.name) ?? 0));
    const left = value - covered;
    return { name, color, value, from: { income: left * share(rest.income), extra: covered + left * share(rest.extra), deficit: left * share(rest.deficit) } };
  };
  const tail = spend.slice(maxCategories);
  const categories = spend.slice(0, maxCategories).map((c) => line(c.name, c.color, [c]));
  if (tail.length) categories.push(line("__other__", REST_COLOR, tail));
  return { income, extra, deficit, saved, savedFrom: { income: savedIncome, extra: savedExtra }, categories, total };
}

/** Fold a category list to the top `n` plus an "Other" bucket so charts never exceed the palette. */
export function foldCategories<T extends { name: string; color: string; spent: number }>(items: T[], n = 6) {
  const positive = items.filter((i) => i.spent > 0);
  if (positive.length <= n + 1) return positive.map((i) => ({ name: i.name, color: i.color, value: i.spent }));
  const head = positive.slice(0, n).map((i) => ({ name: i.name, color: i.color, value: i.spent }));
  const rest = round2(sum(positive.slice(n), (i) => i.spent));
  return [...head, { name: "__other__", color: REST_COLOR, value: rest }];
}

export interface LocalInsight {
  id: string;
  tone: "good" | "warn" | "bad" | "info";
  key: string;
  vars: Record<string, string | number>;
  weight: number;
}

/**
 * Rule-based insights: free, instant and always available. Values are left raw
 * (numbers) or pre-tagged so the UI can format them in the active locale.
 */
export function localInsights(ds: Dataset, month: string, today = todayISO()): LocalInsight[] {
  const s = summarizeMonth(ds, month, today);
  const out: LocalInsight[] = [];
  if (s.count === 0 && s.budgetTotal === 0) return out;

  const fixedByCat = new Map<string, number>();
  const paysPlan = planPaymentTest(ds.plans);
  for (const t of txInMonth(ds.transactions, month)) if (t.type === "fixed" && !paysPlan(t)) fixedByCat.set(t.category, (fixedByCat.get(t.category) ?? 0) + t.amount);

  for (const c of s.byCategory) {
    // Rent & co. always land near their budget — only flag fixed-cost categories when actually over.
    const mostlyFixed = c.own > 0 && (fixedByCat.get(c.name) ?? 0) / c.own >= 0.8;
    if (c.status === "over") {
      out.push({ id: `over-${c.name}`, tone: "bad", key: "over", weight: 90 + c.used, vars: { category: c.name, spent: c.own, budget: c.budget, pct: c.used } });
    } else if (c.status === "attention" && s.daysLeft > 3 && !mostlyFixed) {
      out.push({ id: `att-${c.name}`, tone: "warn", key: "attention", weight: 70 + c.used, vars: { category: c.name, pct: c.used, days: s.daysLeft } });
    }
  }

  if (s.isCurrent && s.budgetTotal > 0 && s.elapsed >= 5) {
    // against the planned pace, so a big bill early in the month isn't "spending ahead"
    const expected = expectedPace(ds, month, effectiveBudget(ds.budgets, month).lines, today)[s.elapsed - 1] ?? 0;
    const spentPct = s.total / s.budgetTotal;
    const expectedPct = expected / s.budgetTotal;
    if (spentPct > expectedPct + 0.1) {
      out.push({ id: "pace-ahead", tone: "warn", key: "paceAhead", weight: 80, vars: { spentPct, expectedPct } });
    } else if (spentPct < expectedPct - 0.15) {
      out.push({ id: "pace-behind", tone: "good", key: "paceBehind", weight: 40, vars: { spentPct, expectedPct } });
    }
  }

  // Spikes / drops vs. the previous three months' average (only for meaningful amounts)
  const prevMonths = monthRange(addMonths(month, -1), 3);
  const prevTotals = new Map<string, number>();
  const monthsWithData = new Set<string>();
  for (const t of ds.transactions) {
    const m = monthOf(t.date);
    if (!prevMonths.includes(m)) continue;
    monthsWithData.add(m);
    prevTotals.set(t.category, (prevTotals.get(t.category) ?? 0) + t.amount);
  }
  if (monthsWithData.size >= 2) {
    const scale = s.isCurrent && s.elapsed > 0 ? s.days / s.elapsed : 1;
    for (const c of s.byCategory) {
      const avg = (prevTotals.get(c.name) ?? 0) / monthsWithData.size;
      if (avg < 40) continue;
      const projected = c.spent * scale;
      const change = (projected - avg) / avg;
      if (change > 0.4 && c.spent > avg * 0.6) {
        out.push({ id: `spike-${c.name}`, tone: "warn", key: "spike", weight: 60 + Math.min(change, 3) * 5, vars: { category: c.name, pct: change, spent: c.spent, avg } });
      } else if (change < -0.35 && s.elapsed >= s.days * 0.6) {
        out.push({ id: `drop-${c.name}`, tone: "good", key: "drop", weight: 35, vars: { category: c.name, pct: -change, spent: c.spent, avg } });
      }
    }
  }

  if (s.total > 0 && s.superfluousShare >= 0.15) {
    out.push({ id: "superfluous", tone: s.superfluousShare >= 0.25 ? "warn" : "info", key: "superfluous", weight: 50 + s.superfluousShare * 20, vars: { pct: s.superfluousShare, amount: s.byPriority.superfluous } });
  }

  if (s.income.net > 0 && s.count > 0) {
    if (s.saved < 0) {
      out.push({ id: "deficit", tone: "bad", key: "deficit", weight: 85, vars: { amount: -s.saved } });
    } else if (ds.settings.savingsGoal > 0 && s.saved >= ds.settings.savingsGoal && (s.isPast || s.elapsed > s.days * 0.8)) {
      out.push({ id: "goal", tone: "good", key: "goalMet", weight: 55, vars: { amount: s.saved, goal: ds.settings.savingsGoal } });
    } else if (s.isCurrent || s.isPast) {
      out.push({ id: "saving", tone: "good", key: "saving", weight: 30, vars: { amount: s.saved, rate: s.savingsRate } });
    }
  }

  for (const sub of ds.subscriptions) {
    if (sub.status !== "trial" || !sub.trialEnd) continue;
    const daysTo = (Date.parse(sub.trialEnd) - Date.parse(today)) / 86400000;
    if (daysTo >= 0 && daysTo <= 14) {
      out.push({ id: `trial-${sub.id}`, tone: "warn", key: "trial", weight: 75, vars: { name: sub.name, date: sub.trialEnd } });
    }
  }

  // subscriptions only: rent and other bills aren't what this nudge is about
  const subs = subscriptionTotals(ds.subscriptions);
  if (subs.subscriptionCount >= 2) {
    out.push({ id: "subs", tone: "info", key: "subs", weight: 20, vars: { amount: round2(subs.subscriptionsMonthly * 12), count: subs.subscriptionCount, monthly: subs.subscriptionsMonthly } });
  }

  if (s.largest && s.total > 0 && s.largest.amount / s.total >= 0.2 && s.count > 3) {
    out.push({ id: "big", tone: "info", key: "big", weight: 25, vars: { description: s.largest.description || s.largest.merchant || s.largest.subcategory, amount: s.largest.amount, pct: s.largest.amount / s.total } });
  }

  return out.sort((a, b) => b.weight - a.weight).slice(0, 6);
}

export { currentMonth };
