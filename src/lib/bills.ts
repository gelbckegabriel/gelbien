/**
 * Recurring bills (the Subscriptions list): when they are charged, whether a charge was already
 * logged, and the expense to log for one. Pure, so it runs the same in demo and Google mode.
 */
import { addDays, looksLikeBill, paidBy } from "./bill-match";
import { guessKind } from "./defaults";
import { loanPayments, planCharges, planSchedule } from "./plans";
import type { Cycle, Dataset, Plan, Subscription, Transaction } from "./types";
import { addMonths, daysInMonth, monthOf, round2, todayISO, uid } from "./utils";

export { addDays, looksLikeBill, paidBy } from "./bill-match";

export interface BillCharge {
  sub: Subscription;
  /** YYYY-MM-DD */
  date: string;
  /** a loan's payment, shown as a bill: the plan it belongs to */
  plan?: Plan;
}

/** What the bill functions read: the recurring payments, and the loans whose payments show up as bills */
export type BillsData = Pick<Dataset, "subscriptions" | "transactions"> & Partial<Pick<Dataset, "plans" | "settings">>;

/** A charge and the expense that paid it, if one was logged */
export interface LoggedCharge extends BillCharge {
  paid?: Transaction;
}

const CYCLE_MONTHS: Record<Exclude<Cycle, "weekly">, number> = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12 };

const monthsBetween = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

/**
 * Charge dates of an active bill between `from` and `to` (inclusive). Monthly bills follow their
 * billing day (clamped to short months); other cycles step from `nextCharge`. [] when unknown.
 */
export function billDates(sub: Subscription, from: string, to: string): string[] {
  if (sub.status !== "active" || from > to) return [];
  const out: string[] = [];
  if (sub.cycle === "weekly") {
    if (!sub.nextCharge) return [];
    const offset = Math.round((Date.parse(from) - Date.parse(sub.nextCharge)) / 86400000);
    for (let d = addDays(sub.nextCharge, Math.ceil(offset / 7) * 7); d <= to; d = addDays(d, 7)) out.push(d);
    return out;
  }
  const step = CYCLE_MONTHS[sub.cycle];
  let anchor: string;
  let day: number;
  if (step === 1 && sub.billingDay) {
    anchor = monthOf(from);
    day = sub.billingDay;
  } else if (sub.nextCharge) {
    anchor = monthOf(sub.nextCharge);
    day = Number(sub.nextCharge.slice(8, 10));
  } else {
    return [];
  }
  const first = Math.ceil(monthsBetween(anchor, monthOf(from)) / step);
  for (let m = addMonths(anchor, first * step); m <= monthOf(to); m = addMonths(m, step)) {
    const d = `${m}-${String(Math.min(day, daysInMonth(m))).padStart(2, "0")}`;
    if (d >= from && d <= to) out.push(d);
  }
  return out;
}

export interface YearAhead {
  /** twelve months in a row, from this one — or from the next when nothing is charged in what's left of it */
  months: { month: string; charges: number; /** this month's, already logged */ paid: boolean }[];
  charges: number;
  total: number;
  /** the next charge that isn't paid; null when its day isn't known (or it isn't running) */
  next: string | null;
}

/** What a bill takes over the next twelve months. A free trial's charges start once it ends; a paused or cancelled one has none. */
export function yearAhead(sub: Subscription, transactions: Transaction[], today = todayISO()): YearAhead {
  const running = sub.status === "active" || sub.status === "trial";
  // charged every month on a day nobody said: still twelve of them
  const dayless = sub.cycle === "monthly" && !sub.billingDay && !sub.nextCharge;
  const live: Subscription = { ...sub, status: "active", billingDay: dayless ? 31 : sub.billingDay };
  const free = sub.status === "trial" ? sub.trialEnd : "";
  const month = monthOf(today);
  const inMonth = (m: string) => (running ? billDates(live, `${m}-01`, `${m}-${String(daysInMonth(m)).padStart(2, "0")}`).filter((d) => d > free) : []);
  const isPaid = (d: string) => !dayless && !!paidBy(sub, d, transactions);
  // this month: what's still to come, and what was paid
  const left = inMonth(month).filter((d) => d >= today || isPaid(d));
  const first = left.length ? month : addMonths(month, 1);
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = addMonths(first, i);
    const dates = m === month ? left : inMonth(m);
    return { month: m, charges: dates.length, paid: m === month && dates.length > 0 && dates.every(isPaid) };
  });
  const charges = months.reduce((a, m) => a + m.charges, 0);
  const next = dayless ? undefined : [...left, ...months.filter((m) => m.month !== month).flatMap((m) => inMonth(m.month))].find((d) => d >= today && !isPaid(d));
  return { months, charges, total: round2(charges * sub.amount), next: next ?? null };
}

/** The same bill on another cycle: a monthly one goes by its day, the others by a date, worked out from one another. */
export function withCycle(sub: Subscription, cycle: Cycle, today = todayISO()): Subscription {
  if (cycle === "monthly") return { ...sub, cycle, billingDay: sub.billingDay ?? (sub.nextCharge ? Number(sub.nextCharge.slice(8, 10)) : null) };
  if (sub.nextCharge || !sub.billingDay) return { ...sub, cycle };
  return { ...sub, cycle, nextCharge: billDates({ ...sub, status: "active", cycle: "monthly" }, today, addDays(today, 62))[0] ?? "" };
}

export const chargeKey = (c: BillCharge) => `${c.sub.id}|${c.date}`;

/** Every charge between `from` and `to` (inclusive) — loan payments included — by date, each with the expense that paid it, if any. */
export function chargesBetween(ds: BillsData, from: string, to: string): LoggedCharge[] {
  const loans = (ds.plans ?? []).flatMap((p) => planCharges(p, from, to, ds.settings?.currency));
  // a loan payment counts as paid whenever the loan counts it (one logged on another day, paid ahead)
  const byLoan = new Map<string, { dates: string[]; by: (Transaction | undefined)[] }>();
  const loanPaid = (c: BillCharge) => {
    const p = c.plan!;
    let m = byLoan.get(p.id);
    if (!m) {
      const schedule = planSchedule(p, ds.settings?.currency);
      m = { dates: schedule.map((x) => x.date), by: loanPayments(p, schedule, ds.transactions).by };
      byLoan.set(p.id, m);
    }
    return m.by[m.dates.indexOf(c.date)];
  };
  return [...ds.subscriptions.flatMap((sub) => billDates(sub, from, to).map((date): BillCharge => ({ sub, date }))), ...loans]
    .map((c) => ({ ...c, paid: paidBy(c.sub, c.date, ds.transactions) ?? (c.plan ? loanPaid(c) : undefined) }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * Charges this month up to today (plus the last week, across a month boundary) that nothing
 * was logged for and that weren't skipped.
 */
export function dueBills(ds: BillsData, today = todayISO(), skipped: ReadonlySet<string> = new Set()): BillCharge[] {
  const weekAgo = addDays(today, -7);
  const monthStart = `${monthOf(today)}-01`;
  const from = weekAgo < monthStart ? weekAgo : monthStart;
  return chargesBetween(ds, from, today).filter((c) => !c.paid && !skipped.has(chargeKey(c)));
}

/**
 * Bills in `month` with nothing logged for them yet — still to come, or charged but not logged:
 * money already spoken for. None once the month is over (what happened is in the expenses by then).
 */
export function committedBills(
  ds: BillsData,
  month: string,
  today = todayISO(),
  skipped: ReadonlySet<string> = new Set(),
): BillCharge[] {
  const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
  if (last < today) return [];
  return chargesBetween(ds, `${month}-01`, last).filter((c) => !c.paid && !skipped.has(chargeKey(c)));
}

/** Charges after today, within `days` — `paid` when one was paid early. */
export function upcomingBills(ds: BillsData, today = todayISO(), days = 30): LoggedCharge[] {
  return chargesBetween(ds, addDays(today, 1), addDays(today, days));
}

/** The charge of each bill in `month` to show as logged or not: the first one not logged yet, else the last one. By bill id. */
export function monthCharges(ds: BillsData, month: string): Map<string, LoggedCharge> {
  const out = new Map<string, LoggedCharge>();
  for (const c of chargesBetween(ds, `${month}-01`, `${month}-${String(daysInMonth(month)).padStart(2, "0")}`)) {
    const cur = out.get(c.sub.id);
    // dates ascending: keep the first one not logged; while all so far are logged, move on to the latest
    if (!cur || cur.paid) out.set(c.sub.id, c);
  }
  return out;
}

/** What was paid for a bill so far, newest first. A part of a split purchase isn't the bill's whole amount, so those are left out. */
export function billPayments(sub: Subscription, transactions: Transaction[]): Transaction[] {
  return transactions
    .filter((t) => t.amount > 0 && !t.group && (t.billId === sub.id || (!t.billId && looksLikeBill(t, sub))))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export interface PriceRise {
  sub: Subscription;
  from: number;
  to: number;
  /** the first payment at the new price */
  since: string;
  /** what the difference comes to in a year */
  yearly: number;
  /** the list still has the old price */
  stale: boolean;
}

const CYCLES_A_YEAR = (cycle: Cycle) => (cycle === "weekly" ? 52 : 12 / CYCLE_MONTHS[cycle]);

/**
 * Bills and subscriptions that cost more than they used to, going by what was paid for them lately. Only when
 * it had a steady price to go up from: one whose amount changes every time isn't getting dearer.
 */
export function priceRises(ds: Pick<Dataset, "subscriptions" | "transactions">, today = todayISO(), days = 60): PriceRise[] {
  const same = (a: number, b: number) => Math.abs(a - b) < 0.005;
  return ds.subscriptions.flatMap((sub) => {
    if (sub.status !== "active" || sub.varies) return [];
    const paid = billPayments(sub, ds.transactions).filter((t) => t.date <= today);
    const to = paid[0]?.amount ?? 0;
    // how many of the last ones were at this price; the one before had the old one
    let n = 1;
    while (n < paid.length && same(paid[n].amount, to)) n++;
    const old = paid[n]?.amount ?? sub.amount;
    const steady = same(old, sub.amount) || (!!paid[n + 1] && same(paid[n + 1].amount, old));
    const since = paid[n - 1]?.date ?? "";
    // under a percent is rounding or an exchange rate; past double, it's another plan or two charges in one
    if (!paid.length || !steady || since < addDays(today, -days) || to <= old * 1.01 || to > old * 2) return [];
    return [{ sub, from: old, to, since, yearly: round2((to - old) * CYCLES_A_YEAR(sub.cycle)), stale: same(sub.amount, old) }];
  });
}

/**
 * The expense to log when a bill is marked paid — copying how the last one was logged, if any. `amount` is
 * what it was this time, for one that changes.
 * `paidOn` is for a charge paid ahead of time: the expense is dated that day when it still counts
 * for this charge (see paidBy), otherwise on the charge date.
 */
export function billTransaction(c: BillCharge, ds: Pick<Dataset, "transactions" | "settings">, now = new Date().toISOString(), paidOn?: string, amount = c.sub.amount): Transaction {
  const { sub } = c;
  const last = ds.transactions.find((t) => t.billId === sub.id || (!t.billId && looksLikeBill(t, sub)));
  const early = paidOn && paidOn < c.date && paidBy(sub, c.date, [{ date: paidOn, billId: sub.id, category: "", merchant: "", description: "" }]) ? paidOn : undefined;
  return {
    id: uid("t"),
    date: early ?? c.date,
    category: sub.category,
    subcategory: sub.subcategory || last?.subcategory || "",
    description: sub.name,
    amount: round2(amount),
    payment: sub.payment || last?.payment || ds.settings.paymentMethods[0] || "",
    type: last?.type ?? "fixed",
    // the bill's own priority; a loan's payment as the last one was logged
    priority: c.plan ? (last?.priority ?? "important") : sub.priority,
    // the bill's merchant, else the last one's — not the bill's name, which is what it was paid for
    merchant: sub.merchant || last?.merchant || "",
    recurring: true,
    notes: "",
    receiptUrl: "",
    createdAt: now,
    updatedAt: now,
    group: "",
    prices: [],
    billId: sub.id,
  };
}

/** A new recurring bill for an expense that repeats: charged again every `cycle` from that expense's date. */
export function billFromTransaction(
  tx: Pick<Transaction, "date" | "description" | "merchant" | "category" | "subcategory" | "amount" | "payment" | "priority">,
  cycle: Cycle,
  today = todayISO(),
): Subscription {
  const sub: Subscription = {
    id: uid("sub"),
    name: (tx.description || tx.merchant || tx.category).slice(0, 120),
    category: tx.category,
    subcategory: tx.subcategory,
    merchant: tx.merchant,
    amount: round2(Math.abs(tx.amount)),
    cycle,
    billingDay: cycle === "monthly" ? Number(tx.date.slice(8, 10)) : null,
    nextCharge: cycle === "monthly" ? "" : tx.date,
    payment: tx.payment,
    status: "active",
    trialEnd: "",
    priority: tx.priority,
    notes: "",
    kind: guessKind(tx.category),
    varies: false,
  };
  // longer cycles step from a known charge date: this expense's, moved on to the next one still to come
  if (cycle !== "monthly") sub.nextCharge = billDates(sub, addDays(today, 1), addDays(today, 400))[0] ?? tx.date;
  return sub;
}
