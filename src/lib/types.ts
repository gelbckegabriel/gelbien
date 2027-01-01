import type { LayoutProblem } from "./sheet-layout";

export type Locale = "pt" | "en" | "fr";
export const LOCALE_IDS: Locale[] = ["pt", "en", "fr"];
/** The language something asks for (a link, a cell in the sheet); null when it isn't one of ours */
export const asLocale = (value: string | null): Locale | null => LOCALE_IDS.find((l) => l === value) ?? null;

export type Priority = "essential" | "important" | "superfluous";
export type ExpenseType = "fixed" | "variable";
export type Cycle = "weekly" | "monthly" | "bimonthly" | "quarterly" | "semiannual" | "annual";
export type SubStatus = "active" | "trial" | "paused" | "cancelled";
/** A bill (rent, utilities, insurance) or a subscription (streaming, apps) — both repeat */
export type SubKind = "bill" | "subscription";

export const PRIORITIES: Priority[] = ["essential", "important", "superfluous"];
export const EXPENSE_TYPES: ExpenseType[] = ["fixed", "variable"];
export const CYCLES: Cycle[] = ["weekly", "monthly", "bimonthly", "quarterly", "semiannual", "annual"];
export const SUB_STATUSES: SubStatus[] = ["active", "trial", "paused", "cancelled"];
export const SUB_KINDS: SubKind[] = ["bill", "subscription"];

export type AccountType = "chequing" | "savings" | "investment" | "cash" | "property" | "other" | "credit" | "lineOfCredit" | "loan" | "mortgage";
export type GoalStatus = "active" | "paused" | "achieved";
export const ACCOUNT_TYPES: AccountType[] = ["chequing", "savings", "investment", "cash", "property", "other", "credit", "lineOfCredit", "loan", "mortgage"];
/** Accounts that hold what you owe: their balance is the amount owed, and it counts against net worth. */
export const DEBT_TYPES: readonly AccountType[] = ["credit", "lineOfCredit", "loan", "mortgage"];
export const isDebt = (type: AccountType) => DEBT_TYPES.includes(type);
/** A home or car, a loan, a mortgage: part of net worth, but not money to live on (see accountsReserve). */
export const isLongTerm = (type: AccountType) => type === "property" || type === "loan" || type === "mortgage";
export const GOAL_STATUSES: GoalStatus[] = ["active", "paused", "achieved"];

/** Something paid off in monthly payments: a purchase split into installments, or a loan */
export type PlanKind = "installments" | "mortgage" | "carLoan" | "personalLoan" | "studentLoan" | "lease" | "other";
export const PLAN_KINDS: PlanKind[] = ["installments", "mortgage", "carLoan", "personalLoan", "studentLoan", "lease", "other"];
/** Loans, as offered when adding one (installments come from an expense) */
export const LOAN_KINDS: PlanKind[] = ["mortgage", "carLoan", "personalLoan", "studentLoan", "lease", "other"];
/** "cancelled": installments refunded, or a plan stopped early. Paid off is worked out from the dates. */
export type PlanStatus = "active" | "cancelled";
export const PLAN_STATUSES: PlanStatus[] = ["active", "cancelled"];
/** Fixed payments (Price, the French table) or a fixed share of the debt each month, so decreasing payments (SAC) */
export type Amortization = "price" | "sac";
export const AMORTIZATIONS: Amortization[] = ["price", "sac"];
/** What a one-time extra payment does: finish sooner, or keep the end date and pay less each month */
export type PrepayMode = "shorten" | "lower";
export const PREPAY_MODES: PrepayMode[] = ["shorten", "lower"];

export interface Transaction {
  id: string;
  /** ISO date, YYYY-MM-DD */
  date: string;
  category: string;
  subcategory: string;
  description: string;
  /** Positive = expense; negative = refund / money back */
  amount: number;
  payment: string;
  type: ExpenseType;
  priority: Priority;
  merchant: string;
  recurring: boolean;
  notes: string;
  receiptUrl: string;
  createdAt: string;
  updatedAt: string;
  /** Shared by the parts of one purchase split across categories; "" for a normal expense */
  group: string;
  /** The subscription / recurring bill this expense pays; "" otherwise */
  billId: string;
  /** What the amount was added up from, when it was: each price as typed, a discount below zero */
  prices: number[];
}

/** What money that came in was: shown as its icon, and kept for the record */
export type MoneyInKind = "gift" | "bonus" | "taxRefund" | "sideJob" | "sold" | "cashback" | "interest" | "other";
export const MONEY_IN_KINDS: MoneyInKind[] = ["gift", "bonus", "taxRefund", "sideJob", "sold", "cashback", "interest", "other"];

/**
 * Money that came in outside the planned income: a gift, a side job, something sold. It's extra for the
 * month it's dated in: it covers that month's overspending first, and what's left is saved, unless it's said where it
 * goes. Never spending.
 */
export interface MoneyIn {
  id: string;
  /** ISO date, YYYY-MM-DD */
  date: string;
  /** always positive */
  amount: number;
  kind: MoneyInKind;
  /** who or where it came from ("" when not said) */
  from: string;
  description: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  /** where it goes, adding up to the amount; empty: by itself (see money-goes.ts) */
  goes: MoneyGoes[];
  /** What the amount was added up from, when it was, as in an expense ([] for a single amount) */
  prices: number[];
}

/** A part of some money in, and the category it's for ("": to be saved) */
export interface MoneyGoes {
  category: string;
  amount: number;
}

export interface Category {
  name: string;
  color: string;
  icon: string;
  order: number;
  subcategories: string[];
  archived: boolean;
  /** Names it had before: what still comes in with one of them (from a device that hadn't heard) is its (see renames.ts) */
  formerly: string[];
  /** The same for its subcategories: each old name, and the one it has now */
  subsFormerly: Record<string, string>;
}

/** month: a YYYY-MM of its own, every month from one on ("2026-12+"), or "default", every month (see plan-months.ts) */
export interface BudgetLine {
  month: string;
  category: string;
  amount: number;
}

export interface IncomeLine {
  month: string;
  gross: number;
  net: number;
  note: string;
}

export interface Subscription {
  id: string;
  name: string;
  category: string;
  amount: number;
  cycle: Cycle;
  billingDay: number | null;
  payment: string;
  status: SubStatus;
  trialEnd: string;
  /** What each payment is logged as (essential, important or superfluous) */
  priority: Priority;
  notes: string;
  /** A known upcoming charge date (YYYY-MM-DD) — anchors non-monthly cycles; "" when unknown */
  nextCharge: string;
  /** Free trials only apply to subscriptions */
  kind: SubKind;
  /** Logged with each charge marked paid; "" for none */
  subcategory: string;
  /** Who charges it (landlord, utility, app store) — logged with each charge marked paid; "" when not set */
  merchant: string;
  /** Another amount every time (electricity, water): asked for when a charge is logged; `amount` is what it usually is */
  varies: boolean;
}

export interface PaymentStyle {
  icon: string;
  color: string;
}

export interface Settings {
  currency: string;
  locale: Locale;
  /** Savings typed by hand. Legacy: the runway now uses the account balances (see accountsReserve). Kept so older sheets still load. */
  reserve: number;
  paymentMethods: string[];
  /** Icon + colour the user picked for a payment method, by name. Others use the built-in look (see paymentLook). */
  paymentStyles: Record<string, PaymentStyle>;
  /** Names payment methods had before, each with the one it has now (see renames.ts) */
  formerPayments: Record<string, string>;
  /** Fraction of a budget at which a category flips to "attention" */
  warnAt: number;
  /** Day of the month (1-28) when balances should be checked in */
  checkInDay: number;
  /** When the take-home pay comes in ("biweekly:2027-01-08", "monthly:15,31"), "" when it isn't said (see payday.ts) */
  payday: string;
  /** Version of the welcome tour this user last finished or skipped (see welcome-tour.tsx); 0 = never seen */
  tourSeen: number;
}

/** A bank account, card, investment or cash pot whose balance is checked in monthly. */
export interface Account {
  id: string;
  name: string;
  /** e.g. "Neo Financial", "Scotiabank" */
  institution: string;
  type: AccountType;
  color: string;
  archived: boolean;
  notes: string;
  /**
   * % of its value lost each year — a car's, say (0: it keeps its value). Check-ins start from that
   * estimate; net worth only ever counts the values recorded.
   */
  depreciation: number;
  /** It was there before it was added here: the balance it came with isn't growth (see worthChange) */
  hadBefore: boolean;
}

/** Balance of one account on one date. Credit accounts store what you owe as a positive number. */
export interface BalanceSnapshot {
  accountId: string;
  /** ISO date, YYYY-MM-DD */
  date: string;
  balance: number;
}

/** An extra amount added to every payment from `from` (YYYY-MM) on, until the next change */
export interface PlanExtra {
  from: string;
  amount: number;
}

/**
 * What a new rate changes: the payment, so the loan still ends when it would (a mortgage renewed, an
 * adjustable rate), or the end date, keeping the payment as it is (a variable rate with fixed payments).
 */
export type RateKeep = "end" | "payment";
export const RATE_KEEPS: RateKeep[] = ["end", "payment"];

/**
 * A new yearly rate from the payment in `from` (YYYY-MM) on. Payments before it stay exactly as they
 * were: the new rate works on what's still owed by then.
 */
export interface RateChange {
  from: string;
  rate: number;
  keep: RateKeep;
}

/** A one-time payment towards a loan, made in `month` (YYYY-MM) after that month's payment */
export interface Prepayment {
  month: string;
  amount: number;
  mode: PrepayMode;
}

/**
 * Something paid off in monthly payments. Installments are logged as one expense per month as soon as
 * they're bought (each linked by `billId`); a loan's payments show up like recurring bills, month by month.
 */
export interface Plan {
  id: string;
  kind: PlanKind;
  name: string;
  category: string;
  subcategory: string;
  merchant: string;
  /** payment method */
  payment: string;
  /** what was bought (installments: the total, interest included) */
  price: number;
  /** paid upfront, from savings: not part of any month's spending */
  downPayment: number;
  /** yearly interest rate, % (0 for interest-free installments) */
  rate: number;
  /** number of payments */
  count: number;
  amortization: Amortization;
  /** the first payment, YYYY-MM-DD; the others fall on the same day of the following months */
  firstDate: string;
  extras: PlanExtra[];
  prepayments: Prepayment[];
  /** the rate changing along the way (renewals, variable rates), oldest first or in any order */
  rateChanges: RateChange[];
  /** the debt account in Goals that holds what's still owed ("" for none) */
  accountId: string;
  /** installments: what's left counts as a debt in net worth (off when the card's own balance already includes it) */
  countAsDebt: boolean;
  status: PlanStatus;
  notes: string;
  createdAt: string;
  /** when it was stopped (YYYY-MM-DD, "" while it runs): the months before keep it in their plan and in net worth */
  endedOn: string;
}

export interface Goal {
  id: string;
  name: string;
  icon: string;
  color: string;
  target: number;
  /** YYYY-MM-DD or "" when there is no deadline */
  targetDate: string;
  /** Accounts that hold this goal's money; when empty, `saved` is tracked by hand */
  accountIds: string[];
  saved: number;
  monthlyContribution: number;
  /** Expected yearly return in %, e.g. 3 for a high-interest savings account */
  annualReturn: number;
  status: GoalStatus;
  order: number;
  notes: string;
  createdAt: string;
  /** First month with a contribution (YYYY-MM); "" = from now. Not used while `afterGoalId` is set. */
  startMonth: string;
  /** Contributions start the month after this other goal is reached; "" = they don't wait for one */
  afterGoalId: string;
  /** Months of the year (1–12) with no contribution, every year, e.g. [12] to skip December */
  pausedMonths: number[];
}

export interface DatasetMeta {
  source: "demo" | "google";
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  syncedAt: string;
  /** The sheet could be read but not written — why (an error code, e.g. "storage"); changes won't save */
  warning?: string;
  /** some rows of the sheet can't be read, and so aren't counted: what to put right in them */
  problem?: LayoutProblem;
}

export interface Dataset {
  transactions: Transaction[];
  categories: Category[];
  budgets: BudgetLine[];
  incomes: IncomeLine[];
  subscriptions: Subscription[];
  accounts: Account[];
  balances: BalanceSnapshot[];
  goals: Goal[];
  plans: Plan[];
  moneyIn: MoneyIn[];
  settings: Settings;
  meta: DatasetMeta;
}

/** Every write the app can make. Both data sources (demo + Google Sheets) implement these. */
export type Mutation =
  | { op: "addTransaction"; tx: Transaction }
  | { op: "updateTransaction"; tx: Transaction }
  | { op: "deleteTransaction"; id: string }
  /** Several new expenses in one write (e.g. marking bills paid) */
  | { op: "addTransactions"; txs: Transaction[] }
  | { op: "deleteTransactions"; ids: string[] }
  /** Replaces every part of split purchase `group` with `txs` (parts left out are deleted). */
  | { op: "saveTransactionGroup"; group: string; txs: Transaction[] }
  | { op: "deleteTransactionGroup"; group: string }
  | {
      op: "saveCategories";
      categories: Category[];
      renames: { from: string; to: string }[];
      /** Subcategory renames, keyed by the category's name before this save */
      subRenames?: { category: string; from: string; to: string }[];
      /** The names there were when it was made: what's changed since on another device is kept (see catchUp in renames.ts) */
      known?: { name: string; subcategories: string[] }[];
    }
  /** Replaces every budget line for `month`, and what was planned to start later when it's one that goes on; `income` the same; `clearIncome` drops that month's own income. */
  | { op: "saveBudget"; month: string; lines: BudgetLine[]; income: IncomeLine | null; clearIncome?: boolean }
  | { op: "upsertSubscription"; sub: Subscription }
  | { op: "deleteSubscription"; id: string }
  /** `paymentRenames` renames a payment method on past expenses and recurring payments too */
  | { op: "saveSettings"; settings: Settings; paymentRenames?: { from: string; to: string }[] }
  | { op: "upsertAccount"; account: Account }
  | { op: "deleteAccount"; id: string }
  /** The accounts' ids in the order to list them: every list of accounts follows it */
  | { op: "orderAccounts"; ids: string[] }
  /** Upserts snapshots by (accountId, date) */
  | { op: "saveBalances"; balances: BalanceSnapshot[] }
  | { op: "upsertGoal"; goal: Goal }
  | { op: "deleteGoal"; id: string }
  | { op: "upsertPlan"; plan: Plan }
  | { op: "deletePlan"; id: string }
  | { op: "upsertMoneyIn"; entry: MoneyIn }
  | { op: "deleteMoneyIn"; id: string }
  | { op: "replaceAll"; data: Omit<Dataset, "meta"> };

export interface SessionUser {
  sub: string;
  email: string;
  name: string;
  picture: string;
}

export interface SessionInfo {
  googleConfigured: boolean;
  user: SessionUser | null;
  spreadsheetId: string | null;
  spreadsheetUrl: string | null;
}
