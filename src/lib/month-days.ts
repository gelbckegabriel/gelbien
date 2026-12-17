/**
 * What repeats, laid out on a month: every bill, subscription, loan payment and installment on its day,
 * with where it stands. Pure, so the Budget page's line of days, its calendar and its lists all agree.
 */
import { chargeKey, chargesBetween, monthCharges, type LoggedCharge } from "./bills";
import { monthlyCost } from "./finance";
import { installmentsOf, planSchedule, type PlanStanding } from "./plans";
import { SUB_KINDS, type Dataset, type Plan, type Subscription, type SubKind } from "./types";
import { addDays, addMonths, daysInMonth, monthOf, round2, todayISO } from "./utils";

/**
 * paid — logged; late — its day has passed and nothing was logged (forgotten, maybe); today; soon;
 * auto — an installment, logged by itself when the purchase was added; skipped — "don't log it this
 * time"; unlogged — from a month that's over, so it's taken as not having happened; trial — the day a
 * free trial ends.
 */
export type DayState = "paid" | "late" | "today" | "soon" | "auto" | "skipped" | "unlogged" | "trial";

export interface DayItem {
  key: string;
  /** the bill's, subscription's or plan's id: what links a day to its row */
  id: string;
  date: string;
  name: string;
  category: string;
  amount: number;
  kind: SubKind | "loan" | "installment";
  state: DayState;
  charge?: LoggedCharge;
  plan?: Plan;
  /** a loan payment: how much of it comes off what's owed */
  principal?: number;
}

type DaysData = Pick<Dataset, "subscriptions" | "transactions" | "plans" | "settings">;

/** Where a charge stands today */
export function chargeState(c: LoggedCharge, today: string, skipped: ReadonlySet<string>): DayState {
  if (c.paid) return "paid";
  if (skipped.has(chargeKey(c))) return "skipped";
  if (c.date >= today) return c.date === today ? "today" : "soon";
  // asked about for as long as "were these paid?" does: its own month, and a week into the next (dueBills)
  return monthOf(c.date) === monthOf(today) || c.date >= addDays(today, -7) ? "late" : "unlogged";
}

/** Everything charged in `month`, by day. */
export function monthDays(ds: DaysData, month: string, today = todayISO(), skipped: ReadonlySet<string> = new Set()): DayItem[] {
  const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
  const out: DayItem[] = chargesBetween(ds, `${month}-01`, last).map((c) => ({
    key: chargeKey(c),
    id: c.sub.id,
    date: c.date,
    // without a loan's "· 15/57": its row says it
    name: c.plan?.name ?? c.sub.name,
    category: c.sub.category,
    amount: c.paid?.amount ?? c.sub.amount,
    kind: c.plan ? "loan" : c.sub.kind,
    state: chargeState(c, today, skipped),
    charge: c,
    plan: c.plan,
    principal: c.plan && planSchedule(c.plan, ds.settings.currency).find((p) => p.date === c.date)?.principal,
  }));
  for (const plan of ds.plans) {
    if (plan.kind !== "installments") continue;
    for (const t of installmentsOf(plan, ds.transactions)) {
      if (monthOf(t.date) === month) out.push({ key: t.id, id: plan.id, date: t.date, name: plan.name, category: t.category, amount: t.amount, kind: "installment", state: "auto", plan });
    }
  }
  for (const sub of ds.subscriptions) {
    if (sub.status === "trial" && monthOf(sub.trialEnd) === month) out.push({ key: `${sub.id}|trial`, id: sub.id, date: sub.trialEnd, name: sub.name, category: sub.category, amount: sub.amount, kind: sub.kind, state: "trial" });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** What went out of `items`, and what's still to pay (the same as the budget's "bills still to pay") */
export function dayTotals(items: DayItem[]): { paid: number; due: number } {
  const of = (...states: DayState[]) => round2(items.filter((i) => states.includes(i.state)).reduce((a, i) => a + i.amount, 0));
  return { paid: of("paid", "auto"), due: of("late", "today", "soon") };
}

export interface RecurringRow {
  sub: Subscription;
  /** this month's charge: the first one not logged, else the last; none when it isn't charged this month */
  charge: LoggedCharge | null;
  state: DayState | null;
}

export interface RecurringGroup {
  kind: SubKind;
  /** its day has passed with nothing logged: first, so they aren't forgotten */
  late: RecurringRow[];
  /** the others by day, then those without one, free trials, paused and cancelled */
  rows: RecurringRow[];
  /** what the active ones cost */
  monthly: number;
  yearly: number;
  /** what free trials would add a month */
  trials: number;
}

const STATUS_ORDER: Record<Subscription["status"], number> = { active: 0, trial: 1, paused: 2, cancelled: 3 };

/** Bills, then subscriptions: the kinds there are some of. */
export function recurringGroups(ds: DaysData, month: string, today = todayISO(), skipped: ReadonlySet<string> = new Set()): RecurringGroup[] {
  const charges = monthCharges(ds, month);
  return SUB_KINDS.map((kind) => {
    const subs = ds.subscriptions.filter((s) => s.kind === kind);
    const all = subs.map((sub): RecurringRow => {
      const charge = charges.get(sub.id) ?? null;
      return { sub, charge, state: charge && chargeState(charge, today, skipped) };
    });
    const when = (r: RecurringRow) => r.charge?.date ?? (r.sub.status === "trial" ? r.sub.trialEnd || "9998" : "9999");
    all.sort((a, b) => STATUS_ORDER[a.sub.status] - STATUS_ORDER[b.sub.status] || (when(a) < when(b) ? -1 : when(a) > when(b) ? 1 : 0) || monthlyCost(b.sub) - monthlyCost(a.sub));
    const cost = (status: Subscription["status"]) => subs.filter((s) => s.status === status).reduce((a, s) => a + monthlyCost(s), 0);
    const monthly = cost("active");
    return { kind, late: all.filter((r) => r.state === "late"), rows: all.filter((r) => r.state !== "late"), monthly: round2(monthly), yearly: round2(monthly * 12), trials: round2(cost("trial")) };
  }).filter((g) => g.late.length + g.rows.length > 0);
}

/** made; missed — a loan payment whose day passed with nothing logged; due — this month's, not yet; ahead; none — nothing to pay that month */
export type CommitmentMonthState = "made" | "missed" | "due" | "ahead" | "none";

export interface CommitmentMonth {
  month: string;
  state: CommitmentMonthState;
  /** a loan's charge, to log it or take it back */
  charge?: LoggedCharge;
}

/** A commitment month by month, from two months ago to three ahead. */
export function commitmentMonths(plan: Plan, standing: Pick<PlanStanding, "schedule" | "made">, ds: DaysData, today = todayISO(), before = 2, count = 6): CommitmentMonth[] {
  const now = monthOf(today);
  const months = Array.from({ length: count }, (_, i) => addMonths(now, i - before));
  const last = months[count - 1];
  const charges = new Map(
    plan.kind === "installments"
      ? []
      : chargesBetween({ ...ds, subscriptions: [], plans: [plan] }, `${months[0]}-01`, `${last}-${String(daysInMonth(last)).padStart(2, "0")}`).map((c) => [monthOf(c.date), c] as const),
  );
  // installments go by their expenses: one can be moved, or the rest cancelled
  const parts = plan.kind === "installments" ? installmentsOf(plan, ds.transactions) : [];
  return months.map((month): CommitmentMonth => {
    if (plan.kind === "installments") {
      const part = parts.find((t) => monthOf(t.date) === month);
      return { month, state: !part ? "none" : part.date <= today ? "made" : "ahead" };
    }
    const i = standing.schedule.findIndex((p) => monthOf(p.date) === month);
    if (i < 0) return { month, state: "none" };
    const charge = charges.get(month);
    if (standing.made[i]) return { month, state: "made", charge };
    return { month, state: standing.schedule[i].date < today ? "missed" : month === now ? "due" : "ahead", charge };
  });
}
