/**
 * What the server accepts: every change is checked against these before it's written to the sheet, and a
 * backup before it's restored.
 */
import { z } from "zod";
import { CURRENCY, guessKind, withPriorities } from "./defaults";
import {
  ACCOUNT_TYPES, AMORTIZATIONS, CYCLES, EXPENSE_TYPES, GOAL_STATUSES, LOCALE_IDS, MONEY_IN_KINDS, PLAN_KINDS, PLAN_STATUSES, PREPAY_MODES, PRIORITIES, RATE_KEEPS, SUB_KINDS, SUB_STATUSES,
  type Dataset, type Mutation,
} from "./types";
import { paydayCode } from "./payday";
import { EVERY_MONTH, ONWARDS } from "./plan-months";
import { currencyCode, dateFromText, ISO_DATE, ISO_MONTH } from "./utils";

/*
 * How long a text can be: more than anyone types in the app, whose fields stop well before. Most of what's checked here was
 * read from the sheet, where a cell takes a whole page: one that's too long would have a whole import or backup refused.
 */
const text = (max: number) => z.string().max(max);
const NAME = 500;
const WORDS = 10_000;
const CODE = 200;
const id = text(CODE).min(1);
const isoDate = z.string().regex(ISO_DATE);
const isoMonth = z.string().regex(ISO_MONTH);
/** The day of something that happened: a backup can have one that was typed by hand in the sheet ("31/12/2026") */
const day = z.string().transform(dateFromText).pipe(isoDate);
const orNone = <T extends z.ZodType>(schema: T) => z.union([schema, z.literal("")]);
const money = z.number().finite().gte(-1e9).lte(1e9);
/** Budgets and income: a month, every month from one on, or every month (plan-months.ts) */
const budgetMonth = z.union([z.literal(EVERY_MONTH), isoMonth, z.string().regex(ONWARDS)]);

const transactionSchema = z.object({
  id,
  date: day,
  category: text(NAME),
  subcategory: text(NAME),
  description: text(WORDS),
  amount: money,
  payment: text(NAME),
  type: z.enum(EXPENSE_TYPES),
  priority: z.enum(PRIORITIES),
  merchant: text(NAME),
  recurring: z.boolean(),
  notes: text(WORDS),
  receiptUrl: text(WORDS),
  createdAt: text(CODE),
  updatedAt: text(CODE),
  // defaults: backups made before splits / bills existed still restore
  group: text(CODE).default(""),
  billId: text(CODE).default(""),
  // and before a category's prices were kept
  prices: z.array(money).max(500).default([]),
});

const categorySchema = z.object({
  name: text(NAME).min(1),
  color: text(CODE),
  icon: text(CODE),
  order: z.number().finite(),
  subcategories: z.array(text(NAME)).max(1000),
  archived: z.boolean(),
  formerly: z.array(text(NAME)).max(50).default([]),
  subsFormerly: z.record(text(NAME), text(NAME)).default({}),
});

const budgetLine = z.object({ month: budgetMonth, category: text(NAME), amount: money });
const incomeLine = z.object({ month: budgetMonth, gross: money, net: money, note: text(WORDS) });

const subscriptionFields = z.object({
  id,
  name: text(NAME).min(1),
  category: text(NAME),
  amount: money,
  cycle: z.enum(CYCLES),
  billingDay: z.number().int().min(1).max(31).nullable(),
  payment: text(NAME),
  status: z.enum(SUB_STATUSES),
  trialEnd: orNone(isoDate),
  notes: text(WORDS),
  nextCharge: orNone(isoDate).default(""),
  // optional so backups from before bills and subscriptions were told apart still restore
  kind: z.enum(SUB_KINDS).optional(),
  subcategory: text(NAME).default(""),
  merchant: text(NAME).default(""),
  varies: z.boolean().default(false),
});

const withKind = <T extends z.output<typeof subscriptionFields>>(s: T) => ({ ...s, kind: s.kind ?? guessKind(s.category) });

const subscriptionSchema = subscriptionFields.extend({ priority: z.enum(PRIORITIES).default("important") }).transform(withKind);

// in a backup: from before recurring payments had a priority, with the "worth it?" rating they had instead
const storedSubscriptionSchema = subscriptionFields
  .extend({ priority: z.enum(PRIORITIES).optional(), worthIt: z.enum(["yes", "maybe", "no"]).optional() })
  .transform(withKind);

const settingsSchema = z.object({
  currency: z.string().transform((c) => currencyCode(c) || CURRENCY),
  locale: z.enum(LOCALE_IDS),
  reserve: money,
  paymentMethods: z.array(text(NAME)).max(200),
  paymentStyles: z.record(text(NAME), z.object({ icon: text(CODE), color: text(CODE) })).default({}),
  formerPayments: z.record(text(NAME), text(NAME)).default({}),
  warnAt: z.number().gt(0).lte(1),
  // optional so backups made before Goals existed still restore
  checkInDay: z.number().int().min(1).max(28).default(1),
  // one that can't be made out is none
  payday: text(CODE).default("").transform(paydayCode),
  tourSeen: z.number().int().min(0).max(1000).default(0),
});

const accountSchema = z.object({
  id,
  name: text(NAME).min(1),
  institution: text(NAME),
  type: z.enum(ACCOUNT_TYPES),
  color: text(CODE),
  archived: z.boolean(),
  notes: text(WORDS),
  depreciation: z.number().min(0).max(100).default(0),
  hadBefore: z.boolean().default(false),
});

const balanceSchema = z.object({ accountId: id, date: isoDate, balance: money });

const goalSchema = z.object({
  id,
  name: text(NAME).min(1),
  icon: text(CODE),
  color: text(CODE),
  target: money,
  targetDate: orNone(isoDate),
  accountIds: z.array(text(CODE)).max(20),
  saved: money,
  monthlyContribution: money,
  annualReturn: z.number().finite().gte(-50).lte(50),
  status: z.enum(GOAL_STATUSES),
  order: z.number().finite(),
  notes: text(WORDS),
  createdAt: text(CODE),
  // defaults: goals saved before contributions could start later or skip months
  startMonth: orNone(isoMonth).default(""),
  afterGoalId: text(CODE).default(""),
  pausedMonths: z.array(z.number().int().min(1).max(12)).max(12).default([]),
});

const planSchema = z.object({
  id,
  kind: z.enum(PLAN_KINDS),
  name: text(NAME).min(1),
  category: text(NAME),
  subcategory: text(NAME),
  merchant: text(NAME),
  payment: text(NAME),
  price: money.gte(0),
  downPayment: money.gte(0),
  rate: z.number().finite().gte(0).lte(100),
  count: z.number().int().min(1).max(1200),
  amortization: z.enum(AMORTIZATIONS),
  firstDate: isoDate,
  extras: z.array(z.object({ from: isoMonth, amount: money.gte(0) })).max(120),
  prepayments: z.array(z.object({ month: isoMonth, amount: money.gte(0), mode: z.enum(PREPAY_MODES) })).max(240),
  rateChanges: z.array(z.object({ from: isoMonth, rate: z.number().finite().gte(0).lte(100), keep: z.enum(RATE_KEEPS) })).max(120).default([]),
  accountId: text(CODE),
  countAsDebt: z.boolean(),
  status: z.enum(PLAN_STATUSES),
  notes: text(WORDS),
  createdAt: text(CODE),
  endedOn: orNone(isoDate).default(""),
});

const moneyInSchema = z.object({
  id,
  date: day,
  amount: money.gt(0),
  kind: z.enum(MONEY_IN_KINDS),
  from: text(NAME),
  description: text(WORDS),
  notes: text(WORDS),
  createdAt: text(CODE),
  updatedAt: text(CODE),
  goes: z.array(z.object({ category: text(NAME), amount: money.gt(0) })).max(50).default([]),
  // and before one could be added up
  prices: z.array(money).max(500).default([]),
});

/** A full dataset (also the JSON backup format). */
export const datasetSchema = z
  .object({
    transactions: z.array(transactionSchema).max(50000),
    categories: z.array(categorySchema).max(500),
    budgets: z.array(budgetLine).max(5000),
    incomes: z.array(incomeLine).max(1000),
    subscriptions: z.array(storedSubscriptionSchema).max(500),
    // defaults: backups made before accounts, goals, payment plans or money in existed still restore
    accounts: z.array(accountSchema).max(200).default([]),
    balances: z.array(balanceSchema).max(20000).default([]),
    goals: z.array(goalSchema).max(200).default([]),
    plans: z.array(planSchema).max(500).default([]),
    moneyIn: z.array(moneyInSchema).max(20000).default([]),
    settings: settingsSchema,
  })
  // recurring payments without a priority get what their payments were logged as
  .transform((d) => ({ ...d, subscriptions: withPriorities(d.subscriptions, d.transactions) }));

// The schemas must match the app's types field for field: one a schema doesn't know is silently
// dropped from what gets saved, and one it requires breaks restoring older backups (give new fields a
// .default()). This stops compiling when the two drift apart.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
export type SchemasMatchTypes = Assert<Same<z.output<typeof datasetSchema>, Omit<Dataset, "meta">>>;

const mutationSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("addTransaction"), tx: transactionSchema }),
  z.object({ op: z.literal("updateTransaction"), tx: transactionSchema }),
  z.object({ op: z.literal("deleteTransaction"), id }),
  z.object({ op: z.literal("addTransactions"), txs: z.array(transactionSchema).min(1).max(1200) }),
  z.object({ op: z.literal("deleteTransactions"), ids: z.array(id).min(1).max(1200) }),
  z.object({ op: z.literal("saveTransactionGroup"), group: id, txs: z.array(transactionSchema).max(200) }),
  z.object({ op: z.literal("deleteTransactionGroup"), group: id }),
  z.object({
    op: z.literal("saveCategories"),
    categories: z.array(categorySchema).max(500),
    renames: z.array(z.object({ from: text(NAME), to: text(NAME) })).max(500),
    subRenames: z.array(z.object({ category: text(NAME), from: text(NAME), to: text(NAME) })).max(5000).optional(),
    known: z.array(z.object({ name: text(NAME), subcategories: z.array(text(NAME)).max(1000) })).max(500).optional(),
  }),
  z.object({ op: z.literal("saveBudget"), month: budgetMonth, lines: z.array(budgetLine).max(500), income: incomeLine.nullable(), clearIncome: z.boolean().optional() }),
  z.object({ op: z.literal("upsertSubscription"), sub: subscriptionSchema }),
  z.object({ op: z.literal("deleteSubscription"), id }),
  z.object({
    op: z.literal("saveSettings"),
    settings: settingsSchema,
    paymentRenames: z.array(z.object({ from: text(NAME).min(1), to: text(NAME).min(1) })).max(200).optional(),
  }),
  z.object({ op: z.literal("upsertAccount"), account: accountSchema }),
  z.object({ op: z.literal("deleteAccount"), id }),
  z.object({ op: z.literal("orderAccounts"), ids: z.array(id).min(1).max(200) }),
  z.object({ op: z.literal("saveBalances"), balances: z.array(balanceSchema).min(1).max(200) }),
  z.object({ op: z.literal("upsertGoal"), goal: goalSchema }),
  z.object({ op: z.literal("deleteGoal"), id }),
  z.object({ op: z.literal("upsertPlan"), plan: planSchema }),
  z.object({ op: z.literal("deletePlan"), id }),
  z.object({ op: z.literal("upsertMoneyIn"), entry: moneyInSchema }),
  z.object({ op: z.literal("deleteMoneyIn"), id }),
  z.object({ op: z.literal("replaceAll"), data: datasetSchema }),
]);

const severalSchema = z.object({ changes: z.array(z.unknown()).min(1).max(200) });

/**
 * The changes a request asks for: one, or several to make in order (`{ changes }`: what waited without a signal, see outbox.ts).
 * `invalid`: why the next one isn't a change at all. The ones before it can still be made.
 */
export function parseChanges(input: unknown): { ms: Mutation[]; invalid: z.ZodError | null } {
  const several = severalSchema.safeParse(input);
  const ms: Mutation[] = [];
  for (const one of several.success ? several.data.changes : [input]) {
    const parsed = mutationSchema.safeParse(one);
    if (!parsed.success) return { ms, invalid: parsed.error };
    ms.push(parsed.data as Mutation);
  }
  return { ms, invalid: null };
}
