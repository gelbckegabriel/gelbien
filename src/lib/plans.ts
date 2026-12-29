/**
 * Payment plans: purchases split into installments, and loans (mortgages, car loans…), paid off month by
 * month. The schedule — each payment, how much of it is interest, what's still owed — is worked out from
 * the plan; nothing of it is stored. Pure, so it runs the same in demo and Google mode.
 */
import { paidBy } from "./bill-match";
import type { Dataset, Plan, PlanExtra, Prepayment, PrepayMode, RateChange, Subscription, Transaction } from "./types";
import { addDays, addMonths, byDate, clamp, compare, dayOf, daysBetween, daysInMonth, ISO_DATE, localDay, monthOf, pad, round2, sum, todayISO } from "./utils";

export interface PlanPayment {
  /** 1-based */
  seq: number;
  /** YYYY-MM-DD */
  date: string;
  amount: number;
  interest: number;
  principal: number;
  /** owed after this payment (and any one-time payment that month) */
  balance: number;
}

/** What was borrowed: the price less the down payment (installments: the whole price) */
export const financed = (p: Pick<Plan, "kind" | "price" | "downPayment">) => round2(Math.max(0, p.kind === "installments" ? p.price : p.price - p.downPayment));

/** The same day `months` later, kept inside shorter months (31 January → 28 February) */
export function shiftDate(iso: string, months: number): string {
  const month = addMonths(monthOf(iso), months);
  return `${month}-${pad(Math.min(dayOf(iso), daysInMonth(month)))}`;
}

/**
 * Interest per month. Canadian fixed-rate mortgages compound twice a year (it's the law), so theirs is the
 * monthly rate that matches that; everything else compounds monthly.
 */
export function monthlyRate(p: Pick<Plan, "kind" | "rate">, currency = ""): number {
  if (p.rate <= 0) return 0;
  return p.kind === "mortgage" && currency === "CAD" ? (1 + p.rate / 200) ** (1 / 6) - 1 : p.rate / 1200;
}

/** The extra paid on top of the payment in `month`: the latest change on or before it */
export function extraIn(extras: PlanExtra[], month: string): number {
  let out = 0;
  let at = "";
  for (const e of extras) if (e.from <= month && e.from >= at) [out, at] = [e.amount, e.from];
  return out;
}

/** Schedules already worked out, by plan and currency: every page asks for them many times */
const schedules = new WeakMap<Plan, Map<string, PlanPayment[]>>();

/** Every payment of a plan, first to last, with its extras and one-time payments. */
export function planSchedule(p: Plan, currency = ""): PlanPayment[] {
  let byCurrency = schedules.get(p);
  if (!byCurrency) schedules.set(p, (byCurrency = new Map()));
  let out = byCurrency.get(currency);
  if (!out) byCurrency.set(currency, (out = buildSchedule(p, currency)));
  return out;
}

function buildSchedule(p: Plan, currency: string): PlanPayment[] {
  if (financed(p) <= 0 || !ISO_DATE.test(p.firstDate)) return [];
  return p.kind === "installments" ? installmentSchedule(p) : loanSchedule(p, currency);
}

/** 1200 months is the end of anything. (A sheet can say any number: a list that long would take all the memory there is.) */
export const LONGEST = 1200;
const termOf = (p: Plan) => clamp(Math.round(p.count), 1, LONGEST);

/** Interest-free parts of the total: equal, the last one taking the cents left over */
function installmentSchedule(p: Plan): PlanPayment[] {
  const n = termOf(p);
  let balance = financed(p);
  const part = round2(balance / n);
  return Array.from({ length: n }, (_, i) => {
    const amount = i === n - 1 ? balance : part;
    balance = round2(balance - amount);
    return { seq: i + 1, date: shiftDate(p.firstDate, i), amount, interest: 0, principal: amount, balance };
  });
}

/** Balances are in cents: under half of one, nothing is owed */
const isPaidOff = (balance: number) => balance <= 0.005;

/**
 * A loan, payment by payment. Between payments, three things can change where it's heading: a one-time
 * payment (payDown), a new rate (changeRate), and the extras on top of the payment. What it goes by from
 * there on is kept in `balance`, `rate`, `payment` (or `share`) and `last`.
 */
function loanSchedule(p: Plan, currency: string): PlanPayment[] {
  const decreasing = p.amortization === "sac";
  let balance = financed(p);
  /** per month, the one in effect */
  let rate = monthlyRate(p, currency);

  /** The payment that clears `owed` in `left` equal payments at `r` a month */
  const levelPayment = (owed: number, left: number, r = rate) => (left <= 0 ? owed : r > 0 ? (owed * r) / (1 - (1 + r) ** -left) : owed / left);

  // the payment planned to be the last: the term, until a one-time payment or a new rate moves it
  let last = termOf(p);
  let payment = levelPayment(balance, last); // fixed payments (Price)
  let share = balance / last; // decreasing payments (SAC): the same part of the debt every month

  /** How many payments of `pay` (extras aside) it takes to clear `owed` at `r` a month. Infinity: it never would */
  const paymentsLeft = (owed: number, pay: number, r = rate) => {
    if (isPaidOff(owed)) return 0;
    if (decreasing) return Math.ceil(owed / share - 1e-9);
    if (pay <= 0) return Infinity;
    if (r <= 0) return Math.ceil(owed / pay - 1e-9);
    const x = 1 - (r * owed) / pay;
    return x <= 0 ? Infinity : Math.ceil(-Math.log(x) / Math.log(1 + r) - 1e-9);
  };

  /** A one-time payment, made after payment `k` (0: before the first one, so straight off what's borrowed) */
  const payDown = (x: Prepayment, k: number) => {
    balance = round2(balance - Math.min(balance, x.amount));
    if (isPaidOff(balance)) return;
    if (x.mode === "lower") {
      // keep the end date: spread what's left over the payments still to come
      const left = Math.max(1, last - k);
      payment = levelPayment(balance, left);
      share = balance / left;
    } else {
      // same payment, fewer of them
      last = Math.max(k + 1, Math.min(last, k + paymentsLeft(balance, payment)));
    }
  };

  /** A new rate from payment `k` on: what's owed now is all it works on, earlier payments stay as they were */
  const changeRate = (change: RateChange, k: number) => {
    const newRate = monthlyRate({ kind: p.kind, rate: change.rate }, currency);
    // decreasing payments: the same part of the debt every month, only the interest on it changes
    if (!decreasing) {
      // where it's heading at the old rate (never past the term): the end date a renewal keeps
      const heading = Math.max(1, Math.min(last - k + 1, paymentsLeft(balance, payment)));
      const samePayment = paymentsLeft(balance, payment, newRate);
      if (change.keep === "payment" && payment > balance * newRate + 0.005 && k - 1 + samePayment <= LONGEST) {
        // the payment stays, the end moves (later with a higher rate, sooner with a lower one)
        last = k - 1 + samePayment;
      } else {
        // the end stays and the payment changes — also when the old payment wouldn't even cover the new
        // interest, or only just (it would take past a hundred years)
        payment = levelPayment(balance, heading, newRate);
        last = k - 1 + heading;
      }
    }
    rate = newRate;
  };

  const firstMonth = monthOf(p.firstDate);
  const prepayments = [...p.prepayments].sort((a, b) => compare(a.month, b.month));
  const rateChanges = (p.rateChanges ?? []).filter((c) => /^\d{4}-\d{2}$/.test(c.from)).sort((a, b) => compare(a.from, b.from));

  for (const x of prepayments) if (x.month < firstMonth) payDown(x, 0);

  const out: PlanPayment[] = [];
  for (let k = 1; !isPaidOff(balance) && k <= LONGEST; k++) {
    const date = shiftDate(p.firstDate, k - 1);
    const month = monthOf(date);
    while (rateChanges.length && rateChanges[0].from <= month) changeRate(rateChanges.shift()!, k);

    const interest = round2(balance * rate);
    // the last planned payment clears what's left (the cents rounding leaves behind);
    // in cents, so the payment is exactly its interest plus its principal
    const planned = (decreasing ? share : payment - interest) + extraIn(p.extras, month);
    const principal = k >= last ? balance : round2(Math.min(balance, Math.max(0, planned)));
    balance = round2(balance - principal);
    for (const x of prepayments) if (x.month === month) payDown(x, k);
    out.push({ seq: k, date, amount: round2(interest + principal), interest, principal, balance });
  }
  return out;
}

/**
 * Where a loan's payments go, year by year: what pays the loan itself down (principal) and what's
 * interest — early on, mostly interest — with what's still owed at the end of each year.
 */
export function yearlySplit(schedule: PlanPayment[]): { year: string; principal: number; interest: number; balance: number }[] {
  const out: { year: string; principal: number; interest: number; balance: number }[] = [];
  for (const pay of schedule) {
    const year = pay.date.slice(0, 4);
    let row = out.at(-1);
    if (row?.year !== year) out.push((row = { year, principal: 0, interest: 0, balance: 0 }));
    row.principal = round2(row.principal + pay.principal);
    row.interest = round2(row.interest + pay.interest);
    row.balance = pay.balance;
  }
  return out;
}

/** Owed on `asOf`, after the payments made by then: what was borrowed before the first one. */
export function balanceAt(p: Plan, asOf = todayISO(), currency = ""): number {
  let owed = financed(p);
  let through = ""; // month of the last payment made by then
  for (const pay of planSchedule(p, currency)) {
    if (pay.date > asOf) break;
    owed = pay.balance;
    through = monthOf(pay.date);
  }
  // the schedule counts a one-time payment along with its month's payment: one made this month ahead of
  // that payment (or before the first one) is already off what's owed
  const early = sum(p.prepayments.filter((x) => x.month > through && x.month <= monthOf(asOf)), (x) => x.amount);
  return round2(Math.max(0, owed - early));
}

export interface PlanStanding {
  schedule: PlanPayment[];
  /** payments made: a loan's, the ones marked paid (and those before it was added); installments', those past */
  paid: number;
  /** for each payment of the schedule, whether it's been made */
  made: boolean[];
  /** the first payment not made yet (it may be overdue) */
  next: PlanPayment | null;
  /** still owed */
  owed: number;
  /** month of the first and last payments (YYYY-MM) */
  start: string;
  end: string;
  done: boolean;
  /** interest still to pay */
  interestLeft: number;
}

/**
 * Which of a loan's payments have been made, and the expense that paid each (none for one made before
 * Gelbien knew of the loan). Those before it was added to Gelbien happened before it
 * knew of the loan; since then, a payment is made once it's marked paid — the expense that covers it the
 * way "were these paid?" sees it (linked, or typed in looking like it, around its date), or any other
 * payment logged for the loan (ahead of time, or late), which goes to the earliest one still open.
 */
export function loanPayments<T extends Pick<Transaction, "id" | "date" | "billId" | "category" | "merchant" | "description">>(
  p: Plan,
  schedule: PlanPayment[],
  transactions: T[],
  today = todayISO(),
): { made: boolean[]; by: (T | undefined)[] } {
  const tracked = trackedFrom(p);
  const made = schedule.map((pay) => pay.date < tracked);
  const by: (T | undefined)[] = schedule.map(() => undefined);
  const candidates = transactions.filter((t) => t.billId === p.id || (!t.billId && t.category === p.category));
  if (!candidates.length) return { made, by };
  const used = new Set<string>();
  // the payments that are due (or about to be): by the expense around their date
  const horizon = addDays(today, 45);
  schedule.forEach((pay, i) => {
    if (made[i] || pay.date > horizon) return;
    const t = paidBy(planBill(p, pay, schedule.length), pay.date, candidates.filter((x) => !used.has(x.id)));
    if (t) {
      made[i] = true;
      by[i] = t;
      used.add(t.id);
    }
  });
  // the rest of the payments logged for it (paid well ahead, or late): one payment each, in order
  const lo = addDays(tracked, -31);
  for (const t of [...candidates].sort(byDate)) {
    if (used.has(t.id) || t.billId !== p.id || t.date < lo) continue;
    const i = made.indexOf(false);
    if (i < 0) break;
    made[i] = true;
    by[i] = t;
    used.add(t.id);
  }
  return { made, by };
}

/**
 * Where a plan stands today. Installments go by their expenses (`transactions`), which can be edited or
 * deleted one by one; a loan by the payments marked paid (see loanPayments): what's owed is what was
 * borrowed less what those paid down and the one-time payments made so far.
 */
export function planStanding(p: Plan, ds: Pick<Dataset, "transactions"> & Partial<Pick<Dataset, "settings">>, today = todayISO()): PlanStanding {
  const schedule = planSchedule(p, ds.settings?.currency);
  const start = monthOf(schedule[0]?.date ?? (p.firstDate || today));
  return p.kind === "installments" ? installmentStanding(p, schedule, start, ds.transactions, today) : loanStanding(p, schedule, start, ds.transactions, today);
}

function installmentStanding(p: Plan, schedule: PlanPayment[], start: string, transactions: Transaction[], today: string): PlanStanding {
  const parts = installmentsOf(p, transactions);
  const left = p.status === "cancelled" ? [] : parts.filter((t) => t.date > today);
  const paid = parts.length - left.length;
  const owed = round2(sum(left, (t) => t.amount));
  const [next] = left;
  return {
    schedule,
    paid,
    made: schedule.map((_, i) => i < paid),
    next: next ? { seq: paid + 1, date: next.date, amount: next.amount, interest: 0, principal: next.amount, balance: round2(owed - next.amount) } : null,
    owed,
    start,
    end: monthOf(parts.at(-1)?.date ?? schedule.at(-1)?.date ?? p.firstDate),
    done: left.length === 0,
    interestLeft: 0,
  };
}

function loanStanding(p: Plan, schedule: PlanPayment[], start: string, transactions: Transaction[], today: string): PlanStanding {
  const cancelled = p.status === "cancelled";
  const { made } = loanPayments(p, schedule, transactions, today);
  const next = made.indexOf(false);
  const paidDown = sum(schedule.filter((_, i) => made[i]), (pay) => pay.principal);
  const oneTime = sum(p.prepayments.filter((x) => x.month <= monthOf(today)), (x) => x.amount);
  return {
    schedule,
    paid: made.filter(Boolean).length,
    made,
    next: cancelled || next < 0 ? null : schedule[next],
    owed: cancelled ? 0 : round2(Math.max(0, financed(p) - paidDown - oneTime)),
    start,
    end: schedule.length ? monthOf(schedule.at(-1)!.date) : start,
    done: cancelled || next < 0,
    interestLeft: round2(sum(schedule.filter((_, i) => !made[i]), (pay) => pay.interest)),
  };
}

/**
 * What's owed on a loan on `date`: today (or later), going by the payments marked paid (planStanding);
 * an earlier day, by its schedule — as if each payment went out on its date.
 */
export function owedOn(p: Plan, ds: Pick<Dataset, "transactions"> & Partial<Pick<Dataset, "settings">>, date: string, today = todayISO()): number {
  return date >= today ? planStanding(p, ds, today).owed : balanceAt(p, date, ds.settings?.currency);
}

/**
 * What links an extra payment's expense to its loan. Not the plan's id: an expense with that one is the
 * month's regular payment (see paidBy), and the extra would stand in for it.
 */
const EXTRA = "~extra";
export const extraPaymentLink = (planId: string) => `${planId}${EXTRA}`;
const isExtraPayment = (t: Pick<Transaction, "billId">) => t.billId.endsWith(EXTRA);
/** The plan an expense's link leads to, extra payment or not */
const linkedPlanId = (t: Pick<Transaction, "billId">) => (isExtraPayment(t) ? t.billId.slice(0, -EXTRA.length) : t.billId);

/**
 * Tells the expenses that pay a plan — its installments, loan payments and extra payments — from the
 * rest. They count on the budget's own Commitments line, not against their category's limit.
 */
export function planPaymentTest(plans: Pick<Plan, "id">[] | undefined): (t: Pick<Transaction, "billId">) => boolean {
  const ids = new Set((plans ?? []).map((p) => p.id));
  return (t) => ids.has(linkedPlanId(t));
}

/** The same amount, to the cent */
const sameMoney = (a: number, b: number) => Math.abs(a - b) < 0.005;

/**
 * Keeps a loan's extra payments in step with the expenses that record them (paid from the month's
 * money): an expense deleted takes its extra payment off the loan, one edited moves or resizes it, one
 * brought back (undo) puts it back. Compares the data before and after a change and returns the plan
 * updates to make with it. `modes` remembers, by expense, whether a removed one finished the loan
 * sooner or lowered the payment, so an undo restores it as it was.
 */
export function linkedPlanChanges(
  before: Pick<Dataset, "transactions" | "plans">,
  after: Pick<Dataset, "transactions" | "plans">,
  modes: Map<string, PrepayMode>,
): { op: "upsertPlan"; plan: Plan }[] {
  const extras = (txs: Transaction[]) => new Map(txs.filter(isExtraPayment).map((t) => [t.id, t]));
  const was = extras(before.transactions);
  const now = extras(after.transactions);
  const isIn = (others: Map<string, Transaction>) => (t: Transaction) => {
    const other = others.get(t.id);
    return !!other && other.billId === t.billId && monthOf(other.date) === monthOf(t.date) && sameMoney(other.amount, t.amount);
  };
  // one that was edited is both: its old self goes, its new one comes
  const removed = [...was.values()].filter((t) => !isIn(now)(t));
  const added = [...now.values()].filter((t) => !isIn(was)(t));
  if (!removed.length && !added.length) return [];

  const plans = new Map(after.plans.map((p) => [p.id, p]));
  const changed = new Map<string, Plan>();
  const planOf = (t: Transaction) => changed.get(linkedPlanId(t)) ?? plans.get(linkedPlanId(t));
  const recordedAs = (t: Transaction) => (x: Prepayment) => x.month === monthOf(t.date) && sameMoney(x.amount, t.amount);
  for (const t of removed) {
    const p = planOf(t);
    const i = p?.prepayments.findIndex(recordedAs(t)) ?? -1;
    if (!p || i < 0) continue; // already gone (taken off in the plan itself)
    modes.set(t.id, p.prepayments[i].mode);
    changed.set(p.id, { ...p, prepayments: p.prepayments.filter((_, j) => j !== i) });
  }
  for (const t of added) {
    const p = planOf(t);
    if (!p || p.kind === "installments" || p.prepayments.some(recordedAs(t))) continue; // already there (recorded with the plan)
    changed.set(p.id, { ...p, prepayments: [...p.prepayments, { month: monthOf(t.date), amount: round2(t.amount), mode: modes.get(t.id) ?? "shorten" }] });
  }
  return [...changed.values()].map((plan) => ({ op: "upsertPlan" as const, plan }));
}

/** How a payment is called where it's listed or logged: "Car loan · 3/60" */
const paymentLabel = (p: Pick<Plan, "name">, seq: number, count: number) => `${p.name} · ${seq}/${count}`;

/** Which of a loan's payments an expense was logged for: by its label, else the one due closest to it (within three weeks) */
function paymentLogged(t: Transaction, p: Plan, schedule: PlanPayment[]): PlanPayment | undefined {
  const byLabel = schedule.find((pay) => t.description === paymentLabel(p, pay.seq, schedule.length));
  if (byLabel) return byLabel;
  const gap = (pay: PlanPayment) => Math.abs(daysBetween(pay.date, t.date));
  return schedule.filter((pay) => gap(pay) <= 21).sort((a, b) => gap(a) - gap(b))[0];
}

/**
 * Keeps a loan's logged payments in step with its plan. When the plan changes, a payment logged at what
 * the plan said it would be follows the new figure — and its "Name · 3/60" label a new name or count, its
 * category a new one. One typed in differently (what the bank actually took) is left as it is. A change
 * that starts later (an extra, a new rate, a one-time payment) leaves the plan's earlier payments as they
 * were, so their logs don't move either: only a correction of the loan itself reaches back.
 */
export function linkedPaymentChanges(
  before: Pick<Dataset, "transactions" | "plans">,
  after: Pick<Dataset, "transactions" | "plans">,
  currency = "",
  now = new Date().toISOString(),
): { op: "updateTransaction"; tx: Transaction }[] {
  const out: { op: "updateTransaction"; tx: Transaction }[] = [];
  const previous = new Map(before.plans.map((p) => [p.id, p]));
  for (const p of after.plans) {
    const prev = previous.get(p.id);
    if (!prev || prev === p || p.kind === "installments") continue;
    const oldSchedule = planSchedule(prev, currency);
    const newSchedule = planSchedule(p, currency);
    for (const t of after.transactions) {
      if (t.billId !== p.id) continue;
      const oldPay = paymentLogged(t, prev, oldSchedule);
      const newPay = oldPay && newSchedule[oldPay.seq - 1];
      if (!newPay) continue;
      const amount = sameMoney(t.amount, oldPay.amount) ? newPay.amount : t.amount;
      // the label follows a new name, or a correction that reaches this payment — not a count that a
      // change starting later shortened
      const relabel = (prev.name !== p.name || !sameMoney(newPay.amount, oldPay.amount)) && t.description === paymentLabel(prev, oldPay.seq, oldSchedule.length);
      const description = relabel ? paymentLabel(p, newPay.seq, newSchedule.length) : t.description;
      const moved = t.category === prev.category && prev.category !== p.category;
      const category = moved ? p.category : t.category;
      const subcategory = moved || (t.category === p.category && t.subcategory === prev.subcategory) ? p.subcategory : t.subcategory;
      if (!sameMoney(amount, t.amount) || description !== t.description || category !== t.category || subcategory !== t.subcategory) {
        out.push({ op: "updateTransaction", tx: { ...t, amount, description, category, subcategory, updatedAt: now } });
      }
    }
  }
  return out;
}

type PlanData = Pick<Dataset, "transactions"> & Partial<Pick<Dataset, "settings">>;

/** A plan's payments by its own dates: its installments as logged, or the loan's schedule */
export const paymentsOf = (p: Plan, ds: PlanData): { date: string; amount: number }[] => (p.kind === "installments" ? installmentsOf(p, ds.transactions) : planSchedule(p, ds.settings?.currency));

/** What falls in `month` by a plan's own dates */
const dueIn = (p: Plan, month: string, ds: PlanData): number => sum(paymentsOf(p, ds).filter((x) => monthOf(x.date) === month), (x) => x.amount);

/** What a plan takes out of `month`: its installment(s) that month, or the loan's payment */
export function planAmountIn(p: Plan, month: string, ds: PlanData): number {
  return p.status === "active" ? round2(dueIn(p, month, ds)) : 0;
}

/**
 * The budget's Commitments line for `month`: what the plans take (installments falling in it, loan
 * payments due — from when each loan was added) and what's been logged against them. An extra payment
 * made from the month's money counts as planned too (`extra`): it was decided, not overspent.
 */
export function commitmentsIn(ds: Partial<Pick<Dataset, "plans">> & PlanData, month: string): { planned: number; paid: number; extra: number } {
  const paysPlan = planPaymentTest(ds.plans);
  const payments = ds.transactions.filter((t) => monthOf(t.date) === month && paysPlan(t));
  const counts = (p: Plan) => {
    // a cancelled purchase keeps the installments already paid, and those still count
    if (p.kind === "installments") return true;
    if (month < monthOf(trackedFrom(p))) return false;
    // one that was stopped was still due in the months before, and in that one if it was paid
    return p.status === "active" || (!!p.endedOn && (month < monthOf(p.endedOn) || (month === monthOf(p.endedOn) && payments.some((t) => t.billId === p.id))));
  };
  const planned = sum((ds.plans ?? []).filter(counts), (p) => dueIn(p, month, ds));
  const extra = sum(payments.filter(isExtraPayment), (t) => t.amount);
  return { planned: round2(planned + extra), paid: round2(sum(payments, (t) => t.amount)), extra: round2(extra) };
}

/**
 * Whether a commitment had payments before this month: stopping it then keeps it, for those months' plans and net worth
 * (deleting it would rewrite them). Without any, it can go for good.
 */
export function hasPast(p: Plan, ds: PlanData, today = todayISO()): boolean {
  const start = `${monthOf(today)}-01`;
  const paid = p.kind === "installments" ? installmentsOf(p, ds.transactions) : loanPayments(p, planSchedule(p, ds.settings?.currency), ds.transactions, today).by;
  return paid.some((t) => t && t.date < start);
}

/** A commitment stopped today */
export const stopped = (p: Plan, today = todayISO()): Plan => ({ ...p, status: "cancelled", endedOn: today });

/** The expenses of an installment plan, by date */
export function installmentsOf(p: Pick<Plan, "id">, transactions: Transaction[]): Transaction[] {
  return transactions.filter((t) => t.billId === p.id).sort(byDate);
}

/**
 * The expenses for a purchase split into installments: one per month from the plan's first date, each
 * labelled "3/12" and linked to the plan by `billId`. `base` is the expense as typed (category, priority…).
 */
export function installmentTransactions(p: Plan, base: Omit<Transaction, "id" | "date" | "amount" | "description" | "billId" | "group" | "prices">, newId: () => string): Transaction[] {
  const schedule = planSchedule(p);
  return schedule.map((pay) => ({
    ...base,
    id: newId(),
    date: pay.date,
    amount: pay.amount,
    description: paymentLabel(p, pay.seq, schedule.length),
    group: "",
    prices: [],
    billId: p.id,
  }));
}

/** From when a plan's payments are tracked: the month it was added (earlier ones happened before Gelbien knew of it) */
export function trackedFrom(p: Plan): string {
  const day = localDay(p.createdAt);
  const added = day && `${monthOf(day)}-01`;
  return added > p.firstDate ? added : p.firstDate;
}

/** A loan payment as a bill, so it shows wherever bills do — upcoming, "were these paid?", the budget's committed money */
export function planBill(p: Plan, pay: PlanPayment, count: number): Subscription {
  return {
    id: p.id,
    name: paymentLabel(p, pay.seq, count),
    category: p.category,
    amount: pay.amount,
    cycle: "monthly",
    billingDay: dayOf(p.firstDate),
    payment: p.payment,
    status: "active",
    trialEnd: "",
    priority: "essential",
    notes: "",
    nextCharge: "",
    kind: "bill",
    subcategory: p.subcategory,
    merchant: p.merchant,
    varies: false,
  };
}

/** A loan's payments due between `from` and `to` (inclusive), as bills */
export function planCharges(p: Plan, from: string, to: string, currency = ""): { sub: Subscription; date: string; plan: Plan }[] {
  // installments log themselves; a loan that was stopped had payments until then
  if (p.kind === "installments" || (p.status !== "active" && !p.endedOn)) return [];
  if (p.endedOn && p.endedOn < to) to = p.endedOn;
  const schedule = planSchedule(p, currency);
  const start = trackedFrom(p);
  return schedule.filter((s) => s.date >= from && s.date <= to && s.date >= start).map((s) => ({ sub: planBill(p, s, schedule.length), date: s.date, plan: p }));
}

/** Installments still to pay on `asOf` that count as a debt in net worth (from plans bought by then, and not cancelled yet) */
export function installmentsOwed(ds: Partial<Pick<Dataset, "plans" | "transactions">>, asOf = todayISO()): number {
  let owed = 0;
  for (const p of ds.plans ?? []) {
    const running = p.status === "active" || asOf < p.endedOn;
    if (p.kind !== "installments" || !running || !p.countAsDebt || localDay(p.createdAt) > asOf) continue;
    for (const t of ds.transactions ?? []) if (t.billId === p.id && t.date > asOf) owed += t.amount;
    // the ones that were to come when the rest was cancelled were owed until then; their expenses are gone
    if (p.status !== "active") owed += sum(planSchedule(p).filter((pay) => pay.date > p.endedOn), (pay) => pay.amount);
  }
  return round2(owed);
}

export interface Commitments {
  /** committed in the current month, and in the next one that's different (a plan starting or ending) */
  thisMonth: number;
  change: { month: string; total: number } | null;
  /** everything still owed across the plans */
  owed: number;
  lines: { plan: Plan; standing: PlanStanding; monthly: number }[];
  /** plans ending in the next five years: the month money frees up, and how much */
  frees: { plan: Plan; month: string; amount: number }[];
}

/** The plans still running: what they take each month, what's still owed, when money frees up. */
export function commitments(ds: Pick<Dataset, "plans"> & PlanData, today = todayISO()): Commitments {
  const month = monthOf(today);
  const lines = ds.plans
    .filter((p) => p.status === "active")
    .map((plan) => {
      const standing = planStanding(plan, ds, today);
      // this month's payment, or the next one when it hasn't started (or this month's is already behind it)
      const monthly = planAmountIn(plan, month, ds) || standing.next?.amount || 0;
      return { plan, standing, monthly };
    })
    .filter((l) => !l.standing.done || planAmountIn(l.plan, month, ds) > 0)
    .sort((a, b) => compare(a.standing.end, b.standing.end));
  const total = (m: string) => round2(sum(lines, (l) => planAmountIn(l.plan, m, ds)));
  const thisMonth = total(month);
  let change: Commitments["change"] = null;
  for (let i = 1; i <= 24 && !change; i++) {
    const m = addMonths(month, i);
    const t = total(m);
    // a last installment a few cents off (what's left after rounding) isn't a change worth showing
    if (Math.abs(t - thisMonth) >= 1) change = { month: m, total: t };
  }
  const horizon = addMonths(month, 60);
  return {
    thisMonth,
    change,
    owed: round2(sum(lines, (l) => l.standing.owed)),
    lines,
    frees: lines
      .filter((l) => l.standing.end < horizon)
      // the regular payment, not the last one (often a smaller remainder)
      .map((l) => ({ plan: l.plan, month: addMonths(l.standing.end, 1), amount: l.monthly }))
      .filter((f) => f.month > month),
  };
}
