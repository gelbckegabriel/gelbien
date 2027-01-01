/**
 * People made up to try the forecast of net worth on (worth-ahead.test.ts): their money is known every day, and what they'd
 * have written down by each one, which isn't all of it. Only for tests.
 */
import { buildDemoDataset } from "./demo";
import { estimatedValue } from "./goals";
import { balanceAt, installmentTransactions, planSchedule } from "./plans";
import type { Account, BalanceSnapshot, Dataset, MoneyIn, Plan, Subscription, Transaction } from "./types";
import { addDays, addMonths, dayOf, lastDayOf, monthOf, pad, round2, sum } from "./utils";

export interface Life {
  /** take-home pay a month, and what's spent day to day */
  net: number;
  spend: number;
  /** how unlike each other the months are, and how many big purchases there are in one */
  uneven: number;
  big: number;
  /** how often a month brings something that costs thousands: a tooth, a transmission */
  trouble: number;
  /** how much of the everyday spending is written down, and whether the rent is */
  logged: number;
  logsRent: boolean;
  /** paid every two weeks instead of on the 15th, and whether the app was told when */
  biweekly: boolean;
  saysPayday: boolean;
  /** what comes in goes up and down this much from month to month (someone who works for themselves) */
  patchy: number;
  /** put in investments a month, what was there at the start, and how much of them a month moves up or down */
  invest: number;
  invested: number;
  swing: number;
  car: boolean;
  yearlyBill: number;
  sideJobs: number;
  /** bought in installments, a month */
  buys: number;
  /** how many days behind they are writing it down */
  behind: number;
  /** how often a month's check-in is skipped */
  skips: number;
  /** spends this much more after eight months, and earns this much more after ten, said to the app or not */
  creep: number;
  raise: number;
  saysRaise: boolean;
  /** an old account or loan that's only added after five months */
  late: "account" | "loan" | null;
}
export const PLAIN_LIFE: Life = { net: 5000, spend: 2600, uneven: 0.35, big: 0, trouble: 0, logged: 1, logsRent: true, behind: 0, biweekly: false, saysPayday: false, patchy: 0, invest: 0, invested: 0, swing: 0.025, car: false, yearlyBill: 0, sideJobs: 0, buys: 0, skips: 0, creep: 0, raise: 0, saysRaise: true, late: null };

/** The same numbers every time, from a seed */
export function chance(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Someone, with some of everything */
export function anyone(seed: number): Life {
  const r = chance(seed);
  const yes = (part: number) => r() < part;
  const net = 3500 + r() * 4500;
  const car = yes(0.4);
  const invest = yes(0.6) ? 100 + r() * 500 : 0;
  return {
    net,
    spend: (net - 1500 - (car ? 465 : 0)) * (0.65 + r() * 0.35),
    uneven: 0.2 + r() * 0.5,
    big: r() * 0.5,
    trouble: yes(0.6) ? 0.05 : 0,
    logged: 0.8 + r() * 0.2,
    logsRent: !yes(0.12),
    behind: 0,
    biweekly: yes(0.6),
    saysPayday: false,
    patchy: yes(0.15) ? 0.15 + r() * 0.2 : 0,
    invest,
    invested: invest ? 5000 + r() ** 3 * 95000 : 0,
    swing: 0.01 + r() * 0.035,
    car,
    yearlyBill: yes(0.5) ? 500 + r() * 1200 : 0,
    sideJobs: yes(0.4) ? r() : 0,
    buys: yes(0.4) ? 0.25 : 0,
    skips: 0.12,
    creep: yes(0.35) ? (yes(0.65) ? 0.18 : -0.15) : 0,
    raise: yes(0.25) ? 0.08 : 0,
    saysRaise: yes(0.75),
    late: yes(0.1) ? "account" : yes(0.05) ? "loan" : null,
  };
}

const RENT = 1500;
const WORTH = 26000;

/** Their life, day by day. With `turn`, everything is as it was until that day and goes another way from then on. */
export function live(life: Life, seed: number, { start = "2025-06-01", months = 28, turn }: { start?: string; months?: number; turn?: { day: string; seed: number } } = {}) {
  let r = chance(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const demo = buildDemoDataset("en", "2026-12-16");
  const first = monthOf(start);
  const account = (id: string, type: Account["type"], depreciation = 0): Account => ({ id, name: id, institution: "", type, color: "#000", archived: false, notes: "", depreciation, hadBefore: false });
  const bill = (id: string, more: Partial<Subscription>): Subscription => ({ ...demo.subscriptions[0], id, name: id, cycle: "monthly", billingDay: null, nextCharge: "", status: "active", varies: false, ...more });
  const base = { ...demo.transactions[0], subcategory: "", type: "variable" as const, billId: "", recurring: false, group: "", prices: [] as number[] };
  const blank: Plan = { ...demo.plans[0], prepayments: [], extras: [], rateChanges: [], status: "active", endedOn: "", accountId: "", downPayment: 0, countAsDebt: true };

  const bought = `${addMonths(first, -5)}-01`;
  const loan: Plan | null = life.car ? { ...blank, id: "carplan", kind: "carLoan", name: "Car", price: 24000, rate: 6, count: 60, firstDate: `${addMonths(first, -5)}-15`, accountId: "carloan", createdAt: `${bought}T12:00:00Z` } : null;
  const payments = new Map((loan ? planSchedule(loan, "CAD") : []).map((p) => [p.date, p.amount]));
  const accounts = [account("bank", "chequing"), account("card", "credit"), ...(life.invest || life.invested ? [account("invested", "investment")] : []), ...(loan ? [account("car", "property", 15), account("carloan", "loan")] : []), ...(life.late ? [account("late", life.late === "loan" ? "loan" : "savings")] : [])];
  const yearly = `${pad(Math.floor(r() * 12) + 1)}-12`;
  const subscriptions = [bill("rent", { amount: RENT, billingDay: 1 }), ...(life.yearlyBill ? [bill("insurance", { amount: life.yearlyBill, cycle: "annual", nextCharge: `${start.slice(0, 4)}-${yearly}` })] : [])];
  const raised = addMonths(first, 10);
  const netIn = (month: string) => life.net * (month >= raised ? 1 + life.raise : 1);

  const transactions: Transaction[] = [];
  const moneyIn: MoneyIn[] = [];
  const balances: BalanceSnapshot[] = [];
  const plans: Plan[] = loan ? [loan] : [];
  const parts: Transaction[] = [];
  const truth = new Map<string, number>();
  let [bank, card, invested] = [9000 + r() * 6000, 0, life.invested || (life.invest ? 8000 + r() * 8000 : 0)];
  let [mood, swung, checks, n, work] = [1, 0, 1, 0, 1];
  const log = (date: string, amount: number, billId = "") => transactions.push({ ...base, id: `x${n++}`, date, amount: round2(amount), billId, createdAt: `${date}T18:00:00Z` });

  const end = lastDayOf(addMonths(first, months - 1));
  for (let day = start, i = 0; day <= end; day = addDays(day, 1), i++) {
    const [month, d] = [monthOf(day), dayOf(day)];
    if (turn && day === addDays(turn.day, 1)) r = chance(turn.seed);
    if (d === 1) {
      // some months cost more, often two in a row, and Christmas does
      swung = 0.35 * swung + normal() * life.uneven * 0.47;
      work = life.patchy ? Math.exp(normal() * life.patchy - life.patchy ** 2 / 2) : 1;
      mood = Math.exp(swung) * (month.endsWith("-12") ? 1.2 : 1) * (month >= addMonths(first, 8) ? 1 + life.creep : 1);
      checks = r() < life.skips ? 0 : 1 + Math.floor(r() * 4);
      invested *= 1.004 + normal() * life.swing;
    }
    if (d === checks) {
      const typed: Record<string, number> = { bank, card, invested, late: life.late === "loan" ? 20000 : 15000 };
      for (const a of accounts) {
        if (a.id === "late" && day < `${addMonths(first, 5)}-01`) continue;
        balances.push({ accountId: a.id, date: day, balance: a.id === "car" ? estimatedValue(a, { date: bought, balance: WORTH }, day) : a.id === "carloan" ? balanceAt(loan!, day, "CAD") : round2(typed[a.id]) });
      }
    }
    if (life.biweekly ? i % 14 === 4 : d === 15) bank += work * (life.biweekly ? (netIn(month) * 12) / 26 : netIn(month));
    if (d === 1) {
      bank -= RENT;
      if (life.logsRent) log(day, RENT, "rent");
    }
    if (d === 5) [bank, invested] = [bank - life.invest, invested + life.invest];
    if (life.yearlyBill && day.endsWith(yearly)) {
      bank -= life.yearlyBill;
      log(day, life.yearlyBill, "insurance");
    }
    if (payments.has(day)) {
      bank -= payments.get(day)!;
      log(day, payments.get(day)!, "carplan");
    }
    if (r() < 0.75) {
      const amount = (life.spend / 22.8) * mood * Math.exp(normal() * 0.8 - 0.32);
      if (r() < 0.6) card += amount;
      else bank -= amount;
      if (r() < life.logged) log(day, amount);
    }
    if (r() < life.big / 30.44) {
      const amount = 500 + r() * 1500;
      card += amount;
      log(day, amount);
    }
    if (r() < life.trouble / 30.44) {
      const amount = 2000 + r() * 4000;
      bank -= amount;
      log(day, amount);
    }
    if (r() < life.sideJobs / 30.44) {
      const amount = round2(150 + r() * 350);
      bank += amount;
      moneyIn.push({ id: `m${n++}`, date: day, amount, kind: "sideJob", from: "", description: "", notes: "", createdAt: `${day}T18:00:00Z`, updatedAt: "", goes: [], prices: [] });
    }
    if (r() < life.buys / 30.44) {
      const plan: Plan = { ...blank, id: `p${n++}`, kind: "installments", name: "Bought", price: round2(400 + r() * 1200), rate: 0, count: 6 + Math.floor(r() * 7), firstDate: addDays(day, 5), createdAt: `${day}T12:00:00Z` };
      plans.push(plan);
      parts.push(...installmentTransactions(plan, { ...base, createdAt: `${day}T12:00:00Z` }, () => `x${n++}`));
    }
    card += sum(parts.filter((x) => x.date === day), (x) => x.amount);
    if (d === 20) [bank, card] = [bank - card, 0];
    const owed = sum(parts.filter((x) => x.date > day), (x) => x.amount) + (loan ? balanceAt(loan, day, "CAD") : 0) + (life.late === "loan" ? 20000 : 0);
    truth.set(day, bank - card + invested + (loan ? estimatedValue(accounts.find((a) => a.id === "car")!, { date: bought, balance: WORTH }, day) : 0) + (life.late === "account" ? 15000 : 0) - owed);
  }

  /** What's in the app on `day` */
  const writtenBy = (day: string): Dataset => ({
    ...demo,
    budgets: [],
    goals: [],
    accounts,
    subscriptions,
    settings: { ...demo.settings, currency: "CAD", payday: !life.saysPayday ? "" : life.biweekly ? `biweekly:${addDays(start, 4)}` : "monthly:15" },
    incomes: [{ month: "default", gross: 0, net: life.net, note: "" }, ...(life.raise && life.saysRaise && monthOf(day) >= raised ? [{ month: `${raised}+`, gross: 0, net: netIn(raised), note: "" }] : [])],
    transactions: [...transactions.filter((x) => x.date <= addDays(day, -life.behind)), ...parts.filter((x) => x.createdAt.slice(0, 10) <= day)],
    moneyIn: moneyIn.filter((x) => x.date <= day),
    balances: balances.filter((b) => b.date <= day),
    plans: plans.filter((p) => p.createdAt.slice(0, 10) <= day),
  });
  /** What they really had as that month's balances would be typed, the same day as the last ones: without an account the app hadn't heard of */
  const hadIn = (month: string, day: string) => {
    const last = balances.filter((b) => b.date <= day);
    const unknown = life.late && !last.some((b) => b.accountId === "late") ? (life.late === "loan" ? -20000 : 15000) : 0;
    return truth.get(addDays(`${month}-${pad(dayOf(last.reduce((d, b) => (b.date > d ? b.date : d), start)))}`, -1))! - unknown;
  };
  return { writtenBy, hadIn };
}
