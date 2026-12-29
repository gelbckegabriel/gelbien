/**
 * The dashboard's own insights: rule-based, so they're free, instant and always there (the AI's are in
 * ai/client.ts). Each rule looks at one thing and says something only when it's worth it.
 */
import { expectedPace, limitsOf, subscriptionTotals, summarizeMonth, txInMonth, type MonthSummary } from "./finance";
import { planPaymentTest } from "./plans";
import type { Dataset } from "./types";
import { addMonths, addTo, daysBetween, monthOf, monthRange, round2, todayISO } from "./utils";

export interface LocalInsight {
  id: string;
  tone: "good" | "warn" | "bad" | "info";
  /** which message it is, and what goes in it. Values are left raw so the UI can format them in the active locale. */
  key: string;
  vars: Record<string, string | number>;
  /** the higher, the sooner it's listed */
  weight: number;
}

/** The six that matter most about a month */
export function localInsights(ds: Dataset, month: string, today = todayISO()): LocalInsight[] {
  const s = summarizeMonth(ds, month, today);
  if (s.count === 0 && s.budgetTotal === 0) return [];
  return [...overLimits(ds, s), ...pace(ds, s, today), ...unusual(ds, s), ...wholeMonth(s), ...trialsEnding(ds, today), ...subscriptions(ds), ...bigExpense(s)]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 6);
}

/** Categories past their limit, or close to it with days to go */
function overLimits(ds: Dataset, s: MonthSummary): LocalInsight[] {
  const paysPlan = planPaymentTest(ds.plans);
  const fixed = new Map<string, number>();
  for (const t of txInMonth(ds.transactions, s.month)) if (t.type === "fixed" && !paysPlan(t)) addTo(fixed, t.category, t.amount);

  return s.byCategory.flatMap((c): LocalInsight[] => {
    // extra money paid for all it went over: nothing to warn about
    if (c.status === "over" && (s.cover.covered.get(c.name) ?? 0) >= round2(c.own - c.budget)) return [];
    if (c.status === "over") return [{ id: `over-${c.name}`, tone: "bad", key: "over", weight: 90 + c.used, vars: { category: c.name, spent: c.own, budget: c.budget, pct: c.used } }];
    // Rent & co. always land near their budget — only flag fixed-cost categories when actually over.
    const mostlyFixed = c.own > 0 && (fixed.get(c.name) ?? 0) / c.own >= 0.8;
    if (c.status !== "attention" || s.daysLeft <= 3 || mostlyFixed) return [];
    return [{ id: `att-${c.name}`, tone: "warn", key: "attention", weight: 70 + c.used, vars: { category: c.name, pct: c.used, days: s.daysLeft } }];
  });
}

/** Spending faster or slower than planned, so far: against the planned pace, so a big bill early in the month isn't "spending ahead" */
function pace(ds: Dataset, s: MonthSummary, today: string): LocalInsight[] {
  if (!s.isCurrent || s.budgetTotal <= 0 || s.elapsed < 5) return [];
  const expected = expectedPace(ds, s.month, limitsOf(s), today)[s.elapsed - 1] ?? 0;
  const vars = { spentPct: s.total / s.budgetTotal, expectedPct: expected / s.budgetTotal };
  if (vars.spentPct > vars.expectedPct + 0.1) return [{ id: "pace-ahead", tone: "warn", key: "paceAhead", weight: 80, vars }];
  if (vars.spentPct < vars.expectedPct - 0.15) return [{ id: "pace-behind", tone: "good", key: "paceBehind", weight: 40, vars }];
  return [];
}

/** Categories well above or below the average of the three months before (only for meaningful amounts) */
function unusual(ds: Dataset, s: MonthSummary): LocalInsight[] {
  const before = monthRange(addMonths(s.month, -1), 3);
  const earlier = ds.transactions.filter((t) => before.includes(monthOf(t.date)));
  const months = new Set(earlier.map((t) => monthOf(t.date))).size;
  if (months < 2) return [];
  const totals = new Map<string, number>();
  for (const t of earlier) addTo(totals, t.category, t.amount);
  // the current month as it would end at this rate
  const scale = s.isCurrent && s.elapsed > 0 ? s.days / s.elapsed : 1;

  return s.byCategory.flatMap((c): LocalInsight[] => {
    const avg = (totals.get(c.name) ?? 0) / months;
    if (avg < 40) return [];
    const change = (c.spent * scale - avg) / avg;
    if (change > 0.4 && c.spent > avg * 0.6) {
      return [{ id: `spike-${c.name}`, tone: "warn", key: "spike", weight: 60 + Math.min(change, 3) * 5, vars: { category: c.name, pct: change, spent: c.spent, avg } }];
    }
    if (change < -0.35 && s.elapsed >= s.days * 0.6) {
      return [{ id: `drop-${c.name}`, tone: "good", key: "drop", weight: 35, vars: { category: c.name, pct: -change, spent: c.spent, avg } }];
    }
    return [];
  });
}

/** How much was superfluous, and whether anything was saved */
function wholeMonth(s: MonthSummary): LocalInsight[] {
  const out: LocalInsight[] = [];
  const share = s.superfluousShare;
  if (s.total > 0 && share >= 0.15) {
    out.push({ id: "superfluous", tone: share >= 0.25 ? "warn" : "info", key: "superfluous", weight: 50 + share * 20, vars: { pct: share, amount: s.byPriority.superfluous } });
  }
  if (s.income.net > 0 && s.count > 0) {
    if (s.saved < 0) out.push({ id: "deficit", tone: "bad", key: "deficit", weight: 85, vars: { amount: -s.saved } });
    else if (!s.isFuture) out.push({ id: "saving", tone: "good", key: "saving", weight: 30, vars: { amount: s.saved, rate: s.savingsRate } });
  }
  return out;
}

/** Free trials that end within two weeks */
function trialsEnding(ds: Dataset, today: string): LocalInsight[] {
  return ds.subscriptions.flatMap((sub): LocalInsight[] => {
    if (sub.status !== "trial" || !sub.trialEnd) return [];
    const days = daysBetween(today, sub.trialEnd);
    return days >= 0 && days <= 14 ? [{ id: `trial-${sub.id}`, tone: "warn", key: "trial", weight: 75, vars: { name: sub.name, date: sub.trialEnd } }] : [];
  });
}

/** What subscriptions add up to in a year. Only those: rent and other bills aren't what this nudge is about. */
function subscriptions(ds: Dataset): LocalInsight[] {
  const { subscriptionCount: count, subscriptionsMonthly: monthly } = subscriptionTotals(ds.subscriptions);
  return count >= 2 ? [{ id: "subs", tone: "info", key: "subs", weight: 20, vars: { amount: round2(monthly * 12), count, monthly } }] : [];
}

/** One expense that was a fifth of the month or more */
function bigExpense(s: MonthSummary): LocalInsight[] {
  const { largest, total } = s;
  if (!largest || total <= 0 || largest.amount / total < 0.2 || s.count <= 3) return [];
  return [{ id: "big", tone: "info", key: "big", weight: 25, vars: { description: largest.description || largest.merchant || largest.subcategory, amount: largest.amount, pct: largest.amount / total } }];
}
