/**
 * Importer for the original "Money Sheet" workbook (Portuguese layout:
 * Lançamentos / Config / Orçamento / Dashboard / Assinaturas). Columns are
 * located by header text, so re-ordered or extra columns are tolerated.
 * Pure: takes already-parsed sheet data so it runs in the browser and in tests.
 */
import { defaultSettings, guessKind, OTHER_COLOR, templateFor } from "./defaults";
import type { BudgetLine, Category, Cycle, Dataset, ExpenseType, IncomeLine, Locale, Priority, SubStatus, Subscription, Transaction } from "./types";
import { compare, dateFromText, normalize, pad, parseAmount, round2, serialToISO, uid } from "./utils";

export type SheetData = { sheet: string; data: unknown[][] };

export interface ImportResult {
  data: Omit<Dataset, "meta">;
  stats: { transactions: number; categories: number; subscriptions: number; skipped: number };
}

/** A date cell, or a date typed as text. null when it isn't one. */
function toISODate(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v === "number" && v > 20000 && v < 80000) return serialToISO(v);
  return (typeof v === "string" && dateFromText(v)) || null;
}

/** A cell as text; a lone dash is an empty one */
const text = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v).trim();
  return s === "-" || s === "—" ? "" : s;
};

/** One of our codes, from the word the workbook has for it */
function mapEnum<T extends string>(v: unknown, table: Record<string, T>, fallback: T): T {
  const k = normalize(text(v));
  return table[k] ?? fallback;
}

const TYPE: Record<string, ExpenseType> = { fixo: "fixed", fixed: "fixed", fixe: "fixed", variavel: "variable", variable: "variable" };
const PRIORITY: Record<string, Priority> = {
  essencial: "essential", essential: "essential", essentiel: "essential",
  importante: "important", important: "important",
  superfluo: "superfluous", superfluous: "superfluous", superflu: "superfluous",
};
const YES = new Set(["sim", "yes", "oui", "true", "x", "1"]);
const CYCLE: Record<string, Cycle> = {
  semanal: "weekly", weekly: "weekly", mensal: "monthly", monthly: "monthly", bimestral: "bimonthly",
  trimestral: "quarterly", quarterly: "quarterly", semestral: "semiannual", anual: "annual", annual: "annual", yearly: "annual",
};
const STATUS: Record<string, SubStatus> = {
  ativa: "active", ativo: "active", active: "active", "teste gratis": "trial", trial: "trial",
  pausada: "paused", paused: "paused", cancelada: "cancelled", cancelled: "cancelled", canceled: "cancelled",
};
/** What the old "worth it?" column has for one that isn't */
const WORTHLESS = new Set(["nao", "no"]);

/**
 * A sheet's rows under its headers, and where each column is: the first row with all of `needles` in it is
 * the header row. null when the workbook has no such sheet, or it isn't laid out like one.
 */
function table(rows: unknown[][] | null, ...needles: string[]) {
  for (const [i, row] of (rows ?? []).slice(0, 15).entries()) {
    const cells = row.map((c) => normalize(text(c)));
    if (!needles.every((n) => cells.some((c) => c.startsWith(n)))) continue;
    // Exact header match wins over prefix match ("Categoria" must not hit "Categorias").
    const col = (...names: string[]) => {
      const exact = cells.findIndex((c) => names.includes(c));
      return exact !== -1 ? exact : cells.findIndex((c) => names.some((n) => c.startsWith(n)));
    };
    return { rows: rows!.slice(i + 1), col };
  }
  return null;
}

function findSheet(sheets: SheetData[], ...names: string[]) {
  const wanted = names.map(normalize);
  return sheets.find((s) => wanted.includes(normalize(s.sheet)))?.data ?? null;
}

/** The categories and payment methods found so far: any sheet can name one that the others don't */
function catalog() {
  const categories: Category[] = [];
  const payments: string[] = [];
  const byName = new Map<string, Category>();
  return {
    categories,
    payments,
    /** The category with this name, added when it's new */
    category(name: string): Category {
      const key = normalize(name);
      const known = byName.get(key);
      if (known) return known;
      const look = templateFor(name);
      const added: Category = { name, color: look?.color ?? OTHER_COLOR, icon: look?.icon ?? "Package", order: categories.length, subcategories: [], archived: false, formerly: [], subsFormerly: {} };
      categories.push(added);
      byName.set(key, added);
      return added;
    },
    addSubcategory(cat: Category, name: string) {
      if (name && !cat.subcategories.some((s) => normalize(s) === normalize(name))) cat.subcategories.push(name);
    },
    addPayment(name: string) {
      if (name && !payments.includes(name)) payments.push(name);
    },
  };
}
type Catalog = ReturnType<typeof catalog>;

/** Config: categories, subcategories, payment methods */
function readConfig(sheets: SheetData[], found: Catalog) {
  const config = table(findSheet(sheets, "Config", "Configurações", "Settings"), "categoria", "subcategoria");
  if (!config) return;
  const list = config.col("categorias");
  const category = config.col("categoria");
  const subcategory = config.col("subcategoria");
  const payment = config.col("forma de pagamento", "pagamento");
  for (const row of config.rows) {
    if (list !== category && text(row[list])) found.category(text(row[list]));
    if (text(row[category])) found.addSubcategory(found.category(text(row[category])), text(row[subcategory]));
    found.addPayment(text(row[payment]));
  }
}

/** Lançamentos: the expenses. `skipped` counts the rows with something in them but no date or amount. */
function readTransactions(sheets: SheetData[], found: Catalog, stamp: string): { transactions: Transaction[]; skipped: number } {
  const sheet = findSheet(sheets, "Lançamentos", "Lancamentos", "Transactions", "Expenses");
  const list = table(sheet, "data", "valor") ?? table(sheet, "date", "amount");
  const transactions: Transaction[] = [];
  let skipped = 0;
  if (!list) return { transactions, skipped };
  const c = {
    date: list.col("data", "date"),
    category: list.col("categoria", "category"),
    sub: list.col("subcategoria", "subcategory"),
    desc: list.col("descricao", "description"),
    amount: list.col("valor", "amount"),
    payment: list.col("pagamento", "payment"),
    type: list.col("tipo", "type"),
    priority: list.col("prioridade", "priority"),
    merchant: list.col("local", "estabelecimento", "merchant"),
    recurring: list.col("recorrente", "recurring"),
    notes: list.col("observacoes", "notes"),
  };
  list.rows.forEach((row) => {
    const date = toISODate(row[c.date]);
    const amount = parseAmount(row[c.amount]);
    if (!date || !amount) {
      if (row.some((v) => text(v))) skipped++;
      return;
    }
    const category = found.category(text(row[c.category]) || "Outros");
    const subcategory = text(row[c.sub]);
    found.addSubcategory(category, subcategory);
    const payment = text(row[c.payment]);
    found.addPayment(payment);
    transactions.push({
      // not worked out from its row: another workbook would give the same id to something else
      id: uid("imp"),
      date,
      category: category.name,
      subcategory,
      description: text(row[c.desc]),
      amount: round2(amount),
      payment,
      type: mapEnum(row[c.type], TYPE, "variable"),
      priority: mapEnum(row[c.priority], PRIORITY, "important"),
      merchant: text(row[c.merchant]),
      recurring: YES.has(normalize(text(row[c.recurring]))),
      notes: text(row[c.notes]),
      receiptUrl: "",
      createdAt: stamp,
      updatedAt: stamp,
      group: "",
      prices: [],
      billId: "",
    });
  });
  return { transactions, skipped };
}

/** Orçamento: the limits for every month */
function readBudgets(sheets: SheetData[], found: Catalog): BudgetLine[] {
  const budget = table(findSheet(sheets, "Orçamento", "Orcamento", "Budget"), "categoria", "orcamento");
  if (!budget) return [];
  const category = budget.col("categoria");
  const limit = budget.col("orcamento");
  return budget.rows.flatMap((row): BudgetLine[] => {
    const name = text(row[category]);
    // Skip totals and free-text notes (no amount cell, or a sentence rather than a name)
    if (!name || normalize(name) === "total" || name.length > 60 || text(row[limit]) === "") return [];
    const cat = found.category(name); // a $0 budget row still declares the category
    const amount = parseAmount(row[limit]);
    return amount > 0 ? [{ month: "default", category: cat.name, amount: round2(amount) }] : [];
  });
}

/** Dashboard: the reserve and the income, each a number beside its label */
function readDashboard(sheets: SheetData[]): { reserve: number | null; income: number | null } {
  const rows = findSheet(sheets, "Dashboard", "Painel") ?? [];
  const valueAfter = (label: string) => {
    for (const row of rows) {
      const at = row.findIndex((v) => normalize(text(v)).startsWith(label));
      const value = at === -1 ? undefined : row.slice(at + 1).find((v) => typeof v === "number");
      if (typeof value === "number") return value;
    }
    return null;
  };
  return { reserve: valueAfter("reserva disponivel"), income: valueAfter("renda") };
}

/** Assinaturas: recurring payments */
function readSubscriptions(sheets: SheetData[], found: Catalog): Subscription[] {
  const sheet = findSheet(sheets, "Assinaturas", "Subscriptions");
  const list = table(sheet, "servico", "valor") ?? table(sheet, "service", "amount");
  if (!list) return [];
  const c = {
    name: list.col("servico", "service"),
    category: list.col("categoria", "category"),
    amount: list.col("valor", "amount"),
    cycle: list.col("ciclo", "cycle"),
    day: list.col("dia", "billing"),
    payment: list.col("forma de pagamento", "payment"),
    status: list.col("status"),
    trial: list.col("fim do teste", "trial"),
    worth: list.col("vale a pena", "worth"),
    priority: list.col("prioridade", "priority"),
    notes: list.col("observacoes", "notes"),
  };
  return list.rows.flatMap((row): Subscription[] => {
    const name = text(row[c.name]);
    const amount = parseAmount(row[c.amount]);
    if (!name || !amount) return [];
    const day = Number(row[c.day]);
    const category = text(row[c.category]);
    const kind = guessKind(category);
    // without its own priority: not worth it is superfluous, a bill essential, a subscription important
    const guessed = WORTHLESS.has(normalize(text(row[c.worth]))) ? "superfluous" : kind === "bill" ? "essential" : "important";
    return [
      {
        id: uid("imp_sub"),
        name,
        category: category ? found.category(category).name : "",
        amount: round2(amount),
        cycle: mapEnum(row[c.cycle], CYCLE, "monthly"),
        billingDay: day >= 1 && day <= 31 ? Math.round(day) : null,
        payment: text(row[c.payment]),
        status: mapEnum(row[c.status], STATUS, "active"),
        trialEnd: toISODate(row[c.trial]) ?? "",
        priority: mapEnum(row[c.priority], PRIORITY, guessed),
        notes: text(row[c.notes]),
        nextCharge: "",
        kind,
        subcategory: "",
        merchant: "",
        varies: false,
      },
    ];
  });
}

/** The whole workbook. The sheets are read in this order: a category keeps the place where it's first named. */
export function importMoneySheet(sheets: SheetData[], locale: Locale, now = new Date()): ImportResult {
  const settings = defaultSettings(locale);
  const found = catalog();
  readConfig(sheets, found);
  const { transactions, skipped } = readTransactions(sheets, found, now.toISOString());
  const budgets = readBudgets(sheets, found);
  const { reserve, income } = readDashboard(sheets);
  const subscriptions = readSubscriptions(sheets, found);

  const incomes: IncomeLine[] = income !== null && income > 0 ? [{ month: "default", gross: 0, net: round2(income), note: "" }] : [];
  if (reserve !== null) settings.reserve = round2(reserve);
  if (found.payments.length) settings.paymentMethods = found.payments;
  transactions.sort((a, b) => compare(b.date, a.date));

  const { categories } = found;
  return {
    // The workbook has no accounts, goals, plans or money in; callers keep the ones already in the app.
    data: { transactions, categories, budgets, incomes, subscriptions, accounts: [], balances: [], goals: [], plans: [], moneyIn: [], settings },
    stats: { transactions: transactions.length, categories: categories.length, subscriptions: subscriptions.length, skipped },
  };
}

/** Merge imported data into an existing dataset (dedupes transactions by date+amount+description). A category that's there already keeps its spelling, and what comes in takes it. */
export function mergeImport(existing: Omit<Dataset, "meta">, incoming: Omit<Dataset, "meta">): Omit<Dataset, "meta"> {
  const key = (t: Transaction) => `${t.date}|${t.amount.toFixed(2)}|${normalize(t.description)}|${normalize(t.merchant)}`;
  const seen = new Set(existing.transactions.map(key));
  // copies: `existing` is what the app shows, and stays as it is until this is saved
  const categories = existing.categories.map((c) => ({ ...c, subcategories: [...c.subcategories] }));
  for (const c of incoming.categories) {
    const found = categories.find((x) => normalize(x.name) === normalize(c.name));
    if (!found) categories.push({ ...c, order: categories.length });
    else for (const s of c.subcategories) if (!found.subcategories.some((x) => normalize(x) === normalize(s))) found.subcategories.push(s);
  }
  const listed = new Map(categories.map((c) => [normalize(c.name), c]));
  const filed = <T extends { category: string; subcategory: string }>(x: T): T => {
    const cat = listed.get(normalize(x.category));
    return cat ? { ...x, category: cat.name, subcategory: cat.subcategories.find((s) => normalize(s) === normalize(x.subcategory)) ?? x.subcategory } : x;
  };
  const subNames = new Set(existing.subscriptions.map((s) => normalize(s.name)));
  return {
    ...existing,
    categories,
    transactions: [...existing.transactions, ...incoming.transactions.filter((t) => !seen.has(key(t))).map(filed)],
    budgets: existing.budgets.length ? existing.budgets : incoming.budgets.map((b) => ({ ...b, category: listed.get(normalize(b.category))?.name ?? b.category })),
    incomes: existing.incomes.length ? existing.incomes : incoming.incomes,
    subscriptions: [...existing.subscriptions, ...incoming.subscriptions.filter((s) => !subNames.has(normalize(s.name))).map(filed)],
    settings: {
      ...existing.settings,
      paymentMethods: [...new Set([...existing.settings.paymentMethods, ...incoming.settings.paymentMethods])],
      reserve: existing.settings.reserve || incoming.settings.reserve,
    },
  };
}
