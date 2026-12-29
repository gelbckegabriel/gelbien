"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { BillCharge } from "./bills";
import type { EntryPrefill } from "./entry-link";
import { isYear, type ExpenseScope } from "./expense-list";
import type { MoneyIn, Subscription, Transaction } from "./types";
import { currentMonth } from "./utils";

interface ExpenseDialogState {
  open: boolean;
  editing: Transaction | null;
  /** A receipt handed over from a global paste/drop */
  file: File | null;
  /** What the user typed last time, when that save failed — prefills the form */
  draft: Transaction | null;
  /** Same, for a split purchase (all its parts) */
  draftGroup: Transaction[] | null;
  /** the recurring expense it was adding, from a save that failed */
  draftBill: Subscription | null;
  /** Money in being edited (the sheet opens on "Money in") */
  editingIn: MoneyIn | null;
  /** Money in typed last time, when that save failed */
  draftIn: MoneyIn | null;
  /** a new entry that starts on "Money in" */
  startIn: boolean;
  /** what a link knew about a new entry (entry-link.ts) */
  prefill: EntryPrefill | null;
  /** bump to re-initialize the form when reopened */
  nonce: number;
}

export type TranslateView = "quick" | "list";

interface UiState {
  month: string;
  setMonth: (m: string) => void;
  demo: boolean;
  setDemo: (on: boolean) => void;
  expense: ExpenseDialogState;
  openExpense: (opts?: {
    editing?: Transaction | null;
    file?: File | null;
    draft?: Transaction | null;
    draftGroup?: Transaction[] | null;
    draftBill?: Subscription | null;
    editingIn?: MoneyIn | null;
    draftIn?: MoneyIn | null;
    startIn?: boolean;
    prefill?: EntryPrefill | null;
  }) => void;
  closeExpense: () => void;
  subscription: { open: boolean; editing: Subscription | null; nonce: number };
  openSubscription: (editing?: Subscription | null) => void;
  closeSubscription: () => void;
  /** Bills about to be logged, some with an amount to ask for first (usePayBills) */
  billAmounts: { open: boolean; charges: BillCharge[]; paidOn?: string; nonce: number };
  askBillAmounts: (charges: BillCharge[], paidOn?: string) => void;
  closeBillAmounts: () => void;
  /** Translating the names of the categories (translate/review.tsx): the quick question ("Review", after the language changes) or the whole list */
  translate: { open: boolean; view: TranslateView; nonce: number };
  openTranslate: (view: TranslateView) => void;
  closeTranslate: () => void;
  /** Month-end review sheet */
  review: { open: boolean; month: string };
  openReview: (month: string) => void;
  closeReview: () => void;
  /** The welcome tour (welcome-tour.tsx) */
  tour: { open: boolean; step: number };
  openTour: () => void;
  setTourStep: (step: number) => void;
  closeTour: () => void;
  /** A tab tapped again while its page is on screen: pages that have a way back to their start take it */
  again: { href: string; n: number };
  tapAgain: (href: string) => void;
  /** View choices that stick in this browser, by control (useView): a list's order, a chart shown as a table… */
  views: Record<string, string>;
  setView: (key: string, value: string) => void;
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      month: currentMonth(),
      setMonth: (month) => set({ month }),
      demo: false,
      setDemo: (demo) => set({ demo }),
      expense: { open: false, editing: null, file: null, draft: null, draftGroup: null, draftBill: null, editingIn: null, draftIn: null, startIn: false, prefill: null, nonce: 0 },
      openExpense: (opts) =>
        set((s) => ({
          expense: {
            open: true,
            editing: opts?.editing ?? null,
            file: opts?.file ?? null,
            draft: opts?.draft ?? null,
            draftGroup: opts?.draftGroup ?? null,
            draftBill: opts?.draftBill ?? null,
            editingIn: opts?.editingIn ?? null,
            draftIn: opts?.draftIn ?? null,
            startIn: opts?.startIn ?? false,
            prefill: opts?.prefill ?? null,
            nonce: s.expense.nonce + 1,
          },
        })),
      closeExpense: () => set((s) => ({ expense: { ...s.expense, open: false, file: null, draft: null, draftGroup: null, draftBill: null, draftIn: null, prefill: null } })),
      subscription: { open: false, editing: null, nonce: 0 },
      openSubscription: (editing) => set((s) => ({ subscription: { open: true, editing: editing ?? null, nonce: s.subscription.nonce + 1 } })),
      closeSubscription: () => set((s) => ({ subscription: { ...s.subscription, open: false } })),
      billAmounts: { open: false, charges: [], nonce: 0 },
      askBillAmounts: (charges, paidOn) => set((s) => ({ billAmounts: { open: true, charges, paidOn, nonce: s.billAmounts.nonce + 1 } })),
      closeBillAmounts: () => set((s) => ({ billAmounts: { ...s.billAmounts, open: false } })),
      translate: { open: false, view: "quick", nonce: 0 },
      openTranslate: (view) => set((s) => ({ translate: { open: true, view, nonce: s.translate.nonce + 1 } })),
      closeTranslate: () => set((s) => ({ translate: { ...s.translate, open: false } })),
      review: { open: false, month: currentMonth() },
      openReview: (month) => set({ review: { open: true, month } }),
      closeReview: () => set((s) => ({ review: { ...s.review, open: false } })),
      tour: { open: false, step: 0 },
      openTour: () => set({ tour: { open: true, step: 0 } }),
      setTourStep: (step) => set((s) => ({ tour: { ...s.tour, step } })),
      closeTour: () => set((s) => ({ tour: { ...s.tour, open: false } })),
      again: { href: "", n: 0 },
      tapAgain: (href) => set((s) => ({ again: { href, n: s.again.n + 1 } })),
      views: {},
      setView: (key, value) => set((s) => ({ views: { ...s.views, [key]: value } })),
    }),
    {
      name: "gelbien.ui",
      partialize: (s) => ({ demo: s.demo, views: s.views }),
      // the budget limits' order was saved on its own before the other views
      merge: (saved, current) => {
        const { limitsOrder, views, ...rest } = (saved ?? {}) as Partial<UiState> & { limitsOrder?: string };
        return { ...current, ...rest, views: { ...(limitsOrder ? { "budget.limits": limitsOrder } : {}), ...views } };
      },
    },
  ),
);

/**
 * A view choice remembered in this browser — which way a list is sorted, whether a chart shows as a table.
 * `key` names the control; `fallback` holds until a choice is made (or when a saved one isn't among `allowed`).
 */
export function useView<T extends string>(key: string, fallback: T, allowed?: readonly T[]): [T, (value: T) => void] {
  const saved = useUi((s) => s.views[key]) as T | undefined;
  const setView = useUi((s) => s.setView);
  const value = saved !== undefined && (!allowed || allowed.includes(saved)) ? saved : fallback;
  return [value, (v: T) => setView(key, v)];
}

/** What the Expenses page lists: the month at the top, a whole year, or all time. The month picker sets it there. */
export function useExpenseScope(): [ExpenseScope, (scope: ExpenseScope) => void] {
  const [saved, setScope] = useView<string>("expenses.scope", "month");
  return [saved === "all" || isYear(saved) ? saved : "month", setScope];
}
