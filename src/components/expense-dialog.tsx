"use client";

import { AlertTriangle, Ban, Camera, ChevronDown, ExternalLink, FileText, Loader2, Paperclip, Plus, Repeat, SlidersHorizontal, Sparkles, Split, Trash2, Undo2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { useI18n } from "@/lib/i18n";
import { CYCLES, EXPENSE_TYPES, PRIORITIES, type Cycle, type Dataset, type ExpenseType, type MoneyIn, type Mutation, type Priority, type Transaction } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { cn, isValidISODate, normalize, parseAmount, round2, todayISO, uid } from "@/lib/utils";
import { CategoryIcon } from "./icons";
import { GuardedLink } from "./shell/unsaved";
import { EntrySwitch } from "./entry-switch";
import { MoneyInFields, moneyInDraft, type MoneyInDraft } from "./money-in-fields";
import { installmentPlan, InstallmentsFields, NO_INSTALLMENTS, type InstallmentsDraft } from "./plans/installments-fields";
import { Collapse } from "./ui/collapse";
import { newItem, newPart, partTotal, SplitEditor, type SplitPart } from "./split-editor";
import { Button } from "./ui/button";
import { PaymentSelect } from "./pickers";
import { Field, Input, MoneyInput, RichSelect, Segmented, Select, Switch, Textarea, ToggleCard } from "./ui/form";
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
    // parts carry their own descriptions
    return groupTxs && groupTxs.length > 1 ? { ...f, description: "", amount: "" } : f;
  });
  const [split, setSplit] = useState<SplitPart[] | null>(() =>
    groupTxs && groupTxs.length > 1
      ? groupTxs.map((t) => newPart(t.category, t.subcategory, [newItem(String(Math.abs(t.amount)), t.description)], t.id))
      : null,
  );
  const [missingCategory, setMissingCategory] = useState<Set<string>>(new Set());
  const splitTotal = split ? round2(split.reduce((a, p) => a + partTotal(p), 0)) : 0;
  const [errors, setErrors] = useState<{ amount?: string; category?: string }>({});
  const [receipt, setReceipt] = useState<PreparedReceipt | null>(null);
  const [keepReceipt, setKeepReceipt] = useState(readKeepReceipt);
  const [reading, setReading] = useState(false);
  const [aiFields, setAiFields] = useState<Set<string>>(new Set());
  const [uncertain, setUncertain] = useState<Set<string>>(new Set());
  const [aiNote, setAiNote] = useState<{ tone: "gold" | "bad" | "muted"; text: string } | null>(null);
  const [suggestedFrom, setSuggestedFrom] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(() => !!editing && (!!editing.notes || editing.recurring || editing.amount < 0));
  // Money in: not an expense at all (see MoneyIn). Its own fields, chosen at the top of the sheet.
  const [inMode, setInMode] = useState(() => !!(editingIn ?? draftIn) || (startIn && !editing));
  const [inForm, setInForm] = useState<MoneyInDraft>(() => moneyInDraft(draftIn ?? editingIn));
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
  const touched = useRef(new Set<keyof FormState>());
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  const categories = useMemo(() => ds.categories.filter((c) => !c.archived || c.name === form.category), [ds.categories, form.category]);
  const currentCat = ds.categories.find((c) => c.name === form.category);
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
      { date: isValidISODate(form.date) ? form.date : todayISO(), description: form.description.trim(), merchant: form.merchant.trim(), category: lead.category, subcategory: lead.subcategory, amount, payment: form.payment },
      billCycle,
    );
  const billPreview = bill === NEW_BILL ? newBillFrom(0) : null;
  const currencySymbol = useMemo(
    () => new Intl.NumberFormat(f.intl, { style: "currency", currency: ds.settings.currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((p) => p.type === "currency")?.value ?? "$",
    [f.intl, ds.settings.currency],
  );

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
    const patch: Partial<FormState> = { category: name };
    if (name !== form.category) patch.subcategory = "";
    const habits = habitsFor(ds, name);
    if (!touched.current.has("priority") && habits.priority) patch.priority = habits.priority;
    if (!touched.current.has("type") && habits.type) patch.type = habits.type;
    set(patch);
    setErrors((e) => ({ ...e, category: undefined }));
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

  const applyHistory = () => {
    if (editing || touched.current.has("category")) return;
    const s = suggestFromHistory(ds.transactions, form.merchant);
    if (!s) return;
    set(
      {
        category: s.category,
        subcategory: s.subcategory,
        priority: touched.current.has("priority") ? form.priority : s.priority,
        type: touched.current.has("type") ? form.type : s.type,
        payment: touched.current.has("payment") ? form.payment : s.payment || form.payment,
      },
      false,
    );
    setSuggestedFrom(s.merchant);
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

  useEffect(() => () => {
    if (receipt?.previewUrl) URL.revokeObjectURL(receipt.previewUrl);
  }, [receipt]);

  // ---- split ----
  const startSplit = () => {
    setSplit([newPart(form.category, form.subcategory, [newItem(form.amount, form.description)], editing?.id ?? draft?.id), newPart()]);
    setErrors((e) => ({ ...e, category: undefined }));
  };
  const mergeSplit = () => {
    if (!split) return;
    const first = split.find((p) => p.category) ?? split[0];
    set({ amount: splitTotal ? String(splitTotal) : "", category: first.category, subcategory: first.subcategory });
    setSplit(null);
    setMissingCategory(new Set());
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
    setMissingCategory(missing);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length || missing.size) {
      if (nextErrors.amount && !split) amountRef.current?.focus();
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
          id: p.txId ?? uid("t"),
          category: p.category,
          subcategory: p.subcategory,
          description: p.items.map((i) => i.name.trim()).filter(Boolean).join(", ") || base.description || base.merchant,
          amount: round2(sign * partTotal(p)),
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

  // what "More options" holds, and which of them are on
  const extras = [
    { label: t("form.notes"), on: !!form.notes.trim() },
    { label: t("form.recurring"), on: form.recurring || !!linkedPlan },
    { label: t("exp.refund"), on: form.refund },
  ];
  // what's being entered, picked at the top: only for something new (an expense and money in are two lists)
  const canPickKind = !editing && !editingIn;
  const title = editingIn ? t("in.editTitle") : inMode ? t("in.newTitle") : editing ? t("form.editTitle") : form.refund ? t("form.refundTitle") : t("form.newTitle");

  const flag = (k: string) => (uncertain.has(k) ? <span className="inline-flex items-center gap-1 text-warn"><AlertTriangle className="h-3 w-3" /></span> : aiFields.has(k) ? <span className="rounded bg-gold-soft px-1.5 text-[10px] font-semibold text-gold-bright">{t("form.receipt.aiTag")}</span> : null);

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      wide
      footer={
        <div className="flex items-center gap-2">
          {(inMode ? editingIn : editing) && (
            <Button variant="danger" size="icon" onClick={remove} aria-label={t("common.delete")}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          <Button variant="ghost" className="ml-auto hidden sm:inline-flex" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          {!(inMode ? editingIn : editing) && (
            <Button variant="secondary" className="hidden sm:inline-flex" onClick={() => save(true)} disabled={saving || reading}>
              {t("form.saveAndNew")}
            </Button>
          )}
          <Button variant="primary" className="flex-1 sm:flex-none sm:px-8" onClick={() => save(false)} disabled={saving || reading}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : t("common.save")}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {canPickKind && (
          <EntrySwitch value={inMode ? "in" : "expense"} onChange={(k) => setInMode(k === "in")} />
        )}
        {inMode ? (
          <div key="in" className="animate-fade-in motion-reduce:animate-none">
            <MoneyInFields
              ds={ds}
              value={inForm}
              onChange={(patch) => {
                setInForm((v) => ({ ...v, ...patch }));
                if (patch.amount !== undefined) setInError(undefined);
              }}
              editingId={editingIn?.id ?? draftIn?.id}
              currency={currencySymbol}
              amountError={inError}
              amountRef={inAmountRef}
            />
          </div>
        ) : (
          <div key="expense" className="animate-fade-in space-y-5 motion-reduce:animate-none">
        {/* Receipt zone */}
        <ReceiptZone
          receipt={receipt}
          reading={reading}
          existingUrl={form.receiptUrl}
          // Receipts only go to Drive when signed in with Google
          keep={mode === "google" ? { checked: keepReceipt, onChange: setKeepReceipt } : undefined}
          onPick={() => fileInput.current?.click()}
          onCamera={() => cameraInput.current?.click()}
          onDrop={(file) => void handleFile(file)}
          onRemove={() => {
            setReceipt(null);
            setAiNote(null);
          }}
        />
        <Collapse show={!!aiNote} gap="pb-5">
          {aiNote && (
            <p
              className={cn(
                "flex items-start gap-2 rounded-xl border px-3 py-2 text-[13px]",
                aiNote.tone === "gold" && "border-gold/25 bg-gold-soft text-gold-bright",
                aiNote.tone === "bad" && "border-bad/25 bg-bad-soft text-bad",
                aiNote.tone === "muted" && "border-line bg-surface-2 text-ink-3",
              )}
            >
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {aiNote.text}{" "}
                {aiNote.tone === "muted" && (
                  <GuardedLink href="/profile" onClick={onClose} className="underline underline-offset-2">
                    {t("nav.profile")}
                  </GuardedLink>
                )}
              </span>
            </p>
          )}
        </Collapse>

        {/* Amount + date */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <Field label={t("form.amount")} hint={split ? <span className="text-xs text-ink-3">{t("split.totalHint")}</span> : flag("amount")} highlight={aiFields.has("amount")} htmlFor="amount">
              <MoneyInput
                ref={amountRef}
                id="amount"
                prefix={currencySymbol}
                // while split, the amount is the sum of the parts below
                value={split ? (splitTotal ? String(splitTotal) : "") : form.amount}
                readOnly={!!split}
                onChange={(v) => {
                  set({ amount: v });
                  setErrors((e) => ({ ...e, amount: undefined }));
                }}
                placeholder="0.00"
                data-autofocus={!initialFile && !editing ? "" : undefined}
                className={cn("h-14 text-2xl font-semibold", form.refund && "text-good", split && "text-ink-2")}
              />
            </Field>
            {/* under the amount, not the date, now that the two stack on phones */}
            {errors.amount && <p className="mt-1.5 text-xs text-bad">{errors.amount}</p>}
          </div>
          <Field label={t("form.date")} hint={flag("date")} highlight={aiFields.has("date")} htmlFor="date">
            <Input id="date" type="date" value={form.date} max={todayISO()} onChange={(e) => set({ date: e.target.value })} className="h-14" />
          </Field>
        </div>

        {/* Where + what first: picking a known merchant auto-fills the category below */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("form.merchant")} hint={flag("merchant")} highlight={aiFields.has("merchant")} htmlFor="merchant">
            <Input
              id="merchant"
              list="gelbien-merchants"
              value={form.merchant}
              placeholder={t("form.merchantPh")}
              onChange={(e) => set({ merchant: e.target.value })}
              onBlur={applyHistory}
              maxLength={120}
            />
            <datalist id="gelbien-merchants">
              {merchants.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </Field>
          <Field label={t("form.description")} hint={flag("description")} highlight={aiFields.has("description")} htmlFor="desc">
            <Input id="desc" value={form.description} placeholder={t("form.descriptionPh")} onChange={(e) => set({ description: e.target.value })} maxLength={200} />
          </Field>
        </div>

        {/* Category chips — or, for a purchase split across categories, the split editor */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2 text-[13px] font-medium text-ink-2">
            <span className="flex items-center gap-2">
              {split ? t("split.title") : t("form.category")}
              {flag("category")}
            </span>
            {/* a plan's payment stays one expense: split, it would count twice towards the plan */}
            {!linkedPlan && (
              <button type="button" onClick={split ? mergeSplit : startSplit} className="inline-flex items-center gap-1 text-[13px] font-medium text-gold hover:underline">
                <Split className="h-3.5 w-3.5" /> {split ? t("split.merge") : t("split.start")}
              </button>
            )}
          </div>
          {split ? (
            <SplitEditor parts={split} onChange={setSplit} categories={ds.categories} currency={currencySymbol} missingCategory={missingCategory} />
          ) : (
            // three to a row (five on wider screens), all the same size, with a last row that isn't full
            // centred under the others instead of left hanging at the start
            <div
              className={cn(
                "flex flex-wrap justify-center gap-2 *:basis-[calc((100%-1rem)/3)] sm:*:basis-[calc((100%-2rem)/5)]",
                errors.category && "rounded-2xl ring-1 ring-bad/50 ring-offset-4 ring-offset-[#141418]",
              )}
            >
              {categories.map((c) => {
                const active = c.name === form.category;
                return (
                  <motion.button
                    key={c.name}
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => pickCategory(c.name)}
                    className={cn(
                      "relative flex flex-col items-center gap-1.5 rounded-2xl border px-1.5 py-2.5 text-center transition-colors",
                      active ? "border-transparent" : "border-line bg-surface-2/60 hover:border-line-strong",
                    )}
                  >
                    {/* the highlight glides from the last category picked to this one */}
                    {active && (
                      <motion.span
                        layoutId="expense-category"
                        className="absolute inset-0 rounded-2xl"
                        style={{ background: `${c.color}26`, boxShadow: `inset 0 0 0 1.5px ${c.color}` }}
                        transition={{ type: "spring", stiffness: 480, damping: 34 }}
                      />
                    )}
                    <motion.span
                      className="relative"
                      animate={active ? { scale: [1, 1.22, 1], rotate: [0, -8, 0] } : { scale: 1, rotate: 0 }}
                      transition={{ duration: 0.4, ease: "easeOut" }}
                    >
                      <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                    </motion.span>
                    <span className={cn("relative line-clamp-2 text-[11px] leading-tight", active ? "text-ink" : "text-ink-2")}>{c.name}</span>
                  </motion.button>
                );
              })}
            </div>
          )}
          {errors.category && <p className="mt-2 text-xs text-bad">{errors.category}</p>}
          <AnimatePresence>
            {suggestedFrom && (
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-2 text-xs text-gold">
                {t("form.suggested", { merchant: suggestedFrom })}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* Subcategory chips */}
        <Collapse show={!split && !!currentCat && currentCat.subcategories.length > 0} gap="pb-5">
          {currentCat && (
            <>
              <div className="mb-2 flex items-center justify-between text-[13px] font-medium text-ink-2">
                <span>{t("form.subcategory")}</span>
                {flag("subcategory")}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {currentCat.subcategories.map((s) => {
                  const active = s === form.subcategory;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => set({ subcategory: active ? "" : s })}
                      className={cn(
                        "relative rounded-full border px-3 py-1.5 text-[13px] transition-colors",
                        active ? "border-transparent text-gold-bright" : "border-line bg-surface-2/60 text-ink-2 hover:border-line-strong hover:text-ink",
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="expense-subcategory"
                          className="absolute inset-0 rounded-full border border-gold/50 bg-gold-soft"
                          transition={{ type: "spring", stiffness: 480, damping: 34 }}
                        />
                      )}
                      <span className="relative">{s}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </Collapse>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("form.payment")} hint={flag("payment")} highlight={aiFields.has("payment")} htmlFor="payment">
            <PaymentSelect
              id="payment"
              value={form.payment}
              onChange={(payment) => set({ payment })}
              methods={[...new Set([...ds.settings.paymentMethods, form.payment].filter(Boolean))]}
              styles={ds.settings.paymentStyles}
              placeholder={t("form.payment")}
            />
          </Field>
          <Field label={t("form.type")}>
            <Segmented value={form.type} onChange={(v) => set({ type: v })} options={EXPENSE_TYPES.map((v) => ({ value: v, label: t(`type.${v}`) }))} />
          </Field>
        </div>

        <Collapse show={canInstall} gap="pb-5">
          <InstallmentsFields
            value={inst}
            onChange={(d) => {
              setInst(d);
              // installments aren't a recurring bill
              if (d.on && form.recurring) set({ recurring: false });
            }}
            amount={parseAmount(form.amount)}
            date={isValidISODate(form.date) ? form.date : todayISO()}
          />
        </Collapse>

        <Field label={t("form.priority")} hint={flag("priority")}>
          <Segmented
            value={form.priority}
            onChange={(v) => set({ priority: v })}
            options={PRIORITIES.map((v) => ({
              value: v,
              label: t(`priority.${v}`),
              tone: v === "essential" ? "good" : v === "important" ? "gold" : "bad",
            }))}
          />
        </Field>

        <div>
          {/* the options it holds are named under it, the ones that are on in gold (and a dot) */}
          <button
            type="button"
            onClick={() => setShowMore((s) => !s)}
            aria-expanded={showMore}
            className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface-2/40 px-3.5 py-3 text-left transition-colors hover:border-line-strong hover:bg-surface-2/70"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gold-soft text-gold">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-ink">{t("form.more")}</span>
              <span className="block truncate text-xs text-ink-3">
                {extras.map((e, i) => (
                  <Fragment key={e.label}>
                    {i > 0 && ", "}
                    <span className={cn(e.on && "text-gold")}>{i > 0 ? e.label.toLowerCase() : e.label}</span>
                  </Fragment>
                ))}
              </span>
            </span>
            {extras.some((e) => e.on) && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold" />}
            <ChevronDown className={cn("h-4 w-4 shrink-0 text-ink-3 transition-transform duration-300", showMore && "rotate-180")} />
          </button>
          <Collapse show={showMore}>
            <div className="space-y-4 pt-4">
              <Textarea value={form.notes} placeholder={t("form.notesPh")} onChange={(e) => set({ notes: e.target.value })} maxLength={1000} />
              <div className="space-y-2.5">
                {linkedPlan ? (
                  <p className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface-2/40 p-3.5 text-xs leading-relaxed text-ink-3">
                    <Repeat className="h-4 w-4 shrink-0 text-gold" /> {t("form.planLink", { name: linkedPlan.name })}
                  </p>
                ) : (
                  <ToggleCard
                    checked={form.recurring}
                    onChange={(v) => {
                      set({ recurring: v });
                      if (v) setInst((i) => ({ ...i, on: false }));
                    }}
                    icon={<Repeat />}
                    title={t("form.recurring")}
                    description={t("form.recurringDesc")}
                  >
                    {/* a recurring expense is one of the Budget page's recurring expenses (or becomes one) */}
                    <div className="grid gap-3 border-t border-line/60 pt-3.5 sm:grid-cols-2">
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
                  </ToggleCard>
                )}
                <ToggleCard checked={form.refund} onChange={(v) => set({ refund: v })} icon={<Undo2 />} title={t("form.refund")} description={t("form.refundDesc")} />
              </div>
            </div>
          </Collapse>
        </div>
          </div>
        )}
        {/* last, so these never-visible inputs don't hold up the sections cascading in above */}
        <input ref={fileInput} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
      </div>
    </Sheet>
  );
}

// the icon spot of the "new" / "none" options, the size of a small CategoryIcon
const optionBox = "grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line bg-surface-3 text-ink-3";

function ReceiptZone({
  receipt,
  reading,
  existingUrl,
  keep,
  onPick,
  onCamera,
  onDrop,
  onRemove,
}: {
  receipt: PreparedReceipt | null;
  reading: boolean;
  existingUrl: string;
  keep?: { checked: boolean; onChange: (v: boolean) => void };
  onPick: () => void;
  onCamera: () => void;
  onDrop: (f: File) => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const [over, setOver] = useState(false);

  if (receipt) {
    return (
      <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-gold/25 bg-gold-soft/50 p-3">
        <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-xl border border-line bg-surface-2">
          {receipt.previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
            <img src={receipt.previewUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="grid h-full w-full place-items-center text-gold">
              <FileText className="h-7 w-7" />
            </div>
          )}
          {reading && <div className="shimmer absolute inset-0" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">{receipt.name}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3">
            {reading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-gold" /> {t("form.receipt.reading")}
              </>
            ) : (
              `${(receipt.blob.size / 1024).toFixed(0)} KB`
            )}
          </p>
          {keep && (
            <div className="mt-2">
              <Switch checked={keep.checked} onChange={keep.onChange} label={t("form.receipt.keep")} />
            </div>
          )}
        </div>
        <button type="button" onClick={onRemove} className="rounded-lg p-2 text-ink-3 hover:bg-white/5 hover:text-ink" aria-label={t("form.receipt.remove")}>
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const file = receiptFromTransfer(e.dataTransfer);
        if (file) onDrop(file);
      }}
      className={cn(
        "flex flex-col items-center gap-3 rounded-2xl border border-dashed px-4 py-4 text-center transition-colors sm:flex-row sm:text-left",
        over ? "border-gold bg-gold-soft" : "border-line-strong bg-surface-2/40",
      )}
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold-soft text-gold">
        <Sparkles className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink">{t("form.receipt.drop")}</p>
        <p className="text-xs text-ink-3">{t("form.receipt.hint")}</p>
      </div>
      <div className="flex gap-2">
        {existingUrl && (
          <a href={existingUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-3 text-sm text-ink-2 hover:bg-white/5">
            <ExternalLink className="h-3.5 w-3.5" /> {t("form.receipt.view")}
          </a>
        )}
        <Button size="sm" variant="secondary" onClick={onCamera} className="sm:hidden">
          <Camera className="h-4 w-4" /> {t("form.receipt.camera")}
        </Button>
        <Button size="sm" variant="outline" onClick={onPick}>
          <Paperclip className="h-4 w-4" /> {t("form.receipt.attach")}
        </Button>
      </div>
    </div>
  );
}
