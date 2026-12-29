import { csvCell } from "../csv";
import { effectiveIncome, monthLimits, monthlyCost, summarizeMonth, trend } from "../finance";
import { isAutomatic } from "../money-goes";
import { goalPlanFor, latestBalances, netWorth } from "../goals";
import { commitmentsIn, planStanding } from "../plans";
import type { Dataset, Locale } from "../types";
import { addMonths, currentMonth, monthOf, monthRange } from "../utils";

export const LANGUAGE_NAME: Record<Locale, string> = {
  pt: "Brazilian Portuguese",
  en: "English",
  fr: "Canadian French",
};

/** The most expenses to send: a year of them for most people */
const MAX_TX = 900;

const money = (n: number) => n.toFixed(2);
const row = (...cells: (string | number | boolean)[]) => cells.map(csvCell).join(", ");

/** One part of the snapshot: a title that says what its columns are, and its lines. "" when there's nothing in it. */
const section = (title: string, lines: string[]) => (lines.length ? [`## ${title}`, ...lines].join("\n") : "");

/**
 * A compact, deterministic text snapshot of the user's finances for the model.
 * Deterministic ordering keeps it byte-stable between requests so it can be prompt-cached.
 */
export function buildFinanceContext(ds: Dataset, anchorMonth = currentMonth()): string {
  return [
    `# Financial snapshot (amounts in ${ds.settings.currency})`,
    profile(ds, anchorMonth),
    categories(ds, anchorMonth),
    section(
      "Monthly totals, last 12 months (month, spent, net income, saved)",
      trend(ds, anchorMonth, 12).map((p) => `${p.month}, ${money(p.spent)}, ${money(p.income)}, ${money(p.saved)}`),
    ),
    spendingByCategory(ds, anchorMonth),
    extraMoney(ds, anchorMonth),
    section(
      "Recurring payments (name, bill or subscription, category, price, cycle, monthly equivalent, status, priority, trial end)",
      ds.subscriptions.map((s) => row(s.name, s.kind, s.category, money(s.amount), s.cycle, money(monthlyCost(s)), s.status, s.priority, s.trialEnd || "-")),
    ),
    accounts(ds),
    paymentPlans(ds),
    goals(ds),
    transactions(ds, anchorMonth),
  ]
    .filter(Boolean)
    .join("\n\n");
}

function profile(ds: Dataset, month: string) {
  const income = effectiveIncome(ds.incomes, month);
  return section("Profile", [`- Monthly income: gross ${money(income.gross)}, net ${money(income.net)}`, `- Payment methods: ${ds.settings.paymentMethods.join(", ")}`]);
}

function categories(ds: Dataset, month: string) {
  const { lines: limits } = monthLimits(ds, month);
  const lines = [...ds.categories]
    .sort((a, b) => a.order - b.order)
    .filter((c) => !c.archived)
    .map((c) => `- ${c.name} (budget ${money(limits[c.name] ?? 0)}): ${c.subcategories.join("; ")}`);
  const { planned, paid } = commitmentsIn(ds, month);
  if (planned > 0 || paid > 0) {
    lines.push(
      `- Commitments (an automatic budget line of its own: installments and loan payments due this month ${money(planned)}, paid so far ${money(paid)}; these payments keep their category for reporting but don't count against its budget)`,
    );
  }
  return section("Categories (monthly budget) and subcategories", lines);
}

/** Money in on top of the income: the monthly totals have it in their net income, and it isn't all free to spend */
function extraMoney(ds: Dataset, month: string) {
  const since = `${addMonths(month, -11)}-01`;
  const rows = ds.moneyIn
    .filter((m) => m.date >= since)
    .map((m) => row(m.date, money(m.amount), m.kind, m.description || m.from || "-", isAutomatic(m) ? "automatic" : m.goes.map((g) => `${g.category || "savings"} ${money(g.amount)}`).join("; ")));
  if (!rows.length) return "";
  const s = summarizeMonth(ds, month);
  const covered = [...s.cover.covered].map(([name, n]) => `${name} ${money(n)}`).join("; ");
  const now = s.paidByExtra > 0 ? [`In ${month} it paid for ${money(s.paidByExtra)} of the ${money(s.total)} spent${covered ? `; the automatic part covered: ${covered}` : ""}.`] : [];
  return section(
    "Extra money that came in besides the income, last 12 months (date, amount, kind, what, goes to). Given to a category, it raises that category's budget that month only; automatic, it first covers categories over their budget and the rest is saved",
    [...rows, ...now],
  );
}

function spendingByCategory(ds: Dataset, month: string) {
  const months = monthRange(month, 6);
  const byCategory = new Map<string, number[]>();
  for (const t of ds.transactions) {
    const i = months.indexOf(monthOf(t.date));
    if (i === -1) continue;
    const totals = byCategory.get(t.category) ?? months.map(() => 0);
    totals[i] += t.amount;
    byCategory.set(t.category, totals);
  }
  const lines = [...byCategory].sort(([a], [b]) => a.localeCompare(b)).map(([name, totals]) => `${name}: ${totals.map(money).join(", ")}`);
  // said even without any: that nothing was spent is worth knowing
  return [`## Spending by category, last 6 months (${months.join(", ")})`, ...lines].join("\n");
}

function accounts(ds: Dataset) {
  const latest = latestBalances(ds.balances);
  const worth = netWorth(ds);
  const rows = ds.accounts.map((a) => {
    const b = latest.get(a.id);
    return row(a.name, a.institution, a.type, b ? money(b.balance) : "-", b?.date ?? "-", a.archived ? "closed" : "open", a.depreciation || "-");
  });
  const columns = "name, institution, type, balance (for credit, lineOfCredit, loan and mortgage: amount owed), as of, state, value lost per year %";
  return section(`Accounts — latest monthly check-in (net worth ${money(worth.total)}: assets ${money(worth.assets)}, debts ${money(worth.debts)})`, rows.length ? [columns, ...rows] : []);
}

function paymentPlans(ds: Dataset) {
  const active = ds.plans.filter((p) => p.status === "active");
  if (!active.length) return "";
  const rows = active.flatMap((p) => {
    const s = planStanding(p, ds);
    if (s.done) return [];
    const rates = p.rateChanges.map((c) => `${c.from} ${c.rate}% (keeps the ${c.keep === "end" ? "end date" : "payment"})`).join("; ");
    return [row(p.name, p.kind, money(s.next?.amount ?? 0), `${s.paid}/${s.schedule.length}`, money(s.owed), s.end, p.rate, money(p.downPayment), rates || "-")];
  });
  const title = "Payment plans: installments and loans (name, kind, monthly payment, payments made of total, still owed, last payment month, yearly interest %, down payment, rate changes from a month on)";
  return [`## ${title}`, ...rows].join("\n");
}

function goals(ds: Dataset) {
  return section(
    "Savings goals (name, target, saved now, monthly contribution, expected yearly return %, deadline, contributions start, months of the year (1-12) skipped every year, projected month reached at this pace, status)",
    ds.goals.map((g) => {
      const p = goalPlanFor(ds, g);
      const after = g.afterGoalId ? ds.goals.find((o) => o.id === g.afterGoalId) : undefined;
      const starts = after ? `after "${after.name}" is reached${p.schedule?.start ? ` (${p.schedule.start})` : ""}` : g.startMonth || "now";
      const skipped = g.pausedMonths.join(" ") || "none";
      return row(g.name, money(g.target), money(p.current), money(g.monthlyContribution), g.annualReturn, g.targetDate || "none", starts, skipped, p.achieved ? "reached" : (p.eta ?? "never"), g.status);
    }),
  );
}

function transactions(ds: Dataset, month: string) {
  const since = `${addMonths(month, -11)}-01`;
  const recent = ds.transactions.filter((t) => t.date >= since).slice(0, MAX_TX);
  const rows = recent.map((t) =>
    [t.date, money(t.amount), t.category, t.subcategory, t.merchant, t.description, t.priority, t.type, t.payment, t.recurring ? "yes" : "no"].map(csvCell).join(","),
  );
  return section(`Transactions since ${since}, newest first (${recent.length} rows; negative amount = refund)`, ["date,amount,category,subcategory,merchant,description,priority,type,payment,recurring", ...rows]);
}
