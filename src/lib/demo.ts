/**
 * Synthetic demo data — plausible Calgary spending generated from a fixed seed: a year of expenses up to
 * today, a car loan and two purchases in installments, accounts with a monthly check-in, goals in each state.
 * Nothing here comes from a real person's records.
 */
import { defaultCategories, defaultSettings, IDX, type Tri } from "./defaults";
import { billTransaction } from "./bills";
import { estimatedValue } from "./goals";
import { balanceAt, installmentTransactions, planCharges } from "./plans";
import type { Account, BalanceSnapshot, BudgetLine, Dataset, ExpenseType, Goal, Locale, MoneyIn, Plan, Priority, Subscription, Transaction } from "./types";
import { addDays, addMonths, dayOf, daysInMonth, monthOf, pad, round2, sum, todayISO } from "./utils";

/**
 * Bump when the demo itself changes (new features to show): a copy kept in the browser from an older
 * version is then built again. See demoSource.
 */
export const DEMO_VERSION = 4;

/** Something that can be bought */
interface Tpl {
  c: number; // category index in defaultCategories()
  s: number; // subcategory index
  m: string; // merchant
  d: Tri; // description pt/en/fr
  min: number;
  max: number;
  pr: Priority;
  ty?: ExpenseType;
  pay?: number; // payment method index
  rec?: boolean;
}

/** What's paid every month, on its day */
interface Fixed extends Tpl {
  day: number;
  /** optional multiplier by month-of-year for seasonal bills (0 = Jan) */
  season?: number[];
}

const WINTER = [1.6, 1.5, 1.3, 1.05, 0.8, 0.7, 0.7, 0.7, 0.85, 1.1, 1.35, 1.6];

const FIXED: Fixed[] = [
  { day: 1, c: 0, s: 0, m: "Bow River Apartments", d: ["Aluguel", "Rent", "Loyer"], min: 1650, max: 1650, pr: "essential", ty: "fixed", pay: 3, rec: true },
  { day: 3, c: 0, s: 2, m: "Square One", d: ["Seguro do inquilino", "Tenant insurance", "Assurance locataire"], min: 24.5, max: 24.5, pr: "essential", ty: "fixed", pay: 0, rec: true },
  { day: 6, c: 4, s: 4, m: "Intact Insurance", d: ["Seguro do carro", "Car insurance", "Assurance auto"], min: 168, max: 168, pr: "essential", ty: "fixed", pay: 4, rec: true },
  { day: 9, c: 1, s: 0, m: "ENMAX", d: ["Conta de luz", "Electricity bill", "Facture d'électricité"], min: 62, max: 78, pr: "essential", ty: "fixed", pay: 4, rec: true, season: WINTER },
  { day: 12, c: 1, s: 1, m: "ATCO", d: ["Conta de gás", "Natural gas bill", "Facture de gaz"], min: 55, max: 70, pr: "essential", ty: "fixed", pay: 4, rec: true, season: WINTER },
  { day: 15, c: 1, s: 3, m: "TELUS", d: ["Internet de casa", "Home internet", "Internet résidentiel"], min: 75, max: 75, pr: "essential", ty: "fixed", pay: 0, rec: true },
  { day: 11, c: 1, s: 4, m: "Koodo", d: ["Plano de celular", "Phone plan", "Forfait cellulaire"], min: 45, max: 45, pr: "important", ty: "fixed", pay: 0, rec: true },
  { day: 5, c: 8, s: 1, m: "Spotify", d: ["Spotify Premium", "Spotify Premium", "Spotify Premium"], min: 11.99, max: 11.99, pr: "superfluous", ty: "fixed", pay: 0, rec: true },
  { day: 18, c: 8, s: 0, m: "Netflix", d: ["Netflix", "Netflix", "Netflix"], min: 18.99, max: 18.99, pr: "superfluous", ty: "fixed", pay: 0, rec: true },
  { day: 2, c: 8, s: 2, m: "Apple", d: ["iCloud+", "iCloud+", "iCloud+"], min: 3.99, max: 3.99, pr: "important", ty: "fixed", pay: 0, rec: true },
  { day: 20, c: 12, s: 2, m: "Wise", d: ["Envio para a família", "Money sent home", "Argent envoyé à la famille"], min: 200, max: 200, pr: "important", ty: "fixed", pay: 3, rec: true },
];

/** freq = expected occurrences per month */
const VARIABLE: (Tpl & { freq: number; weekend?: boolean })[] = [
  { freq: 5, c: 2, s: 0, m: "Real Canadian Superstore", d: ["Compras da semana", "Weekly groceries", "Épicerie de la semaine"], min: 45, max: 140, pr: "essential", pay: 1 },
  { freq: 3, c: 2, s: 0, m: "Calgary Co-op", d: ["Compra rápida", "Quick grocery run", "Petite épicerie"], min: 12, max: 48, pr: "essential", pay: 1 },
  { freq: 0.8, c: 2, s: 0, m: "Costco", d: ["Compra grande Costco", "Costco stock-up", "Grosse épicerie Costco"], min: 140, max: 260, pr: "essential", pay: 0 },
  { freq: 1.2, c: 2, s: 3, m: "Cobs Bread", d: ["Pão e doces", "Bread and pastries", "Pain et viennoiseries"], min: 7, max: 18, pr: "important", pay: 0 },
  { freq: 0.7, c: 2, s: 4, m: "Latin Market YYC", d: ["Produtos brasileiros", "Brazilian groceries", "Produits brésiliens"], min: 18, max: 55, pr: "important", pay: 0 },
  { freq: 1.5, c: 2, s: 7, m: "7-Eleven", d: ["Besteiras", "Snacks", "Grignotines"], min: 5, max: 16, pr: "superfluous", pay: 0 },
  { freq: 7, c: 3, s: 3, m: "Tim Hortons", d: ["Café e donut", "Coffee and a donut", "Café et beigne"], min: 3.2, max: 9.5, pr: "superfluous", pay: 0 },
  { freq: 3, c: 3, s: 6, m: "New York Fries", d: ["Almoço", "Lunch", "Repas du midi"], min: 13, max: 22, pr: "important", pay: 0 },
  { freq: 2, c: 3, s: 0, m: "Native Tongues", d: ["Jantar fora", "Dinner out", "Souper au restaurant"], min: 38, max: 92, pr: "superfluous", pay: 0, weekend: true },
  { freq: 1.6, c: 3, s: 2, m: "SkipTheDishes", d: ["Delivery", "Delivery", "Livraison"], min: 24, max: 48, pr: "superfluous", pay: 0 },
  { freq: 1, c: 3, s: 5, m: "Cold Garden", d: ["Happy hour", "Happy hour", "5 à 7"], min: 22, max: 55, pr: "superfluous", pay: 0, weekend: true },
  { freq: 2.2, c: 4, s: 3, m: "Costco Gas", d: ["Gasolina", "Fuel", "Essence"], min: 48, max: 78, pr: "essential", pay: 0 },
  { freq: 1.5, c: 4, s: 6, m: "Calgary Parking", d: ["Estacionamento", "Parking", "Stationnement"], min: 4, max: 16, pr: "important", pay: 0 },
  { freq: 0.8, c: 4, s: 2, m: "Uber", d: ["Corrida de Uber", "Uber ride", "Course Uber"], min: 11, max: 29, pr: "important", pay: 0 },
  { freq: 1.2, c: 4, s: 7, m: "Bird", d: ["Patinete", "Scooter ride", "Trottinette"], min: 3, max: 7, pr: "superfluous", pay: 0 },
  { freq: 0.9, c: 5, s: 2, m: "Shoppers Drug Mart", d: ["Farmácia", "Pharmacy", "Pharmacie"], min: 9, max: 42, pr: "essential", pay: 1 },
  { freq: 1, c: 6, s: 0, m: "Winners", d: ["Roupas", "Clothes", "Vêtements"], min: 28, max: 120, pr: "important", pay: 0 },
  { freq: 0.8, c: 6, s: 3, m: "Barber & Co", d: ["Corte de cabelo", "Haircut", "Coupe de cheveux"], min: 35, max: 45, pr: "important", pay: 0 },
  { freq: 0.8, c: 7, s: 2, m: "IKEA", d: ["Coisas para casa", "Home bits", "Articles pour la maison"], min: 25, max: 180, pr: "important", pay: 0 },
  { freq: 0.9, c: 9, s: 0, m: "Cineplex", d: ["Cinema", "Movie night", "Soirée cinéma"], min: 16, max: 34, pr: "superfluous", pay: 0, weekend: true },
  { freq: 0.5, c: 9, s: 4, m: "Banff Park", d: ["Passeio em Banff", "Day trip to Banff", "Excursion à Banff"], min: 45, max: 130, pr: "superfluous", pay: 0, weekend: true },
  { freq: 0.3, c: 9, s: 6, m: "Chinook Centre", d: ["Presente", "Gift", "Cadeau"], min: 30, max: 90, pr: "important", pay: 0 },
];

/** One-off purchases pinned to a month offset from today (0 = this month) */
const ONE_OFFS: (Tpl & { offset: number; day: number })[] = [
  { offset: -11, day: 20, c: 4, s: 5, m: "Kal Tire", d: ["Pneus de inverno", "Winter tires", "Pneus d'hiver"], min: 780, max: 780, pr: "essential", pay: 0 },
  { offset: -9, day: 6, c: 4, s: 5, m: "Midas", d: ["Troca de óleo", "Oil change", "Vidange"], min: 96.5, max: 96.5, pr: "essential", pay: 0 },
  { offset: -8, day: 19, c: 5, s: 4, m: "Specsavers", d: ["Óculos novos", "New glasses", "Nouvelles lunettes"], min: 265, max: 265, pr: "essential", pay: 0 },
  { offset: -6, day: 11, c: 9, s: 2, m: "Calgary Flames", d: ["Jogo de hóquei", "Hockey game", "Match de hockey"], min: 142, max: 142, pr: "superfluous", pay: 0 },
  { offset: -5, day: 2, c: 10, s: 0, m: "Bow Valley College", d: ["Curso de inglês", "English course", "Cours d'anglais"], min: 280, max: 280, pr: "important", pay: 0 },
  { offset: -4, day: 14, c: 5, s: 1, m: "Bridgeland Dental", d: ["Limpeza no dentista", "Dental cleaning", "Nettoyage dentaire"], min: 185, max: 185, pr: "essential", pay: 0 },
  { offset: -3, day: 8, c: 10, s: 1, m: "SAIT", d: ["Curso de certificação", "Certification course", "Cours de certification"], min: 320, max: 320, pr: "important", pay: 0 },
  { offset: -2, day: 22, c: 7, s: 4, m: "HomeSense", d: ["Decoração da sala", "Living room decor", "Déco du salon"], min: 129, max: 129, pr: "superfluous", pay: 0 },
  { offset: -1, day: 16, c: 9, s: 1, m: "Scotiabank Saddledome", d: ["Show", "Concert", "Concert"], min: 138, max: 138, pr: "superfluous", pay: 0 },
  { offset: 0, day: 4, c: 6, s: 1, m: "Mountain Warehouse", d: ["Casaco de inverno", "Winter coat", "Manteau d'hiver"], min: 229, max: 229, pr: "essential", pay: 0 },
];

/** Numbers that look random and are the same every time */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What every part of the demo is built from */
function setting(locale: Locale, today: string) {
  const nowMonth = monthOf(today);
  // a year of history: the 12-month charts, the year at a glance and net worth all have something to show
  const startMonth = addMonths(nowMonth, -11);
  const settings = { ...defaultSettings(locale), reserve: 18000 };
  let seq = 0;
  return {
    today,
    nowMonth,
    startMonth,
    settings,
    categories: defaultCategories(locale),
    pays: settings.paymentMethods,
    li: IDX[locale],
    /** something in the demo's language */
    tri: (x: Tri) => x[IDX[locale]],
    rand: mulberry32(20260925),
    nextId: () => `demo_${(seq++).toString(36).padStart(4, "0")}`,
    created: new Date(`${startMonth}-01T12:00:00`).toISOString(),
  };
}
type Setting = ReturnType<typeof setting>;

const newestDay = (a: Transaction, b: Transaction) => (a.date < b.date ? 1 : -1);

export function buildDemoDataset(locale: Locale, today = todayISO()): Dataset {
  const at = setting(locale, today);
  // in this order: they share the made-up numbers and the ids
  const transactions = demoExpenses(at).sort(newestDay);
  const { car, phone, sofa } = demoPlans(at);
  const { accounts, balances } = demoAccounts(at, car);
  transactions.push(...installmentsPaid(at, sofa), ...installmentsPaid(at, phone));
  // the loan payments since it was added, already marked paid
  for (const c of planCharges(car, `${at.startMonth}-01`, today, at.settings.currency)) {
    transactions.push({ ...billTransaction(c, { transactions, settings: at.settings }, `${c.date}T12:00:00.000Z`), id: at.nextId() });
  }
  return {
    transactions: transactions.sort(newestDay),
    categories: at.categories,
    budgets: demoBudgets(at),
    incomes: [{ month: "default", gross: 7600, net: 5750, note: "" }],
    subscriptions: demoSubscriptions(at),
    accounts,
    balances,
    goals: demoGoals(at),
    plans: [car, phone, sofa],
    moneyIn: demoMoneyIn(at),
    settings: at.settings,
    meta: { source: "demo", syncedAt: new Date().toISOString() },
  };
}

/** A year of spending: what's paid every month, what's bought by chance, a few big one-offs and a split purchase */
function demoExpenses({ today, nowMonth, startMonth, categories, pays, tri, rand, nextId }: Setting): Transaction[] {
  const txs: Transaction[] = [];
  const make = (tpl: Tpl, date: string, amount: number): Transaction => {
    const cat = categories[tpl.c];
    const stamp = `${date}T12:00:00.000Z`;
    return {
      id: nextId(),
      date,
      category: cat.name,
      subcategory: cat.subcategories[tpl.s] ?? "",
      description: tri(tpl.d),
      amount: round2(amount),
      payment: pays[tpl.pay ?? 0] ?? pays[0],
      type: tpl.ty ?? "variable",
      priority: tpl.pr,
      merchant: tpl.m,
      recurring: tpl.rec ?? false,
      notes: "",
      receiptUrl: "",
      createdAt: stamp,
      updatedAt: stamp,
      group: "",
      billId: "",
      prices: [],
    };
  };

  // Netflix went up with its latest charge, whatever today is
  const monthAgo = addDays(today, -31);
  for (let i = 0; i < 12; i++) {
    const month = addMonths(startMonth, i);
    const [y, m] = month.split("-").map(Number);
    const days = daysInMonth(month);
    for (const f of FIXED) {
      const date = `${month}-${pad(Math.min(f.day, days))}`;
      if (date > today) continue;
      const base = f.min + rand() * (f.max - f.min);
      // this month's electricity bill is still to be logged: it's one that changes, so its amount is asked for
      if (f.m === "ENMAX" && month === nowMonth) continue;
      const price = f.m === "Netflix" && date > monthAgo ? 20.99 : base;
      txs.push(make(f, date, price * (f.season?.[m - 1] ?? 1)));
    }
    for (let d = 1; d <= days; d++) {
      const date = `${month}-${pad(d)}`;
      if (date > today) break;
      const dow = new Date(y, m - 1, d).getDay();
      const weekend = dow === 0 || dow === 5 || dow === 6;
      for (const v of VARIABLE) {
        let chance = v.freq / 30;
        if (v.weekend) chance = weekend ? chance * 2.2 : chance * 0.3;
        if (rand() < chance) txs.push(make(v, date, v.min + rand() * (v.max - v.min)));
      }
    }
  }
  for (const o of ONE_OFFS) {
    const date = `${addMonths(nowMonth, o.offset)}-${pad(o.day)}`;
    if (date <= today) txs.push(make(o, date, o.min));
  }
  // One purchase split across two categories, each added up from the receipt
  const costco = (tpl: Omit<Tpl, "min" | "max">, prices: number[]): Transaction => {
    const amount = round2(sum(prices, (n) => n));
    return { ...make({ ...tpl, min: amount, max: amount }, addDays(today, -3), amount), group: "demo_split", prices };
  };
  txs.push(
    costco({ c: 2, s: 0, m: "Costco", d: ["Frutas, laticínios", "Produce, dairy", "Fruits, produits laitiers"], pr: "essential" }, [31.46, 22.99, 12.49, 9.49, 9.97]),
    costco({ c: 7, s: 0, m: "Costco", d: ["Papel toalha, detergente", "Paper towels, detergent", "Essuie-tout, détergent"], pr: "important" }, [22.99, 23.91, -4]),
  );
  return txs;
}

/** The categories' limits. They leave out the car loan and the installments: those are the budget's Commitments line. */
function demoBudgets({ categories }: Setting): BudgetLine[] {
  const amounts = [1700, 330, 640, 320, 360, 100, 160, 150, 40, 170, 50, 0, 220];
  return categories.map((c, i) => ({ month: "default", category: c.name, amount: amounts[i] ?? 0 })).filter((b) => b.amount > 0);
}

function demoSubscriptions({ today, categories, pays, li }: Setting): Subscription[] {
  // charged a few days ago with nothing logged, so the demo asks "were these paid?"
  const gymDay = Math.max(1, Math.min(28, dayOf(today) - 3));
  const subsCat = categories[8].name;
  return [
    { id: "sub_1", name: "Spotify", category: subsCat, amount: 11.99, cycle: "monthly", billingDay: 5, payment: pays[0], status: "active", trialEnd: "", priority: "superfluous", notes: "", nextCharge: "", kind: "subscription", subcategory: categories[8].subcategories[1], merchant: "Spotify", varies: false },
    { id: "sub_2", name: "Netflix", category: subsCat, amount: 18.99, cycle: "monthly", billingDay: 18, payment: pays[0], status: "active", trialEnd: "", priority: "superfluous", notes: "", nextCharge: "", kind: "subscription", subcategory: categories[8].subcategories[0], merchant: "Netflix", varies: false },
    { id: "sub_3", name: "iCloud+", category: subsCat, amount: 3.99, cycle: "monthly", billingDay: 2, payment: pays[0], status: "active", trialEnd: "", priority: "important", notes: "200 GB", nextCharge: "", kind: "subscription", subcategory: categories[8].subcategories[2], merchant: "Apple", varies: false },
    { id: "sub_4", name: "Koodo", category: categories[1].name, amount: 45, cycle: "monthly", billingDay: 11, payment: pays[0], status: "active", trialEnd: "", priority: "important", notes: "50 GB", nextCharge: "", kind: "bill", subcategory: categories[1].subcategories[4], merchant: "Koodo", varies: false },
    { id: "sub_5", name: "Disney+", category: subsCat, amount: 14.99, cycle: "monthly", billingDay: null, payment: pays[0], status: "trial", trialEnd: addDays(today, 9), priority: "superfluous", notes: "", nextCharge: "", kind: "subscription", subcategory: categories[8].subcategories[0], merchant: "Disney+", varies: false },
    { id: "sub_6", name: "Amazon Prime", category: subsCat, amount: 99, cycle: "annual", billingDay: 14, payment: pays[0], status: "paused", trialEnd: "", priority: "superfluous", notes: "", nextCharge: "", kind: "subscription", subcategory: categories[8].subcategories[0], merchant: "Amazon", varies: false },
    { id: "sub_7", name: "GoodLife Fitness", category: categories[5].name, amount: 54.99, cycle: "monthly", billingDay: gymDay, payment: pays[0], status: "active", trialEnd: "", priority: "important", notes: "", nextCharge: "", kind: "subscription", subcategory: categories[5].subcategories[8], merchant: "GoodLife Fitness", varies: false },
    { id: "sub_0", name: ["Aluguel", "Rent", "Loyer"][li], category: categories[0].name, amount: 1650, cycle: "monthly", billingDay: 1, payment: pays[3], status: "active", trialEnd: "", priority: "essential", notes: "", nextCharge: "", kind: "bill", subcategory: categories[0].subcategories[0], merchant: "Bow River Apartments", varies: false },
    { id: "sub_8", name: "CAA", category: categories[4].name, amount: 128, cycle: "annual", billingDay: null, payment: pays[0], status: "active", trialEnd: "", priority: "important", notes: "", nextCharge: addDays(today, 12), kind: "bill", subcategory: "", merchant: "CAA", varies: false },
    { id: "sub_9", name: "Intact Insurance", category: categories[4].name, amount: 168, cycle: "monthly", billingDay: 6, payment: pays[4] ?? pays[0], status: "active", trialEnd: "", priority: "essential", notes: "", nextCharge: "", kind: "bill", subcategory: categories[4].subcategories[4], merchant: "Intact Insurance", varies: false },
    { id: "sub_10", name: ["Conta de luz", "Electricity", "Électricité"][li], category: categories[1].name, amount: 80, cycle: "monthly", billingDay: 9, payment: pays[4] ?? pays[0], status: "active", trialEnd: "", priority: "essential", notes: "", nextCharge: "", kind: "bill", subcategory: categories[1].subcategories[0], merchant: "ENMAX", varies: true },
  ];
}

/** The car, bought fifteen months ago with a loan and an extra $1,500 paid off four months ago; a sofa in 10 interest-free installments two months ago; a phone in 12, five months ago */
function demoPlans({ nowMonth, categories, pays, tri, created }: Setting): { car: Plan; sofa: Plan; phone: Plan } {
  const car: Plan = {
    id: "plan_car", kind: "carLoan", name: tri(["Financiamento do carro", "Car loan", "Prêt auto"]), category: categories[4].name, subcategory: "",
    merchant: "Toyota Financial", payment: pays[4] ?? pays[0], price: 34000, downPayment: 6000, rate: 6.49, count: 60, amortization: "price",
    firstDate: `${addMonths(nowMonth, -14)}-15`, extras: [], prepayments: [{ month: addMonths(nowMonth, -4), amount: 1500, mode: "shorten" }], rateChanges: [],
    accountId: "acc_carloan", countAsDebt: true, status: "active", notes: "", createdAt: created, endedOn: "",
  };
  const sofaDate = `${addMonths(nowMonth, -2)}-08`;
  const sofa: Plan = {
    id: "plan_sofa", kind: "installments", name: tri(["Sofá", "Sofa", "Canapé"]), category: categories[7].name, subcategory: categories[7].subcategories[0], merchant: "Structube",
    payment: pays[0], price: 1499.9, downPayment: 0, rate: 0, count: 10, amortization: "price", firstDate: sofaDate, extras: [], prepayments: [], rateChanges: [],
    accountId: "", countAsDebt: true, status: "active", notes: "", createdAt: `${sofaDate}T12:00:00.000Z`, endedOn: "",
  };
  const phoneDate = `${addMonths(nowMonth, -5)}-12`;
  const phone: Plan = {
    id: "plan_phone", kind: "installments", name: "iPhone 16", category: categories[6].name, subcategory: categories[6].subcategories[6], merchant: "Apple",
    payment: pays[0], price: 1199, downPayment: 0, rate: 0, count: 12, amortization: "price", firstDate: phoneDate, extras: [], prepayments: [], rateChanges: [],
    accountId: "", countAsDebt: true, status: "active", notes: "", createdAt: `${phoneDate}T12:00:00.000Z`, endedOn: "",
  };
  return { car, sofa, phone };
}

/** The expenses of a purchase in installments, one a month */
function installmentsPaid({ nextId }: Setting, p: Plan): Transaction[] {
  const stamp = `${p.firstDate}T12:00:00.000Z`;
  return installmentTransactions(
    p,
    { category: p.category, subcategory: p.subcategory, payment: p.payment, type: "variable", priority: "important", merchant: p.merchant, recurring: false, notes: "", receiptUrl: "", createdAt: stamp, updatedAt: stamp },
    nextId,
  );
}

/**
 * Accounts with a check-in on the 1st of each previous month. This month's check-in is
 * deliberately missing so the demo shows the monthly reminder.
 */
function demoAccounts({ nowMonth, startMonth, settings, tri, rand }: Setting, car: Plan): { accounts: Account[]; balances: BalanceSnapshot[] } {
  const bought = `${addMonths(nowMonth, -15)}-20`;
  const accounts: Account[] = [
    { id: "acc_neo", name: tri(["Poupança (HISA)", "Savings (HISA)", "Épargne (CÉIE)"]), institution: "Neo Financial", type: "savings", color: "#199e70", archived: false, notes: "", depreciation: 0, hadBefore: false },
    { id: "acc_chq", name: tri(["Conta corrente", "Chequing", "Compte chèques"]), institution: "Scotiabank", type: "chequing", color: "#3987e5", archived: false, notes: "", depreciation: 0, hadBefore: false },
    { id: "acc_visa", name: "Visa", institution: "Scotiabank", type: "credit", color: "#e0707a", archived: false, notes: "", depreciation: 0, hadBefore: false },
    { id: "acc_tfsa", name: tri(["TFSA", "TFSA", "CELI"]), institution: "Wealthsimple", type: "investment", color: "#9085e9", archived: false, notes: "", depreciation: 0, hadBefore: false },
    { id: "acc_car", name: "Toyota Corolla", institution: "", type: "property", color: "#c98500", archived: false, notes: "", depreciation: 15, hadBefore: false },
    { id: "acc_carloan", name: tri(["Financiamento do carro — empréstimo", "Car loan — loan", "Prêt auto — prêt"]), institution: "Toyota Financial", type: "loan", color: "#d55181", archived: false, notes: "", depreciation: 0, hadBefore: false },
  ];
  const balances: BalanceSnapshot[] = [];
  for (let i = 0; i < 12; i++) {
    const date = `${addMonths(startMonth, i)}-01`;
    if (monthOf(date) >= nowMonth) break;
    balances.push(
      { accountId: "acc_neo", date, balance: round2(6900 + i * 470 + rand() * 90) },
      { accountId: "acc_chq", date, balance: round2(2800 + rand() * 1300) },
      { accountId: "acc_visa", date, balance: round2(550 + rand() * 700) },
      { accountId: "acc_tfsa", date, balance: round2(4000 * Math.pow(1.004, i) + i * 120 + rand() * 60) },
      // what the car would sell for (losing 15% a year) and what's still owed on it
      { accountId: "acc_car", date, balance: estimatedValue({ depreciation: 15 }, { date: bought, balance: 34000 }, date) },
      { accountId: "acc_carloan", date, balance: balanceAt(car, date, settings.currency) },
    );
  }
  return { accounts, balances };
}

function demoGoals({ nowMonth, tri, created }: Setting): Goal[] {
  return [
    {
      id: "goal_emergency", name: tri(["Reserva de emergência", "Emergency fund", "Fonds d'urgence"]), icon: "ShieldCheck", color: "#199e70", target: 15000,
      targetDate: `${addMonths(nowMonth, 18)}-01`, accountIds: ["acc_neo"], saved: 0, monthlyContribution: 450, annualReturn: 3,
      status: "active", order: 0, notes: "", createdAt: created, startMonth: "", afterGoalId: "", pausedMonths: [],
    },
    {
      id: "goal_trip", name: tri(["Viagem ao Brasil", "Trip to Brazil", "Voyage au Brésil"]), icon: "Plane", color: "#d55181", target: 3500,
      targetDate: `${addMonths(nowMonth, 9)}-01`, accountIds: [], saved: 1200, monthlyContribution: 250, annualReturn: 0,
      status: "active", order: 1, notes: "", createdAt: created, startMonth: "", afterGoalId: "", pausedMonths: [12],
    },
    {
      // saved for once the emergency fund is there: shows a goal waiting for another
      id: "goal_home", name: tri(["Entrada do apartamento", "Home down payment", "Mise de fonds"]), icon: "Home", color: "#d9b45f", target: 60000,
      targetDate: `${addMonths(nowMonth, 72)}-01`, accountIds: ["acc_tfsa"], saved: 0, monthlyContribution: 600, annualReturn: 5,
      status: "active", order: 2, notes: "", createdAt: created, startMonth: "", afterGoalId: "goal_emergency", pausedMonths: [],
    },
    {
      id: "goal_laptop", name: tri(["Notebook novo", "New laptop", "Nouvel ordinateur"]), icon: "Laptop", color: "#3987e5", target: 1800,
      targetDate: `${addMonths(nowMonth, -3)}-01`, accountIds: [], saved: 1800, monthlyContribution: 0, annualReturn: 0,
      status: "achieved", order: 3, notes: "", createdAt: created, startMonth: "", afterGoalId: "", pausedMonths: [],
    },
  ];
}

/** Money that came in outside the salary: a gift this month (it covers what went over), older ones before */
function demoMoneyIn({ today, nowMonth, li }: Setting): MoneyIn[] {
  const inStamp = (date: string) => `${date}T12:00:00.000Z`;
  return [
    { date: `${nowMonth}-${pad(Math.max(1, dayOf(today) - 2))}`, amount: 200, kind: "gift" as const, from: ["Vó", "Grandma", "Mamie"], d: ["Presente de Natal", "Christmas gift", "Cadeau de Noël"] },
    { date: `${addMonths(nowMonth, -2)}-18`, amount: 450, kind: "sideJob" as const, from: ["", "", ""], d: ["Logo para um amigo", "Logo for a friend", "Logo pour un ami"] },
    { date: `${addMonths(nowMonth, -5)}-09`, amount: 120, kind: "sold" as const, from: ["Marketplace", "Marketplace", "Marketplace"], d: ["Bicicleta velha", "Old bike", "Vieux vélo"] },
  ]
    .filter((m) => m.date <= today)
    .map((m, i) => ({ id: `demo_in_${i}`, date: m.date, amount: m.amount, kind: m.kind, from: m.from[li], description: m.d[li], notes: "", createdAt: inStamp(m.date), updatedAt: inStamp(m.date), goes: [], prices: [] }));
}
