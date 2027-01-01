"use client";

import { AlertTriangle, Ban, CalendarRange, Camera, Plus, Repeat, Split, StickyNote, Trash2, Undo2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { ask } from "@/lib/ask";
import { looksLikeBill } from "@/lib/bill-match";
import { billFromTransaction } from "@/lib/bills";
import { useDataset, useMutate } from "@/lib/data/hooks";
import type { EntryPrefill } from "@/lib/entry-link";
import { knownMerchants } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { writeLocal } from "@/lib/local";
import { extraPaymentLink, installmentTransactions } from "@/lib/plans";
import { keptPrices, newPart, partTotal, pricesOf, sumOfParts, type SplitPart } from "@/lib/split";
import { CYCLES, PRIORITIES, type Cycle, type Dataset, type MoneyIn, type Mutation, type Priority, type Subscription, type Transaction } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { amountText, cn, isValidISODate, parseAmount, round2, sum, todayISO, uid } from "@/lib/utils";
import { AmountField } from "./entry/amount";
import { DateField, SelectField, TextField } from "./entry/cells";
import { SubcategoryChips } from "./entry/chips";
import { EntrySheet, StubActions, type EntryActions } from "./entry/entry-sheet";
import { expensesOf, type FormState, fromBill, fromHistory, fromReceipt, initialForm, LAST_PAYMENT_KEY, lastTimeAt, saveChange, usualFor, usualPriority } from "./entry/expense-form";
import { Detail, Extras, type Extra } from "./entry/extras";
import { useEntryLayout } from "./entry/layout";
import { MoneyInTicket } from "./entry/money-in";
import { AllPicksButton, PickRow, PickStrip, useSettled, type PickItem, type StripHandle } from "./entry/picker";
import { readIn } from "./entry/read-in";
import { AddReceipt, ReceiptCard } from "./entry/receipt";
import { RefundOf } from "./entry/refund-of";
import { shredTicket, unshredTicket } from "./entry/shredder";
import { SplitParts } from "./entry/split-parts";
import { tearTicket } from "./entry/tear-off";
import { SumAmount } from "./entry/sum-amount";
import { NO_TINT, Ticket } from "./entry/ticket";
import { reopenAfterFailure, useMoneyIn } from "./entry/use-money-in";
import { useReceipt } from "./entry/use-receipt";
import { useSplit } from "./entry/use-split";
import { GOLD } from "./charts/kit";
import { EntrySwitch } from "./entry-switch";
import { CategoryIcon } from "./icons";
import { paymentOptions, PriorityDots, priorityOptions } from "./pickers";
import { installmentPlan, InstallmentsFields, NO_INSTALLMENTS, type InstallmentsDraft } from "./plans/installments-fields";
import { Collapse } from "./ui/collapse";
import { Field, Textarea } from "./ui/form";
import { Select } from "./ui/select";

// "Recurring": the recurring expense it pays is one of the list (its id), a new one, or none
const NEW_BILL = "+new";
const NO_BILL = "-";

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
      draftBill={state.draftBill}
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
  draftBill,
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
  /** the new recurring expense that went with it: saved again, it's the same one */
  draftBill: Subscription | null;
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
  const { t, f } = useI18n();
  const mutate = useMutate();
  const { wide, swipe } = useEntryLayout();
  const strip = useRef<StripHandle>(null);
  const top = useRef<HTMLDivElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // A split purchase opens with all of its parts (one per category)
  const [loaded] = useState(() => {
    const parts = draftGroup ?? (editing?.group ? ds.transactions.filter((t) => t.group === editing.group) : []);
    return parts.length > 1 ? parts : null;
  });
  // ---- what's typed ----
  const [form, setFormState] = useState<FormState>(() => {
    const start = initialForm(ds, loaded?.[0] ?? draft ?? editing);
    if (prefill && !editing) {
      const { amount, merchant, date } = prefill;
      const last = lastTimeAt(ds, merchant);
      return { ...start, ...last, amount, merchant, date, payment: prefill.payment || last?.payment || start.payment };
    }
    // parts carry their own descriptions
    return loaded ? { ...start, description: "", amount: "", prices: [] } : start;
  });
  // the fields chosen by hand (the card that paid is known, whatever the shop's history says)
  const touched = useRef(new Set<keyof FormState>(prefill?.payment ? ["payment"] : []));
  /** fields the AI filled in, and the ones it wasn't sure of: marked until they're changed */
  const [aiFields, setAiFields] = useState<ReadonlySet<string>>(new Set());
  const [uncertain, setUncertain] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<{ amount?: string; category?: string }>({});
  const [suggestedFrom, setSuggestedFrom] = useState<string | null>(() => (prefill && form.category ? form.merchant : null));
  const [noting, setNoting] = useState(() => !!form.notes);
  const [saving, setSaving] = useState(false);

  /** `userEdit`: chosen by hand, so nothing fills it in anymore */
  const set = (patch: Partial<FormState>, userEdit = true) => {
    // another amount isn't what those prices added up to
    setFormState((s) => ({ ...s, ...("amount" in patch && { prices: [] }), ...patch }));
    if (!userEdit) return;
    const keys = Object.keys(patch) as (keyof FormState)[];
    for (const k of keys) touched.current.add(k);
    const others = (marked: ReadonlySet<string>) => new Set([...marked].filter((k) => !(k in patch)));
    setAiFields(others);
    setUncertain(others);
  };
  const date = isValidISODate(form.date) ? form.date : todayISO();

  // ---- money in: the other side of the coin at the top ----
  const [inMode, setInMode] = useState(() => !!(editingIn ?? draftIn) || (startIn && !editing));
  const moneyIn = useMoneyIn({ editing: editingIn, draft: draftIn, prefill });

  // ---- split ----
  const split = useSplit({
    initial: () => loaded && loaded.map((t) => newPart(t.category, t.subcategory, pricesOf(t), t.description, t.id, t.priority)),
    onFixed: (what) => setErrors((e) => ({ ...e, [what]: undefined })),
    // what the strip is gliding to belongs to the part it was on
    onSwitch: () => strip.current?.settle(),
    onMerged: ({ what, priority, ...one }) => {
      set({ ...one, description: what || form.description });
      if (priority) set({ priority }, false);
      setErrors({});
    },
  });
  const part = split.active;
  // what the strip, the chips and the ticket's colour are about
  const picked = part ?? form;
  const startSplit = () => {
    const amount = round2(parseAmount(form.amount));
    split.start(newPart(form.category, form.subcategory, form.prices.length ? form.prices : amount ? [amount] : [], form.description, editing?.id ?? draft?.id, form.priority), form.amount);
    setErrors({});
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  // how needed each part was: what was picked for it, else what's usual for its category
  const partCategories = split.parts?.map((p) => p.category).join("\n");
  const usualPriorities = useMemo(() => new Map(partCategories?.split("\n").map((c) => [c, usualPriority(ds, form.merchant, c)])), [ds, form.merchant, partCategories]);
  const priorityOf = (p: SplitPart) => p.priority ?? usualPriorities.get(p.category) ?? form.priority;
  // the ones there are, for the field that stands for all of them
  const named = split.parts?.filter((p) => p.category) ?? [];
  const priorities = named.length > 0 ? PRIORITIES.filter((x) => named.some((p) => priorityOf(p) === x)) : [form.priority];

  // ---- what it's for ----
  const categories = useMemo(() => ds.categories.filter((c) => !c.archived || c.name === picked.category), [ds.categories, picked.category]);
  const looks = useMemo(() => new Map(ds.categories.map((c) => [c.name, c])), [ds.categories]);
  const currentCat = looks.get(picked.category);
  const merchants = useMemo(() => knownMerchants(ds.transactions).slice(0, 200), [ds.transactions]);

  const pickCategory = (category: string) => {
    if (category === form.category) return;
    set({ category });
    touched.current.delete("subcategory");
    // What's usual for it comes along, until it's chosen by hand. Not marked as the user's own, so the next
    // category (passed on the strip, say) brings its own again; a new one without a history goes back to the start.
    const last = editing || !category ? null : lastTimeAt(ds, form.merchant, category);
    set(usualFor(ds, category, last, editing ? form : initialForm(ds, null), touched.current), false);
    setErrors((e) => ({ ...e, category: undefined }));
    setSuggestedFrom(last?.merchant ?? null);
  };
  const applyHistory = (merchant = form.merchant) => {
    const last = editing ? null : fromHistory(ds, merchant, form, touched.current, !!split.parts);
    if (!last) return;
    set(last.patch, false);
    setSuggestedFrom(last.merchant);
  };

  // ---- a refund of a purchase ----
  // the purchase, when one was picked: it filled in the rest (only while the form is open)
  const [refundOf, setRefundOf] = useState<Transaction | null>(null);
  // what it replaced, put back when it's let go
  const beforeRefundOf = useRef<Pick<FormState, "amount" | "prices" | "merchant" | "category" | "subcategory"> | null>(null);
  // everything comes from it but What (the refund's own) and the date; the amount too, to change for part of it
  const pickRefundOf = (tx: Transaction) => {
    // the first pick remembers the form as it was; another pick replaces only the purchase
    if (!refundOf) beforeRefundOf.current = { amount: form.amount, prices: form.prices, merchant: form.merchant, category: form.category, subcategory: form.subcategory };
    setRefundOf(tx);
    set({ category: tx.category, subcategory: tx.subcategory, merchant: tx.merchant, payment: tx.payment, priority: tx.priority, amount: amountText(Math.abs(tx.amount)) });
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

  // ---- the recurring expense it pays ----
  const linkedBill = (draft ?? draftGroup?.[0] ?? editing)?.billId ?? "";
  // null: picked automatically (see `bill` below)
  const [billPick, setBillPick] = useState<string | null>(() => (ds.subscriptions.some((s) => s.id === linkedBill) ? linkedBill : draftBill && NEW_BILL));
  const [billCycle, setBillCycle] = useState<Cycle>(draftBill?.cycle ?? "monthly");
  // an expense that was already recurring (an imported one, say) isn't added to the list unless asked
  const [wasRecurring] = useState(form.recurring);
  const bills = useMemo(
    () => ds.subscriptions.filter((s) => s.status !== "cancelled" || s.id === linkedBill).sort((a, b) => a.name.localeCompare(b.name)),
    [ds.subscriptions, linkedBill],
  );
  // the one this expense looks like it pays (same category, its name or merchant), else a new one
  const matchedBill = !split.parts && form.category ? bills.find((s) => looksLikeBill(form, s)) : undefined;
  // an installment, a loan payment or an extra payment on a loan: its link to the plan is kept as it is
  // (it's what counts it towards the plan), whatever is edited
  const linkedPlan = linkedBill ? ds.plans.find((p) => linkedBill === p.id || linkedBill === extraPaymentLink(p.id)) : undefined;
  const bill = linkedPlan ? linkedBill : !form.recurring ? NO_BILL : (billPick ?? matchedBill?.id ?? (wasRecurring ? NO_BILL : NEW_BILL));
  // what a new one would look like — a split goes under its first part's category
  const { category: billCategory, subcategory: billSubcategory } = split.parts?.[0] ?? form;
  const newBillFrom = (amount: number): Subscription => {
    const priority = split.parts ? priorityOf(split.parts[0]) : form.priority;
    const sub = billFromTransaction({ date, description: form.description.trim(), merchant: form.merchant.trim(), category: billCategory, subcategory: billSubcategory, amount, payment: form.payment, priority }, billCycle);
    return draftBill ? { ...sub, id: draftBill.id } : sub;
  };
  const pickBill = (id: string) => {
    setBillPick(id);
    const sub = ds.subscriptions.find((s) => s.id === id);
    if (!sub || split.parts) return;
    set(fromBill(ds, sub, form, touched.current), false);
    setErrors({});
  };

  // ---- installments ----
  // a new purchase can be split into them: one expense per month (not a refund, not split by category)
  const [installments, setInstallments] = useState<InstallmentsDraft>(NO_INSTALLMENTS);
  const canInstall = !editing && !loaded && !split.parts && !form.refund;

  // ---- receipts ----
  const receipt = useReceipt({
    ds,
    active: open && !inMode,
    initialFile,
    // it shows at the top on phones, and fills the form in from there
    onAttached: () => top.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
    onRead: (read) => {
      const { patch, uncertain } = fromReceipt(ds, read, touched.current);
      // drawn at once, so that nothing shows before its turn
      flushSync(() => {
        set(patch, false);
        setAiFields(new Set(Object.keys(patch)));
        setUncertain(new Set(uncertain));
      });
      readIn(top.current);
      return Object.keys(patch).length;
    },
  });

  // ---- save ----
  /** The amount to save, or null when something is missing: the form says what, and goes there. */
  const checked = (): number | null => {
    const found: typeof errors = {};
    const value = split.parts ? sumOfParts(split.parts.filter((p) => partTotal(p) > 0)) : parseAmount(form.amount);
    if (!value || value <= 0) found.amount = t("form.requiredAmount");
    if (!split.parts && !form.category) found.category = t("form.requiredCategory");
    const parts = split.check();
    if (parts?.unnamed) found.category = t("split.needsCategory");
    if (parts?.over) found.amount = t("split.over", { amount: f.money(parts.over) });
    if (parts?.below) found.amount = t("split.below", { name: parts.below.category || t("split.category", { n: parts.below.n }) });
    setErrors(found);
    if (!found.amount && !found.category) return value;
    if (found.amount && !split.parts) amountRef.current?.focus();
    return null;
  };

  /** The plan, and one expense per month ("Laptop · 3/12"), each in its own month's budget. Gives back the first one's id. */
  const saveInstallments = (tx: Transaction) => {
    const { category, subcategory, merchant, payment } = tx;
    const plan = installmentPlan(installments, { amount: tx.amount, date: tx.date, name: tx.description || merchant || category, category, subcategory, merchant, payment }, uid("plan"), tx.updatedAt);
    const txs = installmentTransactions(plan, { ...tx, createdAt: tx.updatedAt, recurring: false, receiptUrl: "" }, () => uid("t"));
    txs[0].receiptUrl = tx.receiptUrl;
    mutate.mutate([{ op: "upsertPlan", plan }, { op: "addTransactions", txs }]);
    toast.success(t("plans.inst.saved", { n: txs.length }), {
      description: `${f.money(txs[0].amount)} × ${txs.length} · ${category}`,
      action: {
        label: t("common.undo"),
        onClick: () => mutate.mutate([{ op: "deleteTransactions", ids: txs.map((x) => x.id) }, { op: "deletePlan", id: plan.id }]),
      },
    });
    return txs[0].id;
  };

  const saveExpense = (base: Transaction, value: number) => {
    const newBill = bill === NEW_BILL ? newBillFrom(value) : null;
    const billId = newBill?.id ?? (bill === NO_BILL ? "" : bill);
    // parts without an amount are ignored; one part left is just an expense in that category
    const parts = split.parts?.filter((p) => partTotal(p) > 0).map((p) => ({ ...p, priority: priorityOf(p) })) ?? null;
    const before = editing ?? draft;
    const txs = expensesOf({ ...base, billId }, parts, { before: loaded ?? (before ? [before] : []), bills: ds.subscriptions, refundOf: form.refund ? refundOf : null });
    const isSplit = txs.length > 1;
    const previous = loaded ?? (editing ? [editing] : null);
    const change = saveChange(txs, previous);

    writeLocal(LAST_PAYMENT_KEY, form.payment);
    // The dialog closes at once: a save that fails brings it back with what was typed.
    mutate.mutate(newBill ? [{ op: "upsertSubscription", sub: newBill }, change.save] : change.save, {
      onFailure: () => reopenAfterFailure(t("err.review"), (reopen) => reopen({ draftBill: newBill, ...(isSplit ? { editing, draftGroup: txs } : { editing: previous?.[0] ?? null, draft: txs[0] }) })),
    });
    const what = isSplit ? `${f.money(base.amount)} · ${t("split.nParts", { n: txs.length })}` : `${f.money(txs[0].amount)} · ${txs[0].category}`;
    toast.success(previous ? t("exp.updated") : t("exp.saved"), {
      description: newBill ? `${what} · ${t("form.bill.added")}` : what,
      action: {
        label: t("common.undo"),
        onClick: () => mutate.mutate(newBill ? [change.undo, { op: "deleteSubscription", id: newBill.id }] : change.undo),
      },
    });
    return isSplit ? txs[0].group : txs[0].id;
  };

  const save = async (another: boolean) => {
    // what its row in the list goes by
    let saved: string | null;
    if (inMode) {
      saved = moneyIn.save();
      if (!saved) return;
    } else {
      const value = checked();
      if (value === null) return;
      // only a receipt takes a moment
      if (receipt.receipt) setSaving(true);
      const receiptUrl = (await receipt.upload(`${form.date} ${form.merchant || form.description || "receipt"}`.trim())) ?? form.receiptUrl;
      const now = new Date().toISOString();
      const base: Transaction = {
        id: editing?.id ?? draft?.id ?? uid("t"),
        date,
        category: form.category,
        subcategory: form.subcategory,
        description: form.description.trim(),
        amount: round2(form.refund ? -value : value),
        payment: form.payment,
        // installments are; anything else gets its own (`typeOf`)
        type: "variable",
        priority: form.priority,
        merchant: form.merchant.trim(),
        recurring: form.recurring,
        notes: form.notes.trim(),
        receiptUrl,
        createdAt: loaded?.[0].createdAt || editing?.createdAt || draft?.createdAt || now,
        updatedAt: now,
        group: "",
        billId: "",
        prices: keptPrices(form.prices),
      };
      saved = canInstall && installments.on ? saveInstallments(base) : saveExpense(base, value);
      setSaving(false);
    }
    if (another) return onAnother(inMode);
    // something new: its ticket goes to the list
    if (!editing && !editingIn) tearTicket(saved);
    onClose();
  };
  const onSave = useSettled(strip, save);

  const remove = async () => {
    if (inMode) {
      if (!(await moneyIn.remove())) return;
      shredTicket();
      onClose();
      return;
    }
    if (!editing) return;
    const what = loaded ? `${f.money(round2(sum(loaded, (x) => x.amount)))} · ${t("split.nParts", { n: loaded.length })}` : `${f.money(editing.amount)} · ${editing.description || editing.category}`;
    if (!(await ask({ icon: Trash2, title: t("form.deleteConfirm"), detail: what, action: t("common.delete") }))) return;
    const [change, undo]: [Mutation, Mutation] = loaded
      ? [{ op: "deleteTransactionGroup", group: loaded[0].group }, { op: "saveTransactionGroup", group: loaded[0].group, txs: loaded }]
      : [{ op: "deleteTransaction", id: editing.id }, { op: "addTransaction", tx: editing }];
    mutate.mutate(change);
    toast(t("exp.deleted"), {
      description: what,
      action: {
        label: t("common.undo"),
        onClick: () => {
          mutate.mutate(undo);
          unshredTicket(loaded ? loaded[0].group : editing.id);
        },
      },
    });
    shredTicket();
    onClose();
  };

  // ---- how it looks ----
  // what's being entered, picked at the top: only for something new (an expense and money in are two lists)
  const canPickKind = !editing && !editingIn;
  const title = editingIn ? t("in.editTitle") : inMode ? t("in.newTitle") : editing ? t("form.editTitle") : form.refund ? t("form.refundTitle") : t("form.newTitle");
  const isEdit = !!(inMode ? editingIn : editing);
  const actions: EntryActions = { onSave: () => onSave(false), onRemove: isEdit ? remove : undefined, saving, disabled: saving || receipt.reading, green: inMode };
  // on the stub (phones: the bottom of the screen)
  const stubActions = wide && <StubActions {...actions} second={{ label: t("form.saveAndNew"), onClick: () => onSave(true) }} />;

  /** Beside a field: the AI filled it in, or wasn't sure */
  const flag = (field: keyof FormState) =>
    uncertain.has(field) ? <AlertTriangle data-read className="h-3 w-3 text-warn" /> : aiFields.has(field) ? <span data-read className="rounded bg-gold-soft px-1.5 text-[10px] font-semibold leading-4 text-gold-bright">{t("form.receipt.aiTag")}</span> : null;

  // a new one starts on a blank place, so nothing is saved under a category nobody picked
  const [blank] = useState(() => !form.category);
  const items: PickItem[] = [
    ...(swipe && (blank || split.parts) ? [{ value: "", name: t("form.requiredCategory"), icon: "", color: NO_TINT }] : []),
    ...categories.map((c) => ({ value: c.name, name: c.name, icon: c.icon, color: c.color })),
  ];
  const picker = {
    items,
    value: picked.category,
    onPick: part ? (category: string) => category !== part.category && split.change(part.key, { category, subcategory: "" }) : pickCategory,
    label: t("form.category"),
    invalid: !!errors.category || (!!part && split.missing.has(part.key)),
  };

  const extras: Extra[] = [
    // the stub has its own place for it
    ...(wide ? [] : [{ key: "receipt", label: t("form.x.receipt"), icon: <Camera strokeWidth={1.8} />, on: !!receipt.receipt || !!form.receiptUrl, onToggle: () => fileInput.current?.click() }]),
    { key: "note", label: t("form.x.note"), icon: <StickyNote strokeWidth={1.8} />, on: noting || !!form.notes.trim(), onToggle: () => setNoting((n) => !n) },
    // a plan's payment stays one expense: split, it would count twice towards the plan
    ...(linkedPlan ? [] : [{ key: "split", label: t("split.start"), icon: <Split strokeWidth={1.8} />, on: !!split.parts, onToggle: split.parts ? () => split.merge() : startSplit }]),
    ...(editing || loaded
      ? []
      : [
          {
            key: "installments",
            label: t("form.x.installments"),
            icon: <CalendarRange strokeWidth={1.8} />,
            on: canInstall && installments.on,
            disabled: !canInstall,
            onToggle: () => {
              setInstallments((i) => ({ ...i, on: !i.on }));
              // installments aren't a recurring bill
              if (!installments.on && form.recurring) set({ recurring: false });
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
        if (!form.recurring) setInstallments((i) => ({ ...i, on: false }));
        set({ recurring: !form.recurring });
      },
    },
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

  const receiptCard = (receipt.receipt || form.receiptUrl) && (
    <ReceiptCard receipt={receipt.receipt} reading={receipt.reading} note={receipt.note} existingUrl={form.receiptUrl} keep={receipt.keep} onRemove={receipt.remove} onLeave={onClose} />
  );

  return (
    <EntrySheet
      wide={wide}
      open={open}
      onClose={onClose}
      title={title}
      header={canPickKind ? <EntrySwitch value={inMode ? "in" : "expense"} onChange={(k) => setInMode(k === "in")} /> : <p className="text-center text-[17px] font-semibold tracking-tight text-ink">{title}</p>}
      actions={actions}
    >
      {inMode ? (
        <div key="in">
          <MoneyInTicket
            ds={ds}
            value={moneyIn.value}
            onChange={moneyIn.change}
            editingId={moneyIn.id}
            error={moneyIn.error}
            amountRef={moneyIn.amountRef}
            wide={wide}
            swipe={swipe}
            strip={strip}
            actions={stubActions}
            autoFocus={!editingIn}
          />
        </div>
      ) : (
        <div key="expense" ref={top} data-entry style={{ ["--entry-tint" as string]: currentCat?.color ?? NO_TINT }}>
          {!wide && (
            <Collapse show={!!receiptCard}>
              <div className="pb-3">{receiptCard}</div>
            </Collapse>
          )}
          {swipe ? (
            <div className="-mx-5">
              {/* a split's strip starts anew, with a blank place for a part that has no category yet */}
              <PickStrip key={split.parts ? "split" : "one"} ref={strip} {...picker} />
            </div>
          ) : (
            <PickRow {...picker} moreLabel={{ more: t("form.more"), all: t("form.allCategories") }} />
          )}
          <Ticket
            wide={wide}
            over={part && split.parts && t("split.partOf", { n: split.parts.indexOf(part) + 1, total: split.parts.length })}
            name={picked.category || t("form.requiredCategory")}
            unnamed={!picked.category}
            mark={!split.parts && flag("category")}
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
              split.parts ? (
                <div data-field className={cn("flex items-center gap-3 rounded-xl", !wide && "justify-center")}>
                  <AmountField
                    ref={amountRef}
                    id="amount"
                    aria-label={t("form.amount")}
                    // the total its parts are kept to, or what they add up to
                    value={split.shownTotal}
                    readOnly={!split.canTypeTotal}
                    onChange={(v) => {
                      split.changeTotal(v);
                      setErrors((e) => ({ ...e, amount: undefined }));
                    }}
                    size={wide ? "4.5rem" : "3.25rem"}
                    invalid={!!errors.amount}
                    className={cn(form.refund && "text-good")}
                  />
                </div>
              ) : (
                <SumAmount
                  ref={amountRef}
                  id="amount"
                  value={form.amount}
                  prices={form.prices}
                  onChange={(to) => {
                    set(to);
                    setErrors((e) => ({ ...e, amount: undefined }));
                  }}
                  item={{ value: form.category, name: form.category || t("form.amount"), icon: currentCat?.icon ?? "", color: currentCat?.color ?? GOLD }}
                  wide={wide}
                  phone={swipe}
                  size={wide ? "5.75rem" : "3.25rem"}
                  invalid={!!errors.amount}
                  className={cn(form.refund && "text-good")}
                  autoFocus={!initialFile && !editing}
                  flag={flag("amount")}
                />
              )
            }
            chips={
              <SubcategoryChips
                key={part ? `${part.key} ${part.category}` : form.category}
                names={currentCat?.subcategories}
                value={picked.subcategory}
                onChange={(subcategory) => (part ? split.change(part.key, { subcategory }) : set({ subcategory }))}
                hint={!split.parts && flag("subcategory")}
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
              split.parts &&
              part && (
                <SplitParts
                  wide={wide}
                  phone={swipe}
                  parts={split.parts}
                  active={part.key}
                  rest={split.total?.key ?? null}
                  looks={looks}
                  items={items}
                  missing={split.missing}
                  priorityOf={priorityOf}
                  onActive={split.activate}
                  onChange={split.change}
                  onPrices={split.changePrices}
                  onPlace={split.place}
                  onRemove={split.remove}
                  onAdd={split.add}
                  onMerge={() => split.merge()}
                />
              )
            }
            // split on a computer, where goes in with the facts: its parts need the height
            words={
              split.parts && wide ? null : (
                <>
                  {where}
                  {/* split, each part says what it was */}
                  {!split.parts && <TextField wide={wide} title={t("form.what")} hint={flag("description")} value={form.description} placeholder={t("form.descriptionPh")} onChange={(e) => set({ description: e.target.value })} maxLength={200} />}
                </>
              )
            }
            factsClassName={split.parts && wide ? "grid-cols-[1.25fr_1fr_1fr_1fr]" : undefined}
            facts={
              <>
                {split.parts && wide && where}
                <DateField wide={wide} phone={swipe} title={t("form.when")} hint={flag("date")} value={form.date} max={todayISO()} onChange={(date) => set({ date })} />
                <SelectField
                  wide={wide}
                  title={t("form.paidWith")}
                  hint={flag("payment")}
                  value={form.payment}
                  onChange={(payment) => set({ payment })}
                  options={paymentOptions(ds.settings, form.payment, wide)}
                />
                {/* split, it's for all of them at once: each has its own, beside its name */}
                <SelectField
                  wide={wide}
                  title={t("form.priority")}
                  hint={flag("priority")}
                  value={priorities.length === 1 ? priorities[0] : ""}
                  several={{ label: t("split.mixed"), icon: <PriorityDots priorities={priorities} /> }}
                  onChange={(v) => {
                    set({ priority: v as Priority });
                    split.changePriorities(v as Priority);
                  }}
                  options={priorityOptions(t)}
                />
              </>
            }
            extras={<Extras wide={wide} items={extras} />}
            receipt={
              wide && (
                <div className="space-y-2.5">
                  {receiptCard}
                  {!receipt.receipt && <AddReceipt dragging={receipt.dragging} onPick={() => fileInput.current?.click()} />}
                </div>
              )
            }
            actions={stubActions}
            details={
              <>
                <Detail wide={wide} show={noting} title={t("form.notes")}>
                  <Textarea value={form.notes} aria-label={t("form.notes")} placeholder={t("form.notesPh")} onChange={(e) => set({ notes: e.target.value })} maxLength={1000} />
                </Detail>
                <Detail wide={wide} show={canInstall && installments.on} title={t("plans.inst.toggle")}>
                  <InstallmentsFields ds={ds} value={installments} onChange={setInstallments} amount={parseAmount(form.amount)} date={date} />
                </Detail>
                <Detail wide={wide} show={form.recurring || !!linkedPlan} title={t("form.recurring")}>
                  {linkedPlan ? (
                    <p className="text-xs leading-relaxed text-ink-3">{t("form.planLink", { name: linkedPlan.name })}</p>
                  ) : (
                    <WhichBill
                      ds={ds}
                      bills={bills}
                      value={bill}
                      onPick={pickBill}
                      cycle={billCycle}
                      onCycle={setBillCycle}
                      added={bill === NEW_BILL ? newBillFrom(0) : null}
                    />
                  )}
                </Detail>
                <Detail wide={wide} show={form.refund} title={split.parts ? t("exp.refund") : undefined}>
                  {split.parts ? (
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
              if (e.target.files?.[0]) void receipt.attach(e.target.files[0]);
              // the same file can be picked again
              e.target.value = "";
            }}
          />
        </div>
      )}
    </EntrySheet>
  );
}

/** A recurring expense is one of the Budget page's recurring expenses, or becomes one: which of them this pays */
function WhichBill({ ds, bills, value, onPick, cycle, onCycle, added }: {
  ds: Dataset;
  bills: Subscription[];
  /** a bill's id, NEW_BILL or NO_BILL */
  value: string;
  onPick: (value: string) => void;
  cycle: Cycle;
  onCycle: (cycle: Cycle) => void;
  /** the one it would add */
  added: Subscription | null;
}) {
  const { t, f } = useI18n();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t("form.bill.label")} className={cn(value !== NEW_BILL && "sm:col-span-2")}>
        <Select
          value={value}
          onChange={onPick}
          label={t("form.bill.label")}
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
      {value === NEW_BILL && (
        <Field label={t("budget.subs.cycle")}>
          <Select value={cycle} onChange={onCycle} label={t("budget.subs.cycle")} options={CYCLES.map((c) => ({ value: c, label: t(`cycle.${c}`) }))} />
        </Field>
      )}
      {added?.name && (
        <p className="text-xs text-ink-3 sm:col-span-2">
          {added.billingDay ? t("form.bill.newHint", { name: added.name, day: added.billingDay }) : t("form.bill.newHintNext", { name: added.name, date: f.dateShort(added.nextCharge) })}
        </p>
      )}
    </div>
  );
}

// the icon spot of the "new" / "none" options, the size of a small CategoryIcon
const optionBox = "grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line bg-surface-3 text-ink-3";
