"use client";

import { AlertTriangle, Ban, CalendarRange, Camera, Lock, Plus, Repeat, Split, StickyNote, Trash2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { friendlyAiError, parseReceipt, RECEIPT_FIELDS, type ReceiptField } from "@/lib/ai/client";
import { useActiveAi } from "@/lib/ai/config";
import { useDataset, useMode, useMutate } from "@/lib/data/hooks";
import { errorReason } from "@/lib/data/errors";
import { uploadReceiptFile } from "@/lib/data/sources";
import { billFromTransaction, looksLikeBill } from "@/lib/bills";
import { extraPaymentLink, installmentTransactions } from "@/lib/plans";
import { knownMerchants, suggestFromHistory } from "@/lib/finance";
import { prepareReceipt, receiptFromTransfer, type PreparedReceipt } from "@/lib/files";
import type { EntryPrefill } from "@/lib/entry-link";
import { useI18n } from "@/lib/i18n";
import { keptPrices, newPart, overTotal, partTotal, placePrice, pricesOf, sumOfParts, withoutPart, withPrices, withRest, type PriceAt, type SplitPart, type SplitTotal } from "@/lib/split";
import { CYCLES, PRIORITIES, type Cycle, type Dataset, type ExpenseType, type MoneyIn, type Mutation, type Priority, type Transaction } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { cn, isValidISODate, normalize, parseAmount, round2, todayISO, uid } from "@/lib/utils";
import { PRIORITY_COLORS } from "./charts/kit";
import { AmountField } from "./entry/amount";
import { DateField, SelectField, TextField } from "./entry/cells";
import { SubcategoryChips } from "./entry/chips";
import { Detail, Extras, type Extra } from "./entry/extras";
import { RefundOf } from "./entry/refund-of";
import { MoneyInTicket, moneyInDraft, type MoneyInDraft } from "./entry/money-in";
import { useEntryLayout } from "./entry/layout";
import { AllPicksButton, PickRow, PickStrip, useSettled, type PickItem, type StripHandle } from "./entry/picker";
import { AddReceipt, ReceiptCard, type ReceiptNote } from "./entry/receipt";
import { SplitParts } from "./entry/split-parts";
import type { PriceTo } from "./entry/till";
import { NO_TINT, SaveButton, Ticket } from "./entry/ticket";
import { EntrySwitch } from "./entry-switch";
import { CategoryIcon } from "./icons";
import { PaymentIcon } from "./pickers";
import { installmentPlan, InstallmentsFields, NO_INSTALLMENTS, type InstallmentsDraft } from "./plans/installments-fields";
import { Button } from "./ui/button";
import { Collapse } from "./ui/collapse";
import { Field, RichSelect, Select, Textarea } from "./ui/form";
import { ColorDot } from "./ui/misc";
import { Sheet } from "./ui/sheet";

interface FormState {
  amount: string;
  refund: boolean;
  date: string;
  category: string;
  subcategory: string;
  description: string;
  merchant: string;
  payment: string;
  type: ExpenseType;
  priority: Priority;
  recurring: boolean;
  notes: string;
  receiptUrl: string;
}

const LAST_PAYMENT_KEY = "gelbien.lastPayment";
// "Recurring": the recurring expense it pays is one of the list (its id), a new one, or none
const NEW_BILL = "+new";
const NO_BILL = "-";
/** Whether an attached receipt is also uploaded to Drive — remembered from the last expense. */
const KEEP_RECEIPT_KEY = "gelbien.keepReceipt";

function readKeepReceipt() {
  try {
    return localStorage.getItem(KEEP_RECEIPT_KEY) !== "0";
  } catch {
    return true;
  }
}

function initialForm(ds: Dataset, editing: Transaction | null): FormState {
  if (editing) {
    return {
      amount: String(Math.abs(editing.amount)),
      refund: editing.amount < 0,
      date: editing.date,
      category: editing.category,
      subcategory: editing.subcategory,
      description: editing.description,
      merchant: editing.merchant,
      payment: editing.payment,
      type: editing.type,
      priority: editing.priority,
      recurring: editing.recurring,
      notes: editing.notes,
      receiptUrl: editing.receiptUrl,
    };
  }
  let payment = ds.settings.paymentMethods[0] ?? "";
  try {
    const last = localStorage.getItem(LAST_PAYMENT_KEY);
    if (last && ds.settings.paymentMethods.includes(last)) payment = last;
  } catch {
    /* ignore */
  }
  return {
    amount: "",
    refund: false,
    date: todayISO(),
    category: "",
    subcategory: "",
    description: "",
    merchant: "",
    payment,
    type: "variable",
    priority: "important",
    recurring: false,
    notes: "",
    receiptUrl: "",
  };
}

/** What a part of a split purchase keeps from how it was saved: the form has one priority and type for all of them */
function keptPart(was: Transaction | undefined, touched: ReadonlySet<keyof FormState>): Partial<Pick<Transaction, "priority" | "type">> {
  if (!was) return {};
  return { ...(touched.has("priority") ? {} : { priority: was.priority }), ...(touched.has("type") ? {} : { type: was.type }) };
}

/** Most common priority/type the user picked for a category before. */
function habitsFor(ds: Dataset, category: string) {
  const pr = new Map<Priority, number>();
  const ty = new Map<ExpenseType, number>();
  for (const t of ds.transactions) {
    if (t.category !== category) continue;
    pr.set(t.priority, (pr.get(t.priority) ?? 0) + 1);
    ty.set(t.type, (ty.get(t.type) ?? 0) + 1);
  }
  const top = <K,>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return { priority: top(pr), type: top(ty) };
}

export function ExpenseDialog() {
  const state = useUi((s) => s.expense);
  const close = useUi((s) => s.closeExpense);
  const openExpense = useUi((s) => s.openExpense);
  const { data } = useDataset();
  if (!data) return null;
  return (
    <ExpenseForm
      key={state.nonce}
      ds={data}
      open={state.open}
      editing={state.editing}
      draft={state.draft}
      draftGroup={state.draftGroup}
      editingIn={state.editingIn}
      draftIn={state.draftIn}
      startIn={state.startIn}
      prefill={state.prefill}
      initialFile={state.file}
      onClose={close}
      onAnother={(startIn) => openExpense({ startIn })}
    />
  );
}

function ExpenseForm({
  ds,
  open,
  editing,
  draft,
  draftGroup,
  editingIn,
  draftIn,
  startIn,
  prefill,
  initialFile,
  onClose,
  onAnother,
}: {
  ds: Dataset;
  open: boolean;
  editing: Transaction | null;
  /** Prefill from a save that failed (same id, so retrying can't duplicate the row) */
  draft: Transaction | null;
  draftGroup: Transaction[] | null;
  /** money in being edited, or typed before a save that failed: the sheet opens on "Money in" */
  editingIn: MoneyIn | null;
  draftIn: MoneyIn | null;
  startIn: boolean;
  /** what a link knew (an automation on the phone, say): the shop's history fills in the rest */
  prefill: EntryPrefill | null;
  initialFile: File | null;
  onClose: () => void;
  /** a fresh sheet after "Save and add another" — on "Money in" if that's what was just saved */
  onAnother: (startIn: boolean) => void;
}) {
  const { t, f, locale } = useI18n();
  const ai = useActiveAi();
  const { mode } = useMode();
  const mutate = useMutate();
  // A split purchase opens with all of its parts (one per category)
  const [groupTxs] = useState(() => draftGroup ?? (editing?.group ? ds.transactions.filter((t) => t.group === editing.group) : null));
  const [form, setFormState] = useState<FormState>(() => {
    const f = initialForm(ds, groupTxs?.[0] ?? draft ?? editing);
    if (prefill && !editing) {
      const { amount, merchant, date } = prefill;
      const last = suggestFromHistory(ds.transactions, merchant);
      return { ...f, ...last, amount, merchant, date, payment: prefill.payment || last?.payment || f.payment };
    }
    // parts carry their own descriptions
    return groupTxs && groupTxs.length > 1 ? { ...f, description: "", amount: "" } : f;
  });
  const [split, setSplit] = useState<SplitPart[] | null>(() =>
    groupTxs && groupTxs.length > 1
      ? groupTxs.map((t) => newPart(t.category, t.subcategory, pricesOf(t), t.description, t.id))
      : null,
  );
  // the part the categories above belong to, and the purchase's total while it's known (one part takes the rest)
  const [activePart, setActivePart] = useState("");
  const [whole, setWhole] = useState<SplitTotal | null>(null);
  const [missingCategory, setMissingCategory] = useState<Set<string>>(new Set());
  const part = split ? (split.find((p) => p.key === activePart) ?? split[0]) : null;
  // what the strip, the chips and the ticket's colour are about
  const picked = part ?? form;
  const [errors, setErrors] = useState<{ amount?: string; category?: string }>({});
  const [receipt, setReceipt] = useState<PreparedReceipt | null>(null);
  const [keepReceipt, setKeepReceipt] = useState(readKeepReceipt);
  const [reading, setReading] = useState(false);
  const [aiFields, setAiFields] = useState<Set<string>>(new Set());
  const [uncertain, setUncertain] = useState<Set<string>>(new Set());
  const [aiNote, setAiNote] = useState<ReceiptNote | null>(null);
  const [suggestedFrom, setSuggestedFrom] = useState<string | null>(() => (prefill && form.category ? form.merchant : null));
  // the purchase a refund is for, when one was picked: it filled in the rest (only while the form is open)
  const [refundOf, setRefundOf] = useState<Transaction | null>(null);
  // what it replaced, put back when it's let go
  const beforeRefundOf = useRef<Pick<FormState, "amount" | "merchant" | "category" | "subcategory"> | null>(null);
  const [noting, setNoting] = useState(() => !!form.notes);
  // Money in: not an expense at all (see MoneyIn). Its own fields, chosen at the top of the sheet.
  const [inMode, setInMode] = useState(() => !!(editingIn ?? draftIn) || (startIn && !editing));
  const [inForm, setInForm] = useState<MoneyInDraft>(() => {
    const blank = moneyInDraft(draftIn ?? editingIn);
    return prefill?.moneyIn ? { ...blank, amount: prefill.amount, date: prefill.date, from: prefill.merchant } : blank;
  });
  const [inError, setInError] = useState<string | undefined>();
  const inAmountRef = useRef<HTMLInputElement>(null);
  // a new purchase can be split into installments: one expense per month (not a refund, not split by category)
  const [inst, setInst] = useState<InstallmentsDraft>(NO_INSTALLMENTS);
  const canInstall = !editing && !(groupTxs && groupTxs.length > 1) && !split && !form.refund;
  const [saving, setSaving] = useState(false);
  const linkedBill = (draft ?? editing)?.billId ?? "";
  // null: picked automatically (see `bill` below)
  const [billPick, setBillPick] = useState<string | null>(() => (ds.subscriptions.some((s) => s.id === linkedBill) ? linkedBill : null));
  const [billCycle, setBillCycle] = useState<Cycle>("monthly");
  // an expense that was already recurring (an imported one, say) isn't added to the list unless asked
  const [wasRecurring] = useState(form.recurring);
  // (the card that paid is known, whatever the shop's history says)
  const touched = useRef(new Set<keyof FormState>(prefill?.payment ? ["payment"] : []));
  const fileInput = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const strip = useRef<StripHandle>(null);
  const top = useRef<HTMLDivElement>(null);
  const { wide, swipe } = useEntryLayout();

  const categories = useMemo(() => ds.categories.filter((c) => !c.archived || c.name === picked.category), [ds.categories, picked.category]);
  const looks = useMemo(() => new Map(ds.categories.map((c) => [c.name, c])), [ds.categories]);
  const currentCat = looks.get(picked.category);
  const merchants = useMemo(() => knownMerchants(ds.transactions).slice(0, 200), [ds.transactions]);
  const bills = useMemo(
    () => ds.subscriptions.filter((s) => s.status !== "cancelled" || s.id === linkedBill).sort((a, b) => a.name.localeCompare(b.name)),
    [ds.subscriptions, linkedBill],
  );
  // the one this expense looks like it pays (same category, its name or merchant), else a new one
  const matchedBill = !split && form.category ? bills.find((s) => looksLikeBill(form, s)) : undefined;
  // an installment, a loan payment or an extra payment on a loan: its link to the plan is kept as it is
  // (it's what counts it towards the plan), whatever is edited
  const linkedPlan = linkedBill ? ds.plans.find((p) => linkedBill === p.id || linkedBill === extraPaymentLink(p.id)) : undefined;
  const bill = linkedPlan ? linkedBill : !form.recurring ? NO_BILL : (billPick ?? matchedBill?.id ?? (wasRecurring ? NO_BILL : NEW_BILL));
  // what a new one would look like — a split goes under its first part's category
  const lead = split?.[0] ?? form;
  const newBillFrom = (amount: number) =>
    billFromTransaction(
      { date: isValidISODate(form.date) ? form.date : todayISO(), description: form.description.trim(), merchant: form.merchant.trim(), category: lead.category, subcategory: lead.subcategory, amount, payment: form.payment, priority: form.priority },
      billCycle,
    );
  const billPreview = bill === NEW_BILL ? newBillFrom(0) : null;

  const set = useCallback((patch: Partial<FormState>, userEdit = true) => {
    setFormState((s) => ({ ...s, ...patch }));
    if (userEdit) {
      for (const k of Object.keys(patch) as (keyof FormState)[]) touched.current.add(k);
      setAiFields((prev) => {
        const next = new Set(prev);
        for (const k of Object.keys(patch)) next.delete(k);
        return next;
      });
      setUncertain((prev) => {
        const next = new Set(prev);
        for (const k of Object.keys(patch)) next.delete(k);
        return next;
      });
    }
  }, []);

  const pickCategory = (name: string) => {
    if (name === form.category) return;
    set({ category: name });
    touched.current.delete("subcategory");
    // What's usual for it comes along, until it's chosen by hand: the last time at this shop, if it was in this
    // category, else what this category mostly is. Not marked as the user's own, so the next category (passed on
    // the strip, say) brings its own again; a new one without a history goes back to the start.
    const last = editing || !name ? null : suggestFromHistory(ds.transactions, form.merchant, name);
    const habits = habitsFor(ds, name);
    const start = editing ? form : initialForm(ds, null);
    const usual: Partial<FormState> = { subcategory: last?.subcategory ?? "" };
    if (!touched.current.has("priority")) usual.priority = last?.priority ?? habits.priority ?? start.priority;
    if (!touched.current.has("type")) usual.type = last?.type ?? habits.type ?? start.type;
    if (!touched.current.has("payment") && last?.payment) usual.payment = last.payment;
    set(usual, false);
    setErrors((e) => ({ ...e, category: undefined }));
    setSuggestedFrom(last?.merchant ?? null);
  };

  // a refund of a purchase: everything comes from it but What (the refund's own) and the date; the amount
  // too, to change for part of it
  const pickRefundOf = (tx: Transaction) => {
    // the first pick remembers the form as it was; another pick replaces only the purchase
    if (!refundOf) beforeRefundOf.current = { amount: form.amount, merchant: form.merchant, category: form.category, subcategory: form.subcategory };
    setRefundOf(tx);
    set({
      category: tx.category,
      subcategory: tx.subcategory,
      merchant: tx.merchant,
      payment: tx.payment,
      priority: tx.priority,
      type: tx.type,
      amount: String(round2(Math.abs(tx.amount))),
    });
    setErrors({});
    setSuggestedFrom(null);
  };
  // let go (✕, or Refund switched off): the amount, shop and category go back to what they were before it
  const clearRefundOf = () => {
    const was = beforeRefundOf.current;
    beforeRefundOf.current = null;
    setRefundOf(null);
    if (!was) return;
    set(was, false);
    for (const k of Object.keys(was) as (keyof FormState)[]) touched.current.delete(k);
  };

  // picking one from the list fills in what's still empty from it
  const pickBill = (id: string) => {
    setBillPick(id);
    const sub = ds.subscriptions.find((s) => s.id === id);
    if (!sub || split) return;
    const patch: Partial<FormState> = {};
    if (!parseAmount(form.amount)) patch.amount = String(sub.amount);
    if (!form.category && ds.categories.some((c) => c.name === sub.category)) Object.assign(patch, { category: sub.category, subcategory: sub.subcategory });
    if (!form.merchant.trim() && sub.merchant) patch.merchant = sub.merchant;
    if (!form.description.trim()) patch.description = sub.name;
    if (!touched.current.has("payment") && sub.payment) patch.payment = sub.payment;
    set(patch, false);
    setErrors({});
  };

  /**
   * A shop you've been to fills in what it was the last time, except what's been chosen by hand. The
   * categories come first in the form, so one is often picked already: then it's the last time there in that
   * category, or, when there wasn't one, only how it was paid.
   */
  const applyHistory = (merchant = form.merchant) => {
    if (editing) return;
    const any = suggestFromHistory(ds.transactions, merchant);
    if (!any) return;
    const own = touched.current;
    const chosen = split || own.has("category") ? form.category : "";
    const last = split ? null : chosen ? suggestFromHistory(ds.transactions, merchant, chosen) : any;
    const patch: Partial<FormState> = {};
    if (last) {
      if (!chosen) patch.category = last.category;
      if (!chosen || !own.has("subcategory")) patch.subcategory = last.subcategory;
      if (!own.has("priority")) patch.priority = last.priority;
      if (!own.has("type")) patch.type = last.type;
    }
    const payment = last?.payment || any.payment;
    if (!own.has("payment") && payment) patch.payment = payment;
    if (!Object.keys(patch).length) return;
    set(patch, false);
    setSuggestedFrom(any.merchant);
  };

  // ---- receipts ----
  const handleFile = useCallback(
    async (file: File) => {
      let prepared: PreparedReceipt;
      try {
        prepared = await prepareReceipt(file);
      } catch (err) {
        const code = (err as Error).message;
        toast.error(code === "tooBig" ? t("form.receipt.tooBig") : t("form.receipt.badType"));
        return;
      }
      setReceipt((old) => {
        if (old?.previewUrl) URL.revokeObjectURL(old.previewUrl);
        return prepared;
      });
      // it shows at the top on phones, and fills the form in from there
      top.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      if (!ai) {
        setAiNote({ tone: "muted", text: t("form.receipt.noAi") });
        return;
      }
      setReading(true);
      setAiNote(null);
      try {
        const r = await parseReceipt(ai, prepared.ai, ds, locale);
        const patch: Partial<FormState> = {};
        const filled = new Set<string>();
        const put = <K extends keyof FormState>(k: K, v: FormState[K] | null | undefined) => {
          if (v === null || v === undefined || v === "" || touched.current.has(k)) return;
          (patch as Record<string, unknown>)[k] = v;
          filled.add(k);
        };
        if (r.amount !== null) put("amount", String(round2(Math.abs(r.amount))));
        if (r.date && isValidISODate(r.date) && r.date <= todayISO()) put("date", r.date);
        put("merchant", r.merchant);
        put("description", r.description);
        // The model's answers are matched to real names here (accent/case-insensitive) — never trusted verbatim.
        const cat = r.category ? ds.categories.find((c) => normalize(c.name) === normalize(r.category!)) : undefined;
        if (cat) {
          put("category", cat.name);
          put("subcategory", cat.subcategories.find((s) => normalize(s) === normalize(r.subcategory ?? "")) ?? null);
        }
        put("payment", ds.settings.paymentMethods.find((p) => normalize(p) === normalize(r.payment ?? "")) ?? null);
        const priority = PRIORITIES.find((p) => p === normalize(r.priority ?? ""));
        put("priority", priority ?? null);
        set(patch, false);
        setAiFields(filled);
        setUncertain(new Set(r.uncertain.filter((f): f is ReceiptField => (RECEIPT_FIELDS as readonly string[]).includes(f))));
        const foreign = r.currency && r.currency.toUpperCase() !== ds.settings.currency.toUpperCase() ? ` (${r.currency})` : "";
        setAiNote({ tone: "gold", text: t("form.receipt.filled", { count: filled.size }) + foreign });
      } catch (err) {
        setAiNote({ tone: "bad", text: t("form.receipt.failed", { error: friendlyAiError(err) }) });
      } finally {
        setReading(false);
      }
    },
    [ai, ds, locale, set, t],
  );

  // Receipt handed over from a global paste/drop
  const handedOver = useRef(false);
  useEffect(() => {
    if (initialFile && !handedOver.current) {
      handedOver.current = true;
      void handleFile(initialFile);
    }
  }, [initialFile, handleFile]);

  // Paste while the dialog is open
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      if (inMode) return;
      const file = receiptFromTransfer(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      void handleFile(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, handleFile, inMode]);

  // …and a file dropped anywhere on it
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (!open || inMode) return;
    let depth = 0;
    const files = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const over = (n: number) => {
      depth = Math.max(0, n);
      setDragging(depth > 0);
    };
    const onEnter = (e: DragEvent) => files(e) && over(depth + 1);
    const onLeave = (e: DragEvent) => files(e) && over(depth - 1);
    const onOver = (e: DragEvent) => files(e) && e.preventDefault();
    const onDrop = (e: DragEvent) => {
      over(0);
      const file = receiptFromTransfer(e.dataTransfer);
      if (!file) return;
      e.preventDefault();
      void handleFile(file);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
      setDragging(false);
    };
  }, [open, inMode, handleFile]);

  useEffect(() => () => {
    if (receipt?.previewUrl) URL.revokeObjectURL(receipt.previewUrl);
  }, [receipt]);

  // ---- split ----
  // what an expense that was once part of a split was added up from, while its amount is still what it was
  const loadedPrices = (amount: number) => {
    const before = draft ?? editing;
    return before && round2(Math.abs(before.amount)) === round2(amount) ? pricesOf(before) : amount ? [round2(amount)] : [];
  };
  const startSplit = () => {
    const amount = parseAmount(form.amount);
    const first = newPart(form.category, form.subcategory, loadedPrices(amount), form.description, editing?.id ?? draft?.id);
    const second = newPart();
    // the total stays what it was: the first part takes what the others leave of it
    setWhole(amount > 0 && first.prices.length < 2 ? { key: first.key, text: form.amount } : null);
    setSplit([first, second]);
    setActivePart(form.category ? second.key : first.key);
    setErrors({});
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const mergeSplit = (parts = split) => {
    if (!parts) return;
    const first = parts.find((p) => p.category) ?? parts[0];
    const total = sumOfParts(parts);
    set({ amount: whole ? whole.text : total ? String(total) : "", category: first.category, subcategory: first.subcategory, description: first.what || form.description });
    setSplit(null);
    setWhole(null);
    setMissingCategory(new Set());
    setErrors({});
  };
  const changePart = (key: string, patch: Partial<Omit<SplitPart, "prices">>) => {
    setSplit((parts) => parts && parts.map((p) => (p.key === key ? { ...p, ...patch } : p)));
    if (patch.category) {
      setMissingCategory((m) => new Set([...m].filter((k) => k !== key)));
      setErrors((e) => ({ ...e, category: undefined }));
    }
  };
  const applySplit = (next: { parts: SplitPart[]; total: SplitTotal | null }) => {
    setSplit(next.parts);
    setWhole(next.total);
    setErrors((e) => ({ ...e, amount: undefined }));
  };
  const changePrices = (key: string, prices: number[]) => split && applySplit(withPrices({ parts: split, total: whole }, key, prices));
  // from the till: into a part, or a category the split doesn't have yet
  const place = (to: PriceTo, n: number, changing: PriceAt | null) => {
    if (!split || !part) return;
    let parts = split;
    let key = "part" in to ? to.part : "";
    if ("category" in to) {
      const { category } = to;
      // a part still waiting for a category takes it, the one that's on first
      const there = split.find((p) => p.category === category) ?? (part.category ? split.find((p) => !p.category) : part);
      const target = there ?? newPart(category);
      key = target.key;
      parts = there ? split.map((p) => (p === there ? { ...p, category } : p)) : [...split, target];
      setMissingCategory((m) => new Set([...m].filter((k) => k !== key)));
      setErrors((e) => ({ ...e, category: undefined }));
    }
    applySplit(placePrice({ parts, total: whole }, key, n, changing));
    activate(key);
  };
  const totalTaker = whole?.key ?? split?.find((p) => p.prices.length < 2)?.key;
  const changeTotal = (text: string) => {
    if (!totalTaker) return;
    const total = { key: totalTaker, text };
    setWhole(total);
    setSplit((parts) => parts && withRest(parts, total));
  };
  const removePart = (key: string) => {
    if (!split) return;
    const next = withoutPart(split, whole, key);
    if (next.parts.length < 2) return mergeSplit(next.parts);
    setWhole(next.total);
    setSplit(next.parts);
    if (part?.key === key) setActivePart(next.parts[0].key);
  };
  const addPart = () => {
    const added = newPart();
    setSplit((parts) => parts && [...parts, added]);
    activate(added.key);
  };
  const activate = (key: string) => {
    if (key === part?.key) return;
    // what the strip is gliding to belongs to the part it was on
    strip.current?.settle();
    setActivePart(key);
  };

  // ---- money in ----
  const saveIn = (another: boolean) => {
    const value = parseAmount(inForm.amount);
    if (!value || value <= 0) {
      setInError(t("form.requiredAmount"));
      inAmountRef.current?.focus();
      return;
    }
    const now = new Date().toISOString();
    const previous = editingIn;
    const entry: MoneyIn = {
      id: previous?.id ?? draftIn?.id ?? uid("in"),
      date: isValidISODate(inForm.date) ? inForm.date : todayISO(),
      amount: round2(value),
      kind: inForm.kind,
      from: inForm.from.trim(),
      description: inForm.description.trim(),
      notes: inForm.notes.trim(),
      createdAt: previous?.createdAt || draftIn?.createdAt || now,
      updatedAt: now,
    };
    mutate.mutate(
      { op: "upsertMoneyIn", entry },
      {
        onFailure: () => {
          const ui = useUi.getState();
          const reopen = () => ui.openExpense({ editingIn: previous, draftIn: entry });
          if (!ui.expense.open) return reopen();
          return { label: t("err.review"), onClick: reopen };
        },
      },
    );
    toast.success(previous ? t("in.updated") : t("in.saved"), {
      description: `+${f.money(entry.amount)} · ${entry.description || entry.from || t(`in.kind.${entry.kind}`)}`,
      action: {
        label: t("common.undo"),
        onClick: () => mutate.mutate(previous ? { op: "upsertMoneyIn", entry: previous } : { op: "deleteMoneyIn", id: entry.id }),
      },
    });
    if (another) onAnother(true);
    else onClose();
  };

  const removeIn = () => {
    if (!editingIn || !window.confirm(t("in.deleteConfirm"))) return;
    const removed = editingIn;
    mutate.mutate({ op: "deleteMoneyIn", id: removed.id });
    toast(t("in.deleted"), {
      description: `+${f.money(removed.amount)} · ${removed.description || removed.from || t(`in.kind.${removed.kind}`)}`,
      action: { label: t("common.undo"), onClick: () => mutate.mutate({ op: "upsertMoneyIn", entry: removed }) },
    });
    onClose();
  };

  // ---- save ----
  const save = async (another: boolean) => {
    if (inMode) return saveIn(another);
    // parts without an amount are ignored; one part left is just an expense in that category
    const parts = split?.filter((p) => partTotal(p) > 0) ?? null;
    const value = parts ? round2(parts.reduce((a, p) => a + partTotal(p), 0)) : parseAmount(form.amount);
    const nextErrors: typeof errors = {};
    if (!value || value <= 0) nextErrors.amount = t("form.requiredAmount");
    if (!parts && !form.category) nextErrors.category = t("form.requiredCategory");
    const missing = new Set(parts?.filter((p) => !p.category).map((p) => p.key) ?? []);
    if (missing.size) nextErrors.category = t("split.needsCategory");
    setMissingCategory(missing);
    setErrors(nextErrors);
    const over = split ? overTotal(split, whole) : 0;
    if (over) {
      nextErrors.amount = t("split.over", { amount: f.money(over) });
      setErrors(nextErrors);
    }
    // more discounts than prices: left out like a part without an amount, the total saved wouldn't be the one shown
    const below = split?.find((p) => partTotal(p) < 0);
    if (below) {
      nextErrors.amount = t("split.below", { name: below.category || t("split.category", { n: split!.indexOf(below) + 1 }) });
      setErrors(nextErrors);
      setActivePart(below.key);
    }
    if (Object.keys(nextErrors).length || missing.size) {
      if (nextErrors.amount && !split) amountRef.current?.focus();
      if (missing.size) setActivePart([...missing][0]);
      return;
    }

    setSaving(true);
    let receiptUrl = form.receiptUrl;
    // Without "Save to Drive" the receipt only fills in the form (and goes to the AI provider, if any).
    if (receipt && mode === "google" && keepReceipt) {
      try {
        toast.loading(t("form.receipt.uploading"), { id: "receipt-upload" });
        receiptUrl = (await uploadReceiptFile(receipt.blob, `${form.date} ${form.merchant || form.description || "receipt"}`.trim())).url;
        toast.dismiss("receipt-upload");
      } catch (err) {
        toast.dismiss("receipt-upload");
        toast.error(t("err.receipt"), { description: errorReason(err, t) });
      }
    }

    const now = new Date().toISOString();
    const sign = form.refund ? -1 : 1;
    const loaded = groupTxs && groupTxs.length > 1 ? groupTxs : null;
    const base: Transaction = {
      id: editing?.id ?? draft?.id ?? uid("t"),
      date: isValidISODate(form.date) ? form.date : todayISO(),
      category: form.category,
      subcategory: form.subcategory,
      description: form.description.trim(),
      amount: round2(sign * value),
      payment: form.payment,
      type: form.type,
      priority: form.priority,
      merchant: form.merchant.trim(),
      recurring: form.recurring,
      notes: form.notes.trim(),
      receiptUrl,
      createdAt: loaded?.[0].createdAt || editing?.createdAt || draft?.createdAt || now,
      updatedAt: now,
      group: "",
      billId: "",
      prices: keptPrices(loadedPrices(value)),
    };
    if (canInstall && inst.on) {
      // the plan, and one expense per month ("Laptop · 3/12"), each in its own month's budget
      const plan = installmentPlan(
        inst,
        { amount: value, date: base.date, name: base.description || base.merchant || base.category, category: base.category, subcategory: base.subcategory, merchant: base.merchant, payment: base.payment },
        uid("plan"),
        now,
      );
      const parts = installmentTransactions(
        plan,
        { category: base.category, subcategory: base.subcategory, payment: base.payment, type: base.type, priority: base.priority, merchant: base.merchant, recurring: false, notes: base.notes, receiptUrl: "", createdAt: now, updatedAt: now },
        () => uid("t"),
      );
      parts[0].receiptUrl = receiptUrl;
      mutate.mutate({ op: "upsertPlan", plan });
      mutate.mutate({ op: "addTransactions", txs: parts });
      setSaving(false);
      toast.success(t("plans.inst.saved", { n: parts.length }), {
        description: `${f.money(parts[0].amount)} × ${parts.length} · ${base.category}`,
        action: {
          label: t("common.undo"),
          onClick: () => {
            mutate.mutate({ op: "deleteTransactions", ids: parts.map((x) => x.id) });
            mutate.mutate({ op: "deletePlan", id: plan.id });
          },
        },
      });
      if (another) onAnother(false);
      else onClose();
      return;
    }
    const newBill = bill === NEW_BILL ? newBillFrom(value) : null;
    base.billId = newBill?.id ?? (bill === NO_BILL ? "" : bill);
    // A split is one row per category sharing a group id, so budgets and charts need nothing special
    const groupId = loaded?.[0].group || uid("g");
    const txs: Transaction[] = parts
      ? parts.map((p) => ({
          ...base,
          // one that was already there keeps its own, unless it was changed here for all of them
          ...keptPart(loaded?.find((x) => x.id === p.txId), touched.current),
          id: p.txId ?? uid("t"),
          category: p.category,
          subcategory: p.subcategory,
          description: p.what.trim() || base.merchant,
          amount: round2(sign * partTotal(p)),
          prices: keptPrices(p.prices),
          group: parts.length > 1 ? groupId : "",
        }))
      : [base];
    const isGroup = txs.length > 1;
    const wasGroup = loaded?.[0].group ?? "";
    // Group writes also delete the parts that were removed (or all but one, when merged back)
    const byGroup = isGroup || !!wasGroup;
    const group = isGroup ? groupId : wasGroup;
    const previous = loaded ?? (editing ? [editing] : null);
    const mutation: Mutation = byGroup ? { op: "saveTransactionGroup", group, txs } : { op: editing ? "updateTransaction" : "addTransaction", tx: txs[0] };
    const undo: Mutation = previous
      ? byGroup
        ? { op: "saveTransactionGroup", group, txs: previous }
        : { op: "updateTransaction", tx: previous[0] }
      : isGroup
        ? { op: "deleteTransactionGroup", group }
        : { op: "deleteTransaction", id: txs[0].id };

    try {
      localStorage.setItem(LAST_PAYMENT_KEY, form.payment);
      if (receipt) localStorage.setItem(KEEP_RECEIPT_KEY, keepReceipt ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (newBill) mutate.mutate({ op: "upsertSubscription", sub: newBill });
    mutate.mutate(mutation, {
      // The dialog closed optimistically: bring it back with what was typed. If the user is
      // already entering the next expense, don't clobber it — offer "Review" instead.
      onFailure: () => {
        const ui = useUi.getState();
        const reopen = () => (isGroup ? ui.openExpense({ editing, draftGroup: txs }) : ui.openExpense({ editing: previous?.[0] ?? null, draft: txs[0] }));
        if (!ui.expense.open) return reopen();
        return { label: t("err.review"), onClick: reopen };
      },
    });
    setSaving(false);
    toast.success(previous ? t("exp.updated") : t("exp.saved"), {
      description: [
        isGroup ? `${f.money(base.amount)} · ${t("split.nParts", { n: txs.length })}` : `${f.money(txs[0].amount)} · ${txs[0].category}`,
        newBill && t("form.bill.added"),
      ]
        .filter(Boolean)
        .join(" · "),
      action: {
        label: t("common.undo"),
        onClick: () => {
          mutate.mutate(undo);
          if (newBill) mutate.mutate({ op: "deleteSubscription", id: newBill.id });
        },
      },
    });
    if (another) onAnother(false);
    else onClose();
  };

  const onSave = useSettled(strip, save);

  const remove = () => {
    if (inMode) return removeIn();
    if (!editing || !window.confirm(t("form.deleteConfirm"))) return;
    if (groupTxs && groupTxs.length > 1) {
      const removed = groupTxs;
      const group = removed[0].group;
      mutate.mutate({ op: "deleteTransactionGroup", group });
      toast(t("exp.deleted"), {
        description: `${f.money(round2(removed.reduce((a, x) => a + x.amount, 0)))} · ${t("split.nParts", { n: removed.length })}`,
        action: { label: t("common.undo"), onClick: () => mutate.mutate({ op: "saveTransactionGroup", group, txs: removed }) },
      });
    } else {
      const removed = editing;
      mutate.mutate({ op: "deleteTransaction", id: removed.id });
      toast(t("exp.deleted"), {
        description: `${f.money(removed.amount)} · ${removed.description || removed.category}`,
        action: { label: t("common.undo"), onClick: () => mutate.mutate({ op: "addTransaction", tx: removed }) },
      });
    }
    onClose();
  };

  // what's being entered, picked at the top: only for something new (an expense and money in are two lists)
  const canPickKind = !editing && !editingIn;
  const title = editingIn ? t("in.editTitle") : inMode ? t("in.newTitle") : editing ? t("form.editTitle") : form.refund ? t("form.refundTitle") : t("form.newTitle");
  const isEdit = !!(inMode ? editingIn : editing);
  const busy = saving || reading;

  const flag = (k: string) => (uncertain.has(k) ? <AlertTriangle className="h-3 w-3 text-warn" /> : aiFields.has(k) ? <span className="rounded bg-gold-soft px-1.5 text-[10px] font-semibold leading-4 text-gold-bright">{t("form.receipt.aiTag")}</span> : null);

  // a new one starts on a blank place, so nothing is saved under a category nobody picked
  const [blank] = useState(() => !form.category);
  const items: PickItem[] = [
    ...(swipe && (blank || split) ? [{ value: "", name: t("form.requiredCategory"), icon: "", color: NO_TINT }] : []),
    ...categories.map((c) => ({ value: c.name, name: c.name, icon: c.icon, color: c.color })),
  ];
  const picker = {
    items,
    value: picked.category,
    onPick: part ? (category: string) => category !== part.category && changePart(part.key, { category, subcategory: "" }) : pickCategory,
    label: t("form.category"),
    invalid: !!errors.category || (!!part && missingCategory.has(part.key)),
  };

  const extras: Extra[] = [
    // the stub has its own place for it
    ...(wide ? [] : [{ key: "receipt", label: t("form.x.receipt"), icon: <Camera strokeWidth={1.8} />, on: !!receipt || !!form.receiptUrl, onToggle: () => fileInput.current?.click() }]),
    { key: "note", label: t("form.x.note"), icon: <StickyNote strokeWidth={1.8} />, on: noting || !!form.notes.trim(), onToggle: () => setNoting((n) => !n) },
    // a plan's payment stays one expense: split, it would count twice towards the plan
    ...(linkedPlan ? [] : [{ key: "split", label: t("split.start"), icon: <Split strokeWidth={1.8} />, on: !!split, onToggle: split ? () => mergeSplit() : startSplit }]),
    ...(editing || (groupTxs && groupTxs.length > 1)
      ? []
      : [
          {
            key: "installments",
            label: t("form.x.installments"),
            icon: <CalendarRange strokeWidth={1.8} />,
            on: canInstall && inst.on,
            disabled: !canInstall,
            onToggle: () => {
              setInst((i) => ({ ...i, on: !i.on }));
              // installments aren't a recurring bill
              if (!inst.on && form.recurring) set({ recurring: false });
            },
          },
        ]),
    {
      key: "recurring",
      label: t("form.x.recurring"),
      icon: <Repeat strokeWidth={1.8} />,
      on: form.recurring || !!linkedPlan,
      onToggle: () => {
        if (linkedPlan) return;
        if (!form.recurring) setInst((i) => ({ ...i, on: false }));
        set({ recurring: !form.recurring });
      },
    },
    // nothing opens for it: it also comes on by itself, with a category that usually is (rent)
    { key: "fixed", label: t("form.x.fixed"), hint: t("form.fixedDesc"), icon: <Lock strokeWidth={1.8} />, on: form.type === "fixed", onToggle: () => set({ type: form.type === "fixed" ? "variable" : "fixed" }) },
    {
      key: "refund",
      label: t("exp.refund"),
      icon: <Undo2 strokeWidth={1.8} />,
      on: form.refund,
      onToggle: () => {
        if (form.refund) clearRefundOf();
        set({ refund: !form.refund });
      },
    },
  ];

  // first of the things typed: a shop you know fills in the category
  const where = (
    <TextField
      wide={wide}
      title={t("form.where")}
      hint={flag("merchant")}
      list="gelbien-merchants"
      value={form.merchant}
      placeholder={t("form.merchantPh")}
      onChange={(e) => {
        set({ merchant: e.target.value });
        // picked from the suggestions, not typed: no need to wait until the field is left
        const how = (e.nativeEvent as InputEvent).inputType;
        if (!how || how === "insertReplacementText") applyHistory(e.target.value);
      }}
      onBlur={() => applyHistory()}
      maxLength={120}
    />
  );

  const receiptCard = (receipt || form.receiptUrl) && (
    <ReceiptCard
      receipt={receipt}
      reading={reading}
      note={aiNote}
      existingUrl={form.receiptUrl}
      // Receipts only go to Drive when signed in with Google
      keep={mode === "google" ? { checked: keepReceipt, onChange: setKeepReceipt } : undefined}
      onRemove={() => {
        setReceipt(null);
        setAiNote(null);
      }}
      onLeave={onClose}
    />
  );

  // on the stub (phones: the bottom of the screen)
  const stubActions = wide && (
    <div className="text-center">
      <SaveButton green={inMode} saving={saving} disabled={busy} onClick={() => onSave(false)} className="w-full rounded-[15px]" />
      <button type="button" onClick={isEdit ? remove : () => onSave(true)} disabled={busy} className={cn("mt-1 min-h-9 w-full rounded-lg px-1 text-[13px] leading-tight text-ink-3 transition-colors disabled:opacity-50", isEdit ? "hover:text-bad" : "hover:text-ink")}>
        {isEdit ? t("common.delete") : t("form.saveAndNew")}
      </button>
    </div>
  );

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      header={canPickKind ? <EntrySwitch value={inMode ? "in" : "expense"} onChange={(k) => setInMode(k === "in")} /> : <p className="text-center text-[17px] font-semibold tracking-tight text-ink">{title}</p>}
      className={cn("sm:bg-bg", wide ? "max-w-[1080px]" : "sm:max-w-xl")}
      footer={
        !wide && (
          <div className="flex items-center gap-2">
            {isEdit && (
              <Button variant="danger" size="icon" onClick={remove} aria-label={t("common.delete")} className="h-12 w-12">
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
            <SaveButton green={inMode} saving={saving} disabled={busy} onClick={() => onSave(false)} className="flex-1" />
          </div>
        )
      }
    >
      {inMode ? (
        <div key="in" className="animate-fade-in motion-reduce:animate-none">
          <MoneyInTicket
            ds={ds}
            value={inForm}
            onChange={(patch) => {
              setInForm((v) => ({ ...v, ...patch }));
              if (patch.amount !== undefined) setInError(undefined);
            }}
            editingId={editingIn?.id ?? draftIn?.id}
            error={inError}
            amountRef={inAmountRef}
            wide={wide}
            swipe={swipe}
            strip={strip}
            actions={stubActions}
            autoFocus={!editingIn}
          />
        </div>
      ) : (
        <div key="expense" ref={top} data-entry className="animate-fade-in motion-reduce:animate-none" style={{ ["--entry-tint" as string]: currentCat?.color ?? NO_TINT }}>
          {!wide && (
            <Collapse show={!!receiptCard}>
              <div className="pb-3">{receiptCard}</div>
            </Collapse>
          )}
          {swipe ? (
            <div className="-mx-5">
              {/* a split's strip starts anew, with a blank place for a part that has no category yet */}
              <PickStrip key={split ? "split" : "one"} ref={strip} {...picker} />
            </div>
          ) : (
            <PickRow {...picker} moreLabel={{ more: t("form.more"), all: t("form.allCategories") }} />
          )}
          <Ticket
            wide={wide}
            over={part && split && t("split.partOf", { n: split.indexOf(part) + 1, total: split.length })}
            name={picked.category || t("form.requiredCategory")}
            unnamed={!picked.category}
            mark={!split && flag("category")}
            // the strip is a long swipe with many of them: its name opens them all
            nameButton={
              swipe
                ? (name) => (
                    <AllPicksButton {...picker} label={t("form.allCategories")}>
                      {name}
                    </AllPicksButton>
                  )
                : undefined
            }
            amount={
              <div className={cn("flex items-center gap-3", !wide && "justify-center")}>
                <AmountField
                  ref={amountRef}
                  id="amount"
                  aria-label={t("form.amount")}
                  // while split: the total its parts are kept to, or what they add up to
                  value={split ? (whole ? whole.text : sumOfParts(split) ? String(sumOfParts(split)) : "") : form.amount}
                  readOnly={!!split && !totalTaker}
                  onChange={(v) => {
                    if (split) changeTotal(v);
                    else set({ amount: v });
                    setErrors((e) => ({ ...e, amount: undefined }));
                  }}
                  size={wide ? (split ? "4.5rem" : "5.75rem") : "3.25rem"}
                  invalid={!!errors.amount}
                  className={cn(form.refund && "text-good")}
                  data-autofocus={!initialFile && !editing ? "" : undefined}
                />
                {!split && flag("amount")}
              </div>
            }
            chips={
              <SubcategoryChips
                key={part ? `${part.key} ${part.category}` : form.category}
                names={currentCat?.subcategories}
                value={picked.subcategory}
                onChange={(subcategory) => (part ? changePart(part.key, { subcategory }) : set({ subcategory }))}
                hint={!split && flag("subcategory")}
                empty={!picked.category && swipe ? t("form.swipeHint") : undefined}
                className={cn(!wide && "justify-center")}
              />
            }
            notes={
              <Collapse show={!!(errors.amount || errors.category || suggestedFrom)}>
                <div className={cn("space-y-1 text-xs", wide ? "pt-4" : "pt-2.5")}>
                  {errors.amount && <p className="text-bad">{errors.amount}</p>}
                  {errors.category && <p className="text-bad">{errors.category}</p>}
                  {suggestedFrom && <p className="text-gold">{t("form.suggested", { merchant: suggestedFrom })}</p>}
                </div>
              </Collapse>
            }
            parts={
              split &&
              part && (
                <SplitParts
                  wide={wide}
                  phone={swipe}
                  parts={split}
                  active={part.key}
                  rest={whole?.key ?? null}
                  looks={looks}
                  items={items}
                  missing={missingCategory}
                  onActive={activate}
                  onChange={changePart}
                  onPrices={changePrices}
                  onPlace={place}
                  onRemove={removePart}
                  onAdd={addPart}
                  onMerge={() => mergeSplit()}
                />
              )
            }
            // split on a computer, where goes in with the facts: its parts need the height
            words={
              split && wide ? null : (
                <>
                  {where}
                  {/* split, each part says what it was */}
                  {!split && <TextField wide={wide} title={t("form.what")} hint={flag("description")} value={form.description} placeholder={t("form.descriptionPh")} onChange={(e) => set({ description: e.target.value })} maxLength={200} />}
                </>
              )
            }
            factsClassName={split && wide ? "grid-cols-[1.25fr_1fr_1fr_1fr]" : undefined}
            facts={
              <>
                {split && wide && where}
                <DateField wide={wide} phone={swipe} title={t("form.when")} hint={flag("date")} value={form.date} max={todayISO()} onChange={(date) => set({ date })} />
                <SelectField
                  wide={wide}
                  title={t("form.paidWith")}
                  hint={flag("payment")}
                  value={form.payment}
                  onChange={(payment) => set({ payment })}
                  options={[...new Set([...ds.settings.paymentMethods, form.payment].filter(Boolean))].map((m) => ({
                    value: m,
                    label: m,
                    icon: <PaymentIcon name={m} styles={ds.settings.paymentStyles} className={wide ? undefined : "h-[18px] w-[18px] rounded-md [&_svg]:h-2.5 [&_svg]:w-2.5"} />,
                  }))}
                />
                <SelectField
                  wide={wide}
                  title={t("form.priority")}
                  hint={flag("priority")}
                  value={form.priority}
                  onChange={(v) => set({ priority: v as Priority })}
                  options={PRIORITIES.map((p) => ({ value: p, label: t(`priority.${p}`), icon: <ColorDot color={PRIORITY_COLORS[p]} className="h-2 w-2" /> }))}
                />
              </>
            }
            extras={<Extras wide={wide} items={extras} />}
            receipt={
              wide && (
                <div className="space-y-2.5">
                  {receiptCard}
                  {!receipt && <AddReceipt dragging={dragging} onPick={() => fileInput.current?.click()} />}
                </div>
              )
            }
            actions={stubActions}
            details={
              <>
                <Detail wide={wide} show={noting} title={t("form.notes")}>
                  <Textarea value={form.notes} aria-label={t("form.notes")} placeholder={t("form.notesPh")} onChange={(e) => set({ notes: e.target.value })} maxLength={1000} />
                </Detail>
                <Detail wide={wide} show={canInstall && inst.on} title={t("plans.inst.toggle")}>
                  <InstallmentsFields value={inst} onChange={setInst} amount={parseAmount(form.amount)} date={isValidISODate(form.date) ? form.date : todayISO()} />
                </Detail>
                <Detail wide={wide} show={form.recurring || !!linkedPlan} title={t("form.recurring")}>
                  {linkedPlan ? (
                    <p className="text-xs leading-relaxed text-ink-3">{t("form.planLink", { name: linkedPlan.name })}</p>
                  ) : (
                    // a recurring expense is one of the Budget page's recurring expenses (or becomes one)
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label={t("form.bill.label")} className={cn(bill !== NEW_BILL && "sm:col-span-2")}>
                        <RichSelect
                          value={bill}
                          onChange={pickBill}
                          placeholder={t("form.bill.label")}
                          aria-label={t("form.bill.label")}
                          options={[
                            { value: NEW_BILL, label: t("form.bill.new"), icon: <span className={optionBox}><Plus className="h-3.5 w-3.5 text-gold" /></span> },
                            ...bills.map((s) => {
                              const c = ds.categories.find((x) => x.name === s.category);
                              return { value: s.id, label: s.name, icon: <CategoryIcon icon={c?.icon ?? "Repeat"} color={c?.color ?? "#6f7fe0"} size="sm" /> };
                            }),
                            { value: NO_BILL, label: t("form.bill.none"), icon: <span className={optionBox}><Ban className="h-3.5 w-3.5" /></span> },
                          ]}
                        />
                      </Field>
                      {bill === NEW_BILL && (
                        <Field label={t("budget.subs.cycle")}>
                          <Select value={billCycle} onChange={(e) => setBillCycle(e.target.value as Cycle)}>
                            {CYCLES.map((c) => (
                              <option key={c} value={c}>
                                {t(`cycle.${c}`)}
                              </option>
                            ))}
                          </Select>
                        </Field>
                      )}
                      {billPreview?.name && (
                        <p className="text-xs text-ink-3 sm:col-span-2">
                          {billPreview.billingDay
                            ? t("form.bill.newHint", { name: billPreview.name, day: billPreview.billingDay })
                            : t("form.bill.newHintNext", { name: billPreview.name, date: f.dateShort(billPreview.nextCharge) })}
                        </p>
                      )}
                    </div>
                  )}
                </Detail>
                <Detail wide={wide} show={form.refund} title={split ? t("exp.refund") : undefined}>
                  {split ? (
                    <p className="text-xs leading-relaxed text-ink-3">{t("form.refundDesc")}</p>
                  ) : (
                    <RefundOf
                      wide={wide}
                      phone={swipe}
                      transactions={ds.transactions}
                      categories={ds.categories}
                      picked={refundOf}
                      onPick={pickRefundOf}
                      onClear={clearRefundOf}
                    />
                  )}
                </Detail>
              </>
            }
          />
          <datalist id="gelbien-merchants">
            {merchants.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <input
            ref={fileInput}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.[0]) void handleFile(e.target.files[0]);
              // the same file can be picked again
              e.target.value = "";
            }}
          />
        </div>
      )}
    </Sheet>
  );
}

// the icon spot of the "new" / "none" options, the size of a small CategoryIcon
const optionBox = "grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line bg-surface-3 text-ink-3";
