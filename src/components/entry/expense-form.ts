/** What the expense form holds, and the rules it goes by, apart from how it looks (expense-dialog.tsx). */
import { RECEIPT_FIELDS, type ReceiptField, type ReceiptResult } from "@/lib/ai/client";
import { looksLikeBill } from "@/lib/bill-match";
import { suggestFromHistory } from "@/lib/finance";
import { readLocal } from "@/lib/local";
import { keptPrices, partTotal, pricesOf, type SplitPart } from "@/lib/split";
import { PRIORITIES, type Dataset, type ExpenseType, type Mutation, type Priority, type Subscription, type Transaction } from "@/lib/types";
import { addTo, amountText, isValidISODate, normalize, parseAmount, round2, todayISO, uid } from "@/lib/utils";

export interface FormState {
  amount: string;
  /** what it was added up from, when it was ([] for one amount, and while it's split) */
  prices: number[];
  refund: boolean;
  date: string;
  category: string;
  subcategory: string;
  description: string;
  merchant: string;
  payment: string;
  priority: Priority;
  recurring: boolean;
  notes: string;
  receiptUrl: string;
}

/** The fields chosen by hand: nothing fills those in anymore */
export type Touched = ReadonlySet<keyof FormState>;

export const LAST_PAYMENT_KEY = "gelbien.lastPayment";

/** The form for an expense, or a blank one paid as the last one was */
export function initialForm(ds: Dataset, from: Transaction | null): FormState {
  if (from) {
    const { date, category, subcategory, description, merchant, payment, priority, recurring, notes, receiptUrl } = from;
    return { amount: amountText(Math.abs(from.amount)), prices: keptPrices(pricesOf(from)), refund: from.amount < 0, date, category, subcategory, description, merchant, payment, priority, recurring, notes, receiptUrl };
  }
  const methods = ds.settings.paymentMethods;
  return {
    amount: "",
    prices: [],
    refund: false,
    date: todayISO(),
    category: "",
    subcategory: "",
    description: "",
    merchant: "",
    payment: methods.find((m) => m === readLocal(LAST_PAYMENT_KEY)) ?? methods[0] ?? "",
    priority: "important",
    recurring: false,
    notes: "",
    receiptUrl: "",
  };
}

/**
 * What was entered the last time at a shop (in `category`, when one is given), as far as it can still be picked. A category
 * that was hidden since, or a subcategory or payment method that was deleted, was taken off the forms on purpose: a shop's
 * history mustn't bring it back, least of all where it can't be seen. The time before is used instead, if it was in another category.
 */
export function lastTimeAt(ds: Dataset, merchant: string, category?: string): ReturnType<typeof suggestFromHistory> {
  const offered = new Map(ds.categories.filter((c) => !c.archived || c.name === category).map((c) => [c.name, c.subcategories]));
  const last = suggestFromHistory(ds.transactions.filter((t) => offered.has(t.category)), merchant, category);
  if (!last) return null;
  return {
    ...last,
    subcategory: offered.get(last.category)!.includes(last.subcategory) ? last.subcategory : "",
    payment: ds.settings.paymentMethods.includes(last.payment) ? last.payment : "",
  };
}

/** The priority picked most often for a category before */
function habitFor(ds: Dataset, category: string): Priority | undefined {
  const priorities = new Map<Priority, number>();
  for (const t of ds.transactions) if (t.category === category) addTo(priorities, t.priority, 1);
  return [...priorities].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** How needed something in this category usually is: as it was the last time at this shop, else as the category mostly is */
export function usualPriority(ds: Dataset, merchant: string, category: string): Priority | undefined {
  if (!category) return undefined;
  return suggestFromHistory(ds.transactions, merchant, category)?.priority ?? habitFor(ds, category);
}

/**
 * What usually goes with a category just picked, except what's been chosen by hand: the last time at this
 * shop, if it was in this category, else what this category mostly is. `start` is for one without a history.
 */
export function usualFor(ds: Dataset, category: string, last: ReturnType<typeof lastTimeAt>, start: FormState, touched: Touched): Partial<FormState> {
  const usual: Partial<FormState> = { subcategory: last?.subcategory ?? "" };
  if (!touched.has("priority")) usual.priority = last?.priority ?? habitFor(ds, category) ?? start.priority;
  if (!touched.has("payment") && last?.payment) usual.payment = last.payment;
  return usual;
}

/**
 * A shop you've been to fills in what it was the last time, except what's been chosen by hand. The
 * categories come first in the form, so one is often picked already: then it's the last time there in that
 * category, or, when there wasn't one, only how it was paid. null when there's nothing to fill in.
 */
export function fromHistory(ds: Dataset, merchant: string, form: FormState, touched: Touched, isSplit: boolean): { patch: Partial<FormState>; merchant: string } | null {
  const any = suggestFromHistory(ds.transactions, merchant);
  if (!any) return null;
  const chosen = isSplit || touched.has("category") ? form.category : "";
  const last = isSplit ? null : lastTimeAt(ds, merchant, chosen || undefined);
  const patch: Partial<FormState> = {};
  if (last) {
    if (!chosen) patch.category = last.category;
    if (!chosen || !touched.has("subcategory")) patch.subcategory = last.subcategory;
    if (!touched.has("priority")) patch.priority = last.priority;
  }
  const payment = [last?.payment, any.payment].find((p) => p && ds.settings.paymentMethods.includes(p));
  if (!touched.has("payment") && payment) patch.payment = payment;
  return Object.keys(patch).length ? { patch, merchant: any.merchant } : null;
}

/** What a recurring expense picked from the list fills in: only what's still empty */
export function fromBill(ds: Dataset, sub: Subscription, form: FormState, touched: Touched): Partial<FormState> {
  const patch: Partial<FormState> = {};
  if (!parseAmount(form.amount)) patch.amount = amountText(sub.amount);
  if (!form.category && ds.categories.some((c) => c.name === sub.category)) Object.assign(patch, { category: sub.category, subcategory: sub.subcategory });
  if (!form.merchant.trim() && sub.merchant) patch.merchant = sub.merchant;
  if (!form.description.trim()) patch.description = sub.name;
  if (!touched.has("payment") && sub.payment) patch.payment = sub.payment;
  return patch;
}

/** What the AI read on a receipt, for the fields not typed already, and the ones it wasn't sure of */
export function fromReceipt(ds: Dataset, read: ReceiptResult, touched: Touched): { patch: Partial<FormState>; uncertain: ReceiptField[] } {
  const patch: Partial<FormState> = {};
  const put = <K extends keyof FormState>(field: K, value: FormState[K] | null | undefined) => {
    if (value && !touched.has(field)) patch[field] = value;
  };
  if (read.amount !== null) put("amount", amountText(Math.abs(read.amount)));
  if (read.date && isValidISODate(read.date) && read.date <= todayISO()) put("date", read.date);
  put("merchant", read.merchant);
  put("description", read.description);
  // The model's answers are matched to real names here (accent/case-insensitive) — never trusted verbatim.
  const named = (names: readonly string[], said: string | null) => names.find((n) => normalize(n) === normalize(said));
  const category = read.category ? ds.categories.find((c) => normalize(c.name) === normalize(read.category)) : undefined;
  if (category) {
    put("category", category.name);
    put("subcategory", named(category.subcategories, read.subcategory));
  }
  put("payment", named(ds.settings.paymentMethods, read.payment));
  put("priority", PRIORITIES.find((p) => p === normalize(read.priority)));
  return { patch, uncertain: RECEIPT_FIELDS.filter((f) => read.uncertain.includes(f)) };
}

/** One typed by hand for a recurring expense of the list: it looks like it, at about its price (a shop's other purchases aren't it) */
const paysListed = (tx: Transaction, bills: Subscription[]) => bills.some((s) => s.status !== "cancelled" && looksLikeBill(tx, s) && Math.abs(tx.amount - s.amount) <= s.amount / 4);

/**
 * Whether an expense is a fixed cost or day-to-day spending. Nobody is asked: what repeats is fixed (marked
 * Recurring, or paying something of the list). One that was there already (`was`) keeps what it was saved as,
 * unless that's what changed.
 */
export function typeOf(tx: Transaction, bills: Subscription[], was?: Transaction): ExpenseType {
  const repeats = (t: Transaction) => t.recurring || !!t.billId || paysListed(t, bills);
  if (was && repeats(was) === repeats(tx)) return was.type;
  return repeats(tx) ? "fixed" : "variable";
}

/**
 * The expenses a form is saved as: one, or — for a purchase split across categories — one per part, sharing
 * a group id, so budgets and charts need nothing special. `before` is what's being changed, if anything; a
 * refund of a purchase (`refundOf`) is of its type, so it comes off the same total.
 */
export function expensesOf(base: Transaction, parts: SplitPart[] | null, { before, bills, refundOf }: { before: Transaction[]; bills: Subscription[]; refundOf?: Transaction | null }): Transaction[] {
  const typed = (tx: Transaction): Transaction => ({ ...tx, type: refundOf?.type ?? typeOf(tx, bills, before.find((x) => x.id === tx.id)) });
  if (!parts) return [typed(base)];
  const group = parts.length > 1 ? before[0]?.group || uid("g") : "";
  const sign = base.amount < 0 ? -1 : 1;
  return parts.map((p) =>
    typed({
      ...base,
      priority: p.priority ?? base.priority,
      id: p.txId ?? uid("t"),
      category: p.category,
      subcategory: p.subcategory,
      description: p.what.trim() || base.merchant,
      amount: round2(sign * partTotal(p)),
      prices: keptPrices(p.prices),
      group,
    }),
  );
}

/** The change that saves `txs` over what was there before (`previous`: nothing, one expense, or a split's parts), and the one that undoes it */
export function saveChange(txs: Transaction[], previous: Transaction[] | null): { save: Mutation; undo: Mutation } {
  const wasSplit = !!previous && previous.length > 1;
  // Group writes also delete the parts that were removed (or all but one, when merged back)
  const group = txs[0].group || (wasSplit ? previous[0].group : "");
  if (group) return { save: { op: "saveTransactionGroup", group, txs }, undo: previous ? { op: "saveTransactionGroup", group, txs: previous } : { op: "deleteTransactionGroup", group } };
  const [tx] = txs;
  if (previous) return { save: { op: "updateTransaction", tx }, undo: { op: "updateTransaction", tx: previous[0] } };
  return { save: { op: "addTransaction", tx }, undo: { op: "deleteTransaction", id: tx.id } };
}
