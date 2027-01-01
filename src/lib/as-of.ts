/**
 * What was known by the end of some day, for what's said about a month that's over: nothing from later, and nothing that's
 * changed today (a bill cancelled, a salary that went up, an account closed) says another thing about it. Pure.
 */
import { latestBalances } from "./goals";
import { planPaymentTest, planSchedule } from "./plans";
import { EVERY_MONTH } from "./plan-months";
import type { Cycle, Dataset, Plan, Subscription, Transaction } from "./types";
import { byDate, dayOf, daysBetween, localDay, monthOf, normalize } from "./utils";

/** Each cycle, up to how many days there are between two charges, and how long after one it's still running */
const CYCLES: [cycle: Cycle, apart: number, running: number][] = [["weekly", 10, 14], ["monthly", 45, 50], ["bimonthly", 75, 90], ["quarterly", 130, 140], ["semiannual", 250, 270], ["annual", 400, 400]];

/**
 * The bills there were, by what was paid for them: the list is as it is today. Null for one that had stopped, or was
 * paid only once: nothing says it comes again. It has no name: what paid it is known by its id, and no other expense that
 * looks like it is to be taken for one.
 */
function billThen(id: string, payments: Transaction[], day: string): Subscription | null {
  const last = payments[payments.length - 1];
  const before = payments[payments.length - 2];
  if (!before) return null;
  const gaps = payments.slice(1).map((p, i) => daysBetween(payments[i].date, p.date)).sort((a, b) => a - b);
  const cycle = CYCLES.find(([, apart]) => gaps[gaps.length >> 1] <= apart);
  if (!cycle || daysBetween(last.date, day) > cycle[2]) return null;
  return {
    id, name: "", category: last.category, subcategory: last.subcategory, merchant: "", payment: last.payment, priority: last.priority,
    amount: last.amount, varies: Math.abs(last.amount - before.amount) > 0.02 * last.amount, cycle: cycle[0], billingDay: dayOf(last.date), nextCharge: last.date, status: "active", trialEnd: "", kind: "bill", notes: "",
  };
}

/** A commitment as it was: still running if it was stopped later, without what was added to it since */
function planThen(p: Plan, day: string): Plan {
  const running = !p.endedOn || p.endedOn > day;
  const known = <T>(list: T[], month: (x: T) => string) => list.filter((x) => month(x) <= monthOf(day));
  return { ...p, ...(running && { status: "active" as const, endedOn: "" }), extras: known(p.extras, (x) => x.from), rateChanges: known(p.rateChanges, (x) => x.from), prepayments: known(p.prepayments, (x) => x.month) };
}

/** Everything as it was written down by the end of `day` */
export function asOf(ds: Dataset, day: string): Dataset {
  const month = monthOf(day);
  const by = <T extends { date: string }>(list: T[]) => list.filter((x) => x.date <= day);
  const began = <T extends { month: string }>(rows: T[]) => rows.filter((r) => r.month === EVERY_MONTH || r.month.slice(0, 7) <= month);

  const bought = ds.plans.filter((p) => localDay(p.createdAt) <= day);
  const plans = bought.map((p) => planThen(p, day));
  const paysPlan = planPaymentTest(plans);
  const spent = by(ds.transactions);
  // installments are written down as they're bought, the ones to come too; the ones cancelled since aren't there any more
  const parts = bought.filter((p) => p.kind === "installments").flatMap((p) => {
    const own = ds.transactions.filter((t) => t.billId === p.id);
    const cancelled = own.length && p.endedOn > day ? planSchedule(p).filter((s) => s.date > p.endedOn).map((s) => ({ ...own[0], id: `${p.id} ${s.seq}`, date: s.date, amount: s.amount })) : [];
    return [...own.filter((t) => t.date > day), ...cancelled.filter((t) => !own.some((o) => o.date === t.date))];
  });

  // which bill each one paid: the one it's linked to or, typed by hand, the others like it that were logged as fixed
  const billOf = (t: Transaction) => t.billId || (t.type === "fixed" || t.recurring ? `like ${normalize(t.category)} ${normalize(t.merchant || t.description)}` : "");
  const paid = new Map<string, Transaction[]>();
  for (const t of [...spent].sort(byDate)) {
    const id = paysPlan(t) ? "" : billOf(t);
    if (id) paid.set(id, [...(paid.get(id) ?? []), t]);
  }
  const bills = [...paid].map(([id, list]) => billThen(id, list, day)).filter((b) => b !== null);
  const isBill = new Set(bills.map((b) => b.id));

  const balances = by(ds.balances);
  const latest = latestBalances(balances, day);
  return {
    ...ds,
    // what was paid for one that isn't a bill here is spent like anything else
    transactions: [...spent.map((t) => (paysPlan(t) ? t : { ...t, billId: isBill.has(billOf(t)) ? billOf(t) : "" })), ...parts],
    moneyIn: by(ds.moneyIn),
    subscriptions: bills,
    plans,
    balances,
    // one with nothing in it is as good as closed: whether it's closed by now doesn't matter
    accounts: ds.accounts.filter((a) => latest.has(a.id)).map((a) => ({ ...a, archived: latest.get(a.id)!.balance === 0 })),
    incomes: began(ds.incomes),
    budgets: began(ds.budgets),
    // said since: it's worked out from the check-ins there were
    settings: { ...ds.settings, payday: "" },
  };
}
