/**
 * Month-end review: how a finished month went, what made the difference with the plan, and what to change in the next
 * one. Pure (built on summarizeMonth) so it is unit-tested and identical in demo and Google mode.
 */
import { COMMITMENTS_STYLE } from "./defaults";
import { effectiveBudget, moneyInFor, monthlyCost, summarizeMonth, usualPlan, type MonthSummary } from "./finance";
import { worthChange } from "./goals";
import { extraSources } from "./money-goes";
import { EVERY_MONTH, everyMonthFrom, laterPlan, replaces } from "./plan-months";
import { planPaymentTest } from "./plans";
import type { BudgetLine, Dataset, Transaction } from "./types";
import { addMonths, lastDayOf, monthOf, round2, sum, todayISO } from "./utils";

/** How far a category ended from its limit: `diff` over it (positive) or left over (negative) */
export interface Difference {
  name: string;
  color: string;
  icon: string;
  /** what counts against the limit: installments and loans have their own line */
  spent: number;
  /** 0: it had none, and all of it is over */
  limit: number;
  diff: number;
  /** its average of the months before; null without any */
  usual: number | null;
  /** its biggest expenses, the biggest first */
  biggest: Transaction[];
  /** installments and loans together, against what they were due to take */
  commitments?: boolean;
}

export interface Differences {
  rows: Difference[];
  /** the ones too small to list, together */
  others: { count: number; diff: number } | null;
}

/** A limit worth changing in the next plan, and why: over it most months, hardly touched, or spending with none */
export interface LimitChange {
  category: string;
  color: string;
  icon: string;
  from: number;
  to: number;
  average: number;
  why: "over" | "barely" | "none";
  /** how many of the last months it went over */
  months: number;
}

/** Something else worth doing, where it's done */
export type ReviewNote =
  /** saved more than planned: it can go to a goal */
  | { kind: "goal" }
  | { kind: "subscriptions"; names: string[]; monthly: number };

/** This many categories are listed; the rest are said together */
const LISTED = 6;
const roundUp = (n: number, to = 10) => Math.ceil(n / to) * to;
/** What counts against a category's limit in a month, and that limit */
const figureIn = (s: MonthSummary, name: string, figure: "own" | "budget") => s.byCategory.find((c) => c.name === name)?.[figure] ?? 0;
/** What a month spent on a category out of its usual limit: money in given to it doesn't say the limit is too low */
const usualIn = (s: MonthSummary, name: string) => Math.max(0, figureIn(s, name, "own") - (s.given[name] ?? 0));
const averageOf = (months: MonthSummary[], name: string) => (months.length ? round2(sum(months, (m) => usualIn(m, name)) / months.length) : null);

/**
 * What made the month end where it did: each category against its limit, which add up to what the whole month was over
 * the plan or under it. What went over first (the most first), then what was left over, up to `LISTED` in all. Without a
 * plan there are no limits: against what's usual for each instead.
 */
export function differences(ds: Dataset, s: MonthSummary, prior: MonthSummary[]): Differences {
  const planned = s.budgetTotal > 0;
  if (!planned && !prior.length) return { rows: [], others: null };
  const paysPlan = planPaymentTest(ds.plans);
  const all: Difference[] = s.byCategory.map(({ name, color, icon, own, budget }) => {
    const usual = averageOf(prior, name);
    const limit = planned ? budget : (usual ?? 0);
    const biggest = ds.transactions
      .filter((t) => t.category === name && t.date.startsWith(s.month) && !paysPlan(t) && t.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3);
    return { name, color, icon, spent: own, limit, diff: round2(own - limit), usual, biggest };
  });
  const { planned: due, paid } = s.commitments;
  if (planned && Math.abs(paid - due) >= 1) all.push({ name: "", ...COMMITMENTS_STYLE, spent: paid, limit: due, diff: round2(paid - due), usual: null, biggest: [], commitments: true });

  const moved = all.filter((d) => Math.abs(d.diff) >= 1);
  const over = moved.filter((d) => d.diff > 0).sort((a, b) => b.diff - a.diff);
  const under = moved.filter((d) => d.diff < 0).sort((a, b) => a.diff - b.diff);
  // both sides of the story: what went over never leaves less than two places for what was left over
  const first = over.slice(0, LISTED - Math.min(2, under.length));
  const rows = [...first, ...under.slice(0, LISTED - first.length)];
  const rest = moved.filter((d) => !rows.includes(d));
  // a line of its own takes as much room as saying there's one more
  if (rest.length === 1) return { rows: [...rows, ...rest].sort((a, b) => Number(b.diff > 0) - Number(a.diff > 0) || Math.abs(b.diff) - Math.abs(a.diff)), others: null };
  return { rows, others: rest.length ? { count: rest.length, diff: round2(sum(rest, (d) => d.diff)) } : null };
}

/**
 * The limits worth changing in `month`'s plan, the ones worth the most first. `recent` is the month reviewed and the ones
 * before it (newest first) that have spending: a limit is only off when it's off in most of them, not after one odd month.
 */
export function limitChanges(ds: Dataset, month: string, recent: MonthSummary[], n = 4): LimitChange[] {
  const [s] = recent;
  if (!s || s.budgetTotal <= 0) return [];
  const now = effectiveBudget(ds.budgets, month).lines;
  const hidden = new Set(ds.categories.filter((c) => c.archived).map((c) => c.name));
  return s.byCategory
    .flatMap((c): LimitChange[] => {
      const from = now[c.name] ?? 0;
      const own = usualIn(s, c.name);
      const average = averageOf(recent, c.name)!;
      const change = (to: number, why: LimitChange["why"], months = 0): LimitChange[] => [{ category: c.name, color: c.color, icon: c.icon, from, to, average, why, months }];
      // one that was hidden isn't asked back into the plan
      if (from <= 0) return !hidden.has(c.name) && own >= 50 && average >= 20 ? change(roundUp(average), "none") : [];
      const over = recent.filter((r) => usualIn(r, c.name) > from).length;
      const more = roundUp(average);
      if (over >= 2 && own > from && more > from) return change(more, "over", over);
      const less = Math.max(10, roundUp(average * 1.1));
      if (recent.length >= 3 && from - less >= 20 && recent.every((r) => usualIn(r, c.name) <= 0.6 * from)) return change(less, "barely");
      return [];
    })
    .sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from))
    .slice(0, n);
}

/** Limits as they're saved: the months they're for, and all of their lines */
type SavedLimits = { month: string; lines: BudgetLine[] };

/**
 * The plan of `month` with some of its limits changed: whose lines they are (its own, when it has a plan of its own or
 * it's to be only its, else the one for every month from it on), and what to save, in order, to have it all as it was.
 */
export function planWith(ds: Dataset, month: string, changes: LimitChange[], only: boolean): SavedLimits & { undo: SavedLimits[] } {
  const { lines, isOverride } = effectiveBudget(ds.budgets, month);
  const target = only || isOverride ? month : everyMonthFrom(ds.budgets, month, (b) => b.amount > 0);
  const later = [...new Set(ds.budgets.map((b) => b.month))].filter((key) => key !== target && replaces(target, key));
  const to = { ...lines, ...Object.fromEntries(changes.map((c) => [c.category, c.to])) };
  return {
    month: target,
    lines: Object.entries(to).flatMap(([category, amount]) => (amount > 0 ? [{ month: target, category, amount }] : [])),
    undo: [target, ...later.sort()].map((key) => ({ month: key, lines: ds.budgets.filter((b) => b.month === key) })),
  };
}

function notesOf(ds: Dataset, beyond: number): ReviewNote[] {
  const notes: ReviewNote[] = [];
  if (beyond >= 20 && ds.goals.length) notes.push({ kind: "goal" });
  // recurring payments marked superfluous: the easiest money to free up
  const doubtful = ds.subscriptions.filter((x) => (x.status === "active" || x.status === "trial") && x.priority === "superfluous");
  if (doubtful.length) notes.push({ kind: "subscriptions", names: doubtful.map((x) => x.name), monthly: round2(sum(doubtful, monthlyCost)) });
  return notes;
}

/** The one line a month comes down to: what was saved (or what was spent, when what came in isn't known) and how far that is from the plan */
export function verdictOf({ received, saved, spent, planned, plannedSavings }: { received: number; saved: number; spent: number; planned: number; plannedSavings: number }) {
  const known = received > 0;
  const kind = !known ? ("spent" as const) : saved < 0 ? ("short" as const) : ("saved" as const);
  return {
    kind,
    amount: known ? Math.abs(saved) : spent,
    /** better than planned (positive) or worse, by what was saved, or by what was spent when nothing was; null without a plan */
    better: planned > 0 ? round2(kind === "saved" ? saved - plannedSavings : planned - spent) : null,
  };
}

/** Everything the month-end review says */
export function monthReview(ds: Dataset, month: string, today = todayISO()) {
  const s = summarizeMonth(ds, month, today);
  const prev = summarizeMonth(ds, addMonths(month, -1), today);
  // the three months before, with spending: "usual" levels and repeating patterns
  const prior = [1, 2, 3].map((i) => summarizeMonth(ds, addMonths(month, -i), today)).filter((x) => x.count > 0);
  const next = addMonths(month, 1);
  const plannedSavings = round2(s.income.net - usualPlan(s));
  const received = round2(s.received);
  const verdict = verdictOf({ received, saved: s.saved, spent: s.total, planned: s.budgetTotal, plannedSavings });
  // an old month: what it says to change has had its time
  const ahead = next >= monthOf(today) ? summarizeMonth(ds, next, today) : null;

  return {
    month,
    count: s.count,
    spent: s.total,
    planned: s.budgetTotal,
    received,
    extra: s.extra,
    /** the part of it no category was given: what those were given is in their limits already */
    ungiven: round2(s.extra - s.givenTotal),
    /** what the automatic part covered, and how much of the spending all of it paid for */
    covered: s.cover.used,
    paidByExtra: s.paidByExtra,
    /** which records each category's came from */
    sources: extraSources(moneyInFor(ds.moneyIn, month), s.given, s.cover.covered),
    saved: s.saved,
    verdict,
    prevTotal: prev.total,
    change: prev.total > 0 ? (s.total - prev.total) / prev.total : null,
    /** how net worth moved in the month, as on the Goals page; null without a balance from before it */
    netWorth: worthChange(ds, lastDayOf(addMonths(month, -1)), lastDayOf(month)),
    differences: differences(ds, s, prior),
    byPriority: s.byPriority,
    next: {
      month: next,
      /** it can still be planned */
      open: ahead !== null,
      planned: ahead?.budgetTotal ?? 0,
      /** what the plan leaves to save; null without an income */
      left: ahead && ahead.income.net > 0 && ahead.budgetTotal > 0 ? round2(ahead.income.net - usualPlan(ahead)) : null,
      isOverride: ahead?.budgetIsOverride ?? false,
      /** a change for every month starts there: the ones before have a plan to keep */
      goesOn: everyMonthFrom(ds.budgets, next, (b) => b.amount > 0) !== EVERY_MONTH,
      /** when one already made for later starts, which that would replace */
      later: laterPlan(ds.budgets, next),
      changes: ahead ? limitChanges(ds, next, [s, ...prior.slice(0, 2)]) : [],
    },
    notes: ahead ? notesOf(ds, verdict.kind === "saved" ? (verdict.better ?? 0) : 0) : [],
  };
}

export type MonthReview = ReturnType<typeof monthReview>;
