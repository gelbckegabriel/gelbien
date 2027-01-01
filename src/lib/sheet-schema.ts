/**
 * Layout of the Google Sheet that acts as Gelbien's database, and the
 * row <-> object mapping. Pure (no network) so it is shared by the server
 * and unit tests.
 *
 * The sheet is meant to stay human-readable: category names (not ids) are
 * stored on transactions, dates are ISO text, enums are short English codes.
 *
 * TABS is the one place that says which column holds what: rows are read and
 * written by their headers' names. To add a field, add its header at the end
 * of its tab, then read it in rowTo… (…ToRow writes it by itself when the
 * header has the field's own name).
 */
import { defaultSettings, guessKind, withPriorities, type LegacySubscription } from "./defaults";
import {
  ACCOUNT_TYPES, AMORTIZATIONS, asLocale, CYCLES, EXPENSE_TYPES, GOAL_STATUSES, MONEY_IN_KINDS, PLAN_KINDS, PLAN_STATUSES, PREPAY_MODES, PRIORITIES, RATE_KEEPS, SUB_KINDS, SUB_STATUSES,
  type Account, type BalanceSnapshot, type BudgetLine, type Category, type Dataset, type Goal, type IncomeLine, type Locale, type MoneyIn, type Plan, type Settings, type Subscription, type Transaction,
} from "./types";
import { cellToGoes, goesToCell } from "./money-goes";
import { followRenames } from "./data/renames";
import { paydayCode } from "./payday";
import { EVERY_MONTH, ONWARDS } from "./plan-months";
import { LONGEST } from "./plans";
import { byDate, clamp, currencyCode, dateFromText, ISO_DATE, ISO_MONTH, newestFirst, parseAmount, parseRate, serialToISO } from "./utils";

export const TABS = {
  transactions: {
    title: "Transactions",
    // New columns only ever go at the end: ensureTabs adds their headers to older sheets.
    headers: ["id", "date", "category", "subcategory", "description", "amount", "payment", "type", "priority", "merchant", "recurring", "notes", "receipt", "createdAt", "updatedAt", "group", "bill", "prices"],
  },
  categories: { title: "Categories", headers: ["name", "color", "icon", "order", "archived", "formerly", "formerSubcategories"] },
  subcategories: { title: "Subcategories", headers: ["category", "name"] },
  budgets: { title: "Budgets", headers: ["month", "category", "amount"] },
  income: { title: "Income", headers: ["month", "gross", "net", "note"] },
  subscriptions: {
    title: "Subscriptions",
    // J held a "worth it?" rating, replaced by the priority (P); a sheet from before still has it, read once for the priority
    headers: ["id", "name", "category", "amount", "cycle", "billingDay", "payment", "status", "trialEnd", "(unused)", "notes", "nextCharge", "kind", "subcategory", "merchant", "priority", "varies"],
  },
  settings: { title: "Settings", headers: ["key", "value"] },
  accounts: { title: "Accounts", headers: ["id", "name", "institution", "type", "color", "archived", "notes", "depreciation", "hadBefore"] },
  balances: { title: "Balances", headers: ["accountId", "date", "balance"] },
  goals: {
    title: "Goals",
    headers: ["id", "name", "icon", "color", "target", "targetDate", "accountIds", "saved", "monthlyContribution", "annualReturn", "status", "order", "notes", "createdAt", "startMonth", "afterGoal", "pausedMonths"],
  },
  plans: {
    title: "Plans",
    // the unused column held "logs itself" (loans now always ask "were these paid?")
    headers: ["id", "kind", "name", "category", "subcategory", "merchant", "payment", "price", "downPayment", "rate", "payments", "amortization", "firstDate", "extras", "prepayments", "account", "(unused)", "countAsDebt", "status", "notes", "createdAt", "rateChanges", "endedOn"],
  },
  moneyIn: { title: "Money in", headers: ["id", "date", "amount", "kind", "from", "description", "notes", "createdAt", "updatedAt", "goes", "prices"] },
} as const;

export type TabKey = keyof typeof TABS;
export const TAB_KEYS = Object.keys(TABS) as TabKey[];

export type Cell = string | number | boolean | null | undefined;
export type Row = Cell[];
type Header<K extends TabKey> = (typeof TABS)[K]["headers"][number];

/** A1 column letter for a 1-based index (1 → A, 27 → AA). */
export function colLetter(n: number): string {
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Every header's place in its tab's rows, from 0: worked out once, since a sheet can have tens of thousands of cells to look up */
const COLUMNS = Object.fromEntries(TAB_KEYS.map((tab) => [tab, Object.fromEntries(TABS[tab].headers.map((header, i) => [header, i]))])) as { [K in TabKey]: Record<Header<K>, number> };

/** Where a tab keeps something: its place in a row, from 0 */
export const columnOf = <K extends TabKey>(tab: K, header: Header<K>): number => COLUMNS[tab][header];

/** Every row of a tab, its headers first: "Budgets!A1:C" */
export function wholeTab(tab: TabKey): string {
  const { title, headers } = TABS[tab];
  return `${title}!A1:${colLetter(headers.length)}`;
}

// ---------- cells: what the sheet has may have been typed by hand, so reading is forgiving ----------

const str = (v: Cell) => (v === null || v === undefined ? "" : String(v).trim());
const bool = (v: Cell) => v === true || /^(true|yes|sim|oui|1|x)$/i.test(str(v));
const num = (v: Cell) => parseAmount(v);
/** A percentage or a share: "4,125" isn't thousands */
const rate = (v: Cell) => parseRate(v);
const isBlank = (v: Cell) => v === "" || v === undefined || v === null;
/** Case doesn't matter (a sheet edited by hand), but what comes back is spelled as the app spells it: "lineOfCredit" */
function oneOf<T extends string>(v: Cell, allowed: readonly T[], fallback: T): T {
  const s = str(v).toLowerCase();
  return allowed.find((a) => a.toLowerCase() === s) ?? fallback;
}
/** A day, also one typed by hand as text ("31/12/2026"). "" when it can't be made out: a date nothing can read crashes the pages that show it. */
function date(v: Cell): string {
  const day = typeof v === "number" ? serialToISO(v) : dateFromText(str(v));
  return ISO_DATE.test(day) ? day : "";
}
/**
 * Which months a plan's row is for (plan-months.ts). A month typed by hand isn't text any more: Google Sheets makes a day of
 * "2026-12", its first one. "" when it can't be made out.
 */
export function planMonth(v: Cell): string {
  if (typeof v === "number") return v > 20_000 && v < 80_000 ? serialToISO(v).slice(0, 7) : "";
  const s = str(v).toLowerCase();
  return s === EVERY_MONTH || ONWARDS.test(s) || ISO_MONTH.test(s) ? s : dateFromText(s).slice(0, 7);
}
/** A list kept in one cell, so the sheet stays readable: "id1|id2" */
const list = (v: Cell) => str(v).split("|").map((x) => x.trim()).filter(Boolean);
/** A list of what changes in a month, its details after it: "2027-10:10000:shorten|2028-10:5000:lower" */
const byMonth = (v: Cell) =>
  list(v)
    .map((x) => x.split(":"))
    .filter(([month, detail]) => ISO_MONTH.test(month.trim()) && detail !== undefined)
    .map(([month, detail, option]) => ({ month: month.trim(), detail, option }));

/** Reads a row by its headers' names */
function cells<K extends TabKey>(tab: K, row: Row) {
  const columns = COLUMNS[tab];
  return (header: Header<K>): Cell => row[columns[header]];
}

/** Writes a row: every header of the tab gets its cell */
const toRow = <K extends TabKey>(tab: K, values: Record<Header<K>, Cell>): Row => (TABS[tab].headers as readonly Header<K>[]).map((header) => values[header]);

// ---------- rows ↔ objects (null: not a record, like an empty row) ----------

export function rowToTransaction(r: Row): Transaction | null {
  const cell = cells("transactions", r);
  const id = str(cell("id"));
  const day = date(cell("date"));
  if (!id || !day) return null;
  return {
    id,
    date: day,
    category: str(cell("category")),
    subcategory: str(cell("subcategory")),
    description: str(cell("description")),
    amount: num(cell("amount")),
    payment: str(cell("payment")),
    type: oneOf(cell("type"), EXPENSE_TYPES, "variable"),
    priority: oneOf(cell("priority"), PRIORITIES, "important"),
    merchant: str(cell("merchant")),
    recurring: bool(cell("recurring")),
    notes: str(cell("notes")),
    receiptUrl: str(cell("receipt")),
    createdAt: str(cell("createdAt")),
    updatedAt: str(cell("updatedAt")),
    group: str(cell("group")),
    billId: str(cell("bill")),
    prices: list(cell("prices")).map(num).filter((n) => n !== 0),
  };
}

export const transactionToRow = (t: Transaction): Row => toRow("transactions", { ...t, receipt: t.receiptUrl, bill: t.billId, prices: t.prices.join("|") });

/** What's in a cell the app wrote as JSON; undefined when it's empty, or was typed over */
function parsed(cell: Cell): unknown {
  try {
    return JSON.parse(str(cell));
  } catch {
    return undefined;
  }
}
const isText = (x: unknown): x is string => typeof x === "string" && x !== "";
/** ["Groceries"] */
const strings = (cell: Cell): string[] => {
  const x = parsed(cell);
  return Array.isArray(x) ? x.filter(isText) : [];
};
/** {"Supermarket":"Market"} */
const named = (cell: Cell): Record<string, string> => {
  const x = parsed(cell);
  return x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter((e): e is [string, string] => isText(e[1]))) : {};
};

export function rowsToCategories(catRows: Row[], subRows: Row[]): Category[] {
  const cats = catRows
    .map((r, i): Category => {
      const cell = cells("categories", r);
      return {
        name: str(cell("name")),
        color: str(cell("color")) || "#6b6a72",
        icon: str(cell("icon")) || "Package",
        order: isBlank(cell("order")) ? i : num(cell("order")),
        subcategories: [],
        archived: bool(cell("archived")),
        formerly: strings(cell("formerly")),
        subsFormerly: named(cell("formerSubcategories")),
      };
    })
    .filter((c) => c.name);
  const byName = new Map(cats.map((c) => [c.name, c]));
  for (const r of subRows) {
    const cell = cells("subcategories", r);
    const cat = byName.get(str(cell("category")));
    const name = str(cell("name"));
    if (cat && name && !cat.subcategories.includes(name)) cat.subcategories.push(name);
  }
  return cats.sort((a, b) => a.order - b.order);
}

export function categoriesToRows(categories: Category[]): { categories: Row[]; subcategories: Row[] } {
  const sorted = [...categories].sort((a, b) => a.order - b.order);
  return {
    categories: sorted.map((c, order) =>
      toRow("categories", {
        ...c,
        order,
        formerly: c.formerly.length ? JSON.stringify(c.formerly) : "",
        formerSubcategories: Object.keys(c.subsFormerly).length ? JSON.stringify(c.subsFormerly) : "",
      }),
    ),
    subcategories: sorted.flatMap((c) => c.subcategories.map((name) => toRow("subcategories", { category: c.name, name }))),
  };
}

export function rowToBudget(r: Row): BudgetLine | null {
  const cell = cells("budgets", r);
  const month = planMonth(cell("month"));
  const category = str(cell("category"));
  if (!month || !category) return null;
  return { month, category, amount: num(cell("amount")) };
}

export const budgetToRow = (b: BudgetLine): Row => toRow("budgets", { ...b });

export function rowToIncome(r: Row): IncomeLine | null {
  const cell = cells("income", r);
  const month = planMonth(cell("month"));
  if (!month) return null;
  return { month, gross: num(cell("gross")), net: num(cell("net")), note: str(cell("note")) };
}

export const incomeToRow = (i: IncomeLine): Row => toRow("income", { ...i });

/** A row of Subscriptions; one from before priorities has none yet (datasetFromRanges gives it one) */
export function rowToSubscription(r: Row): LegacySubscription | null {
  const cell = cells("subscriptions", r);
  const id = str(cell("id"));
  const name = str(cell("name"));
  if (!id || !name) return null;
  const day = num(cell("billingDay"));
  const category = str(cell("category"));
  const priority = PRIORITIES.find((p) => p === str(cell("priority")).toLowerCase());
  return {
    id,
    name,
    category,
    amount: num(cell("amount")),
    cycle: oneOf(cell("cycle"), CYCLES, "monthly"),
    billingDay: day >= 1 && day <= 31 ? Math.round(day) : null,
    payment: str(cell("payment")),
    status: oneOf(cell("status"), SUB_STATUSES, "active"),
    trialEnd: date(cell("trialEnd")),
    notes: str(cell("notes")),
    nextCharge: date(cell("nextCharge")),
    // rows from before bills and subscriptions were told apart
    kind: oneOf(cell("kind"), SUB_KINDS, guessKind(category)),
    subcategory: str(cell("subcategory")),
    merchant: str(cell("merchant")),
    varies: bool(cell("varies")),
    // the unused column: the "worth it?" rating (see TABS)
    ...(priority ? { priority } : { worthIt: str(cell("(unused)")).toLowerCase() }),
  };
}

export const subscriptionToRow = (s: Subscription): Row => toRow("subscriptions", { ...s, billingDay: s.billingDay ?? "", "(unused)": "" });

export function rowToAccount(r: Row): Account | null {
  const cell = cells("accounts", r);
  const id = str(cell("id"));
  const name = str(cell("name"));
  if (!id || !name) return null;
  return {
    id,
    name,
    institution: str(cell("institution")),
    type: oneOf(cell("type"), ACCOUNT_TYPES, "other"),
    color: str(cell("color")) || "#6b6a72",
    archived: bool(cell("archived")),
    notes: str(cell("notes")),
    depreciation: clamp(rate(cell("depreciation")), 0, 100),
    hadBefore: bool(cell("hadBefore")),
  };
}

export const accountToRow = (a: Account): Row => toRow("accounts", { ...a });

export function rowToBalance(r: Row): BalanceSnapshot | null {
  const cell = cells("balances", r);
  const accountId = str(cell("accountId"));
  const day = date(cell("date"));
  if (!accountId || !ISO_DATE.test(day)) return null;
  return { accountId, date: day, balance: num(cell("balance")) };
}

export const balanceToRow = (b: BalanceSnapshot): Row => toRow("balances", { ...b });

export function rowToGoal(r: Row, index: number): Goal | null {
  const cell = cells("goals", r);
  const id = str(cell("id"));
  const name = str(cell("name"));
  if (!id || !name) return null;
  const startMonth = planMonth(cell("startMonth"));
  const months = list(cell("pausedMonths")).map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12);
  return {
    id,
    name,
    icon: str(cell("icon")) || "PiggyBank",
    color: str(cell("color")) || "#d9b45f",
    target: num(cell("target")),
    targetDate: date(cell("targetDate")),
    accountIds: list(cell("accountIds")),
    saved: num(cell("saved")),
    monthlyContribution: num(cell("monthlyContribution")),
    annualReturn: clamp(rate(cell("annualReturn")), -50, 50),
    status: oneOf(cell("status"), GOAL_STATUSES, "active"),
    order: isBlank(cell("order")) ? index : num(cell("order")),
    notes: str(cell("notes")),
    createdAt: str(cell("createdAt")),
    startMonth: ISO_MONTH.test(startMonth) ? startMonth : "",
    afterGoalId: str(cell("afterGoal")),
    pausedMonths: [...new Set(months)].sort((a, b) => a - b),
  };
}

export const goalToRow = (g: Goal): Row => toRow("goals", { ...g, accountIds: g.accountIds.join("|"), afterGoal: g.afterGoalId, pausedMonths: g.pausedMonths.join("|") });

export function rowToPlan(r: Row): Plan | null {
  const cell = cells("plans", r);
  const id = str(cell("id"));
  const name = str(cell("name"));
  const firstDate = date(cell("firstDate"));
  if (!id || !name || !ISO_DATE.test(firstDate)) return null;
  const positive = (v: Cell) => Math.max(0, num(v));
  return {
    id,
    kind: oneOf(cell("kind"), PLAN_KINDS, "other"),
    name,
    category: str(cell("category")),
    subcategory: str(cell("subcategory")),
    merchant: str(cell("merchant")),
    payment: str(cell("payment")),
    price: positive(cell("price")),
    downPayment: positive(cell("downPayment")),
    rate: clamp(rate(cell("rate")), 0, 100),
    count: clamp(Math.round(num(cell("payments"))) || 1, 1, LONGEST),
    amortization: oneOf(cell("amortization"), AMORTIZATIONS, "price"),
    firstDate,
    extras: byMonth(cell("extras")).map(({ month, detail }) => ({ from: month, amount: positive(detail) })),
    prepayments: byMonth(cell("prepayments")).map(({ month, detail, option }) => ({ month, amount: positive(detail), mode: oneOf(option, PREPAY_MODES, "shorten") })),
    accountId: str(cell("account")),
    // on unless the sheet says otherwise
    countAsDebt: str(cell("countAsDebt")) === "" || bool(cell("countAsDebt")),
    status: oneOf(cell("status"), PLAN_STATUSES, "active"),
    notes: str(cell("notes")),
    createdAt: str(cell("createdAt")),
    rateChanges: byMonth(cell("rateChanges")).map(({ month, detail, option }) => ({ from: month, rate: clamp(rate(detail), 0, 100), keep: oneOf(option, RATE_KEEPS, "end") })),
    endedOn: ISO_DATE.test(date(cell("endedOn"))) ? date(cell("endedOn")) : "",
  };
}

export const planToRow = (p: Plan): Row =>
  toRow("plans", {
    ...p,
    payments: p.count,
    account: p.accountId,
    "(unused)": "",
    extras: p.extras.map((e) => `${e.from}:${e.amount}`).join("|"),
    prepayments: p.prepayments.map((x) => `${x.month}:${x.amount}:${x.mode}`).join("|"),
    rateChanges: p.rateChanges.map((x) => `${x.from}:${x.rate}:${x.keep}`).join("|"),
  });

export function rowToMoneyIn(r: Row): MoneyIn | null {
  const cell = cells("moneyIn", r);
  const id = str(cell("id"));
  const day = date(cell("date"));
  const amount = num(cell("amount"));
  if (!id || !day || !(amount > 0)) return null;
  return {
    id,
    date: day,
    amount,
    kind: oneOf(cell("kind"), MONEY_IN_KINDS, "other"),
    from: str(cell("from")),
    description: str(cell("description")),
    notes: str(cell("notes")),
    createdAt: str(cell("createdAt")),
    updatedAt: str(cell("updatedAt")),
    goes: cellToGoes(str(cell("goes"))),
    prices: list(cell("prices")).map(num).filter((n) => n !== 0),
  };
}

export const moneyInToRow = (m: MoneyIn): Row => toRow("moneyIn", { ...m, goes: goesToCell(m.goes), prices: m.prices.join("|") });

/** Settings are a list of keys and values. One that's missing, or that can't be right, stays as the app starts with. */
export function rowsToSettings(rows: Row[], fallbackLocale: Locale): Settings {
  const settings = defaultSettings(fallbackLocale);
  const saved = new Map(rows.map((r) => [str(r[0]), r[1]]));
  /** The value of `key` when it was saved, the way `read` makes it out (undefined: no good) */
  const take = <K extends keyof Settings>(key: K, read: (v: Cell) => Settings[K] | undefined) => {
    const value = saved.has(key) ? read(saved.get(key)) : undefined;
    if (value !== undefined) settings[key] = value;
  };
  take("currency", (v) => currencyCode(str(v)) || undefined);
  take("locale", (v) => asLocale(str(v)) ?? undefined);
  take("reserve", num);
  take("warnAt", (v) => (rate(v) > 0 && rate(v) <= 1 ? rate(v) : undefined));
  take("checkInDay", (v) => {
    const day = Math.round(num(v));
    return day >= 1 && day <= 28 ? day : undefined;
  });
  take("payday", (v) => paydayCode(str(v)));
  take("tourSeen", (v) => clamp(Math.round(num(v)), 0, 1000));
  take("paymentStyles", (v) => {
    try {
      const styles: unknown = JSON.parse(str(v));
      if (!styles || typeof styles !== "object" || Array.isArray(styles)) return undefined;
      return Object.fromEntries(Object.entries(styles).filter(([, look]) => isText(look?.icon) && isText(look?.color)).map(([name, { icon, color }]) => [name, { icon, color }]));
    } catch {
      // hand-edited into something unreadable: the built-in looks
      return undefined;
    }
  });
  take("formerPayments", named);
  take("paymentMethods", (v) => {
    try {
      const methods = JSON.parse(str(v));
      return Array.isArray(methods) ? methods.map(String).filter(Boolean) : undefined;
    } catch {
      // typed by hand: "Credit|Debit"
      return list(v);
    }
  });
  return settings;
}

export function settingsToRows(s: Settings): Row[] {
  return [
    ["currency", s.currency],
    ["locale", s.locale],
    ["reserve", s.reserve],
    ["warnAt", s.warnAt],
    ["checkInDay", s.checkInDay],
    ["payday", s.payday],
    ["tourSeen", s.tourSeen],
    ["paymentMethods", JSON.stringify(s.paymentMethods)],
    ["paymentStyles", JSON.stringify(s.paymentStyles)],
    ["formerPayments", JSON.stringify(s.formerPayments)],
  ];
}

// ---------- the whole sheet ----------

/** The rows that are records, as objects */
export const readRows = <T>(rows: Row[], read: (r: Row, index: number) => T | null): T[] => rows.map(read).filter((x) => x !== null);

interface Recorded {
  id: string;
  name?: string;
  createdAt?: string;
  updatedAt?: string;
}
/** What tells a record from another one with its id: when it was made, or its name for the ones that don't say */
export const markOf = (x: Recorded) => x.createdAt ?? x.name ?? "";

/** Each record once. A save sent again while the first try was still being written leaves it there twice: the one changed last counts. */
function once<T extends Recorded>(list: T[]): T[] {
  const out = new Map<string, T>();
  for (const x of list) {
    const key = JSON.stringify([x.id, markOf(x)]);
    const other = out.get(key);
    if (!other || (x.updatedAt ?? "") > (other.updatedAt ?? "")) out.set(key, x);
  }
  return [...out.values()];
}

/** The rows (by their number in the sheet, the headers being 1) of records whose date can't be made out: they aren't counted anywhere, so the user is told */
export function rowsWithoutDate(tab: "transactions" | "moneyIn", rows: Row[]): number[] {
  return rows.flatMap((r, i) => (str(r[columnOf(tab, "id")]) && !date(r[columnOf(tab, "date")]) ? [i + 2] : []));
}

/** Build a Dataset from the raw rows of every tab. */
export function datasetFromRanges(ranges: Record<TabKey, Row[]>, fallbackLocale: Locale): Omit<Dataset, "meta"> {
  const transactions = once(readRows(ranges.transactions, rowToTransaction)).sort(newestFirst);
  // under the names there are now, whatever they were written with
  return followRenames({
    transactions,
    categories: rowsToCategories(ranges.categories, ranges.subcategories),
    budgets: readRows(ranges.budgets, rowToBudget),
    incomes: readRows(ranges.income, rowToIncome),
    subscriptions: withPriorities(once(readRows(ranges.subscriptions, rowToSubscription)), transactions),
    accounts: once(readRows(ranges.accounts, rowToAccount)),
    balances: readRows(ranges.balances, rowToBalance).sort(byDate),
    goals: once(readRows(ranges.goals, rowToGoal)).sort((a, b) => a.order - b.order),
    plans: once(readRows(ranges.plans, rowToPlan)),
    moneyIn: once(readRows(ranges.moneyIn, rowToMoneyIn)).sort(newestFirst),
    settings: rowsToSettings(ranges.settings, fallbackLocale),
  });
}

/** Every tab's data rows (header excluded) for a full rewrite. */
export function datasetToRanges(data: Omit<Dataset, "meta">): Record<TabKey, Row[]> {
  return {
    transactions: data.transactions.map(transactionToRow),
    ...categoriesToRows(data.categories),
    budgets: data.budgets.map(budgetToRow),
    income: data.incomes.map(incomeToRow),
    subscriptions: data.subscriptions.map(subscriptionToRow),
    settings: settingsToRows(data.settings),
    accounts: data.accounts.map(accountToRow),
    balances: data.balances.map(balanceToRow),
    goals: data.goals.map(goalToRow),
    plans: data.plans.map(planToRow),
    moneyIn: data.moneyIn.map(moneyInToRow),
  };
}
