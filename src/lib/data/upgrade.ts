/**
 * Brings a dataset saved by an older version up to the current shape. Data reaches the app from
 * places a deploy doesn't update — this browser's cached copy of the sheet, the demo copy — so
 * every field added since must get a value before any code reads it.
 *
 * RECORD has every field of every record, with the value it takes when missing. It's typed against
 * the interfaces in types.ts, so a new field doesn't compile until it's given one here.
 */
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import { defaultSettings, guessKind, withPriorities, type LegacySubscription } from "../defaults";
import type { Dataset } from "../types";
import { currencyCode, dateFromText, ISO_DATE } from "../utils";
import { unpacked } from "./cache-text";

type Collection = { [K in keyof Dataset]: Dataset[K] extends readonly unknown[] ? K : never }[keyof Dataset];
type Records = { [K in Collection]: Dataset[K][number] };

export const RECORD: Records = {
  transactions: {
    id: "", date: "", category: "", subcategory: "", description: "", amount: 0, payment: "", type: "variable", priority: "important",
    merchant: "", recurring: false, notes: "", receiptUrl: "", createdAt: "", updatedAt: "", group: "", billId: "", prices: [],
  },
  categories: { name: "", color: "#6b6a72", icon: "Package", order: 0, subcategories: [], archived: false, formerly: [], subsFormerly: {} },
  budgets: { month: "default", category: "", amount: 0 },
  incomes: { month: "default", gross: 0, net: 0, note: "" },
  subscriptions: {
    id: "", name: "", category: "", amount: 0, cycle: "monthly", billingDay: null, payment: "", status: "active", trialEnd: "", priority: "important",
    notes: "", nextCharge: "", kind: "bill", subcategory: "", merchant: "", varies: false,
  },
  accounts: { id: "", name: "", institution: "", type: "other", color: "#6b6a72", archived: false, notes: "", depreciation: 0, hadBefore: false },
  balances: { accountId: "", date: "", balance: 0 },
  goals: {
    id: "", name: "", icon: "Target", color: "#d9b45f", target: 0, targetDate: "", accountIds: [], saved: 0, monthlyContribution: 0,
    annualReturn: 0, status: "active", order: 0, notes: "", createdAt: "", startMonth: "", afterGoalId: "", pausedMonths: [],
  },
  plans: {
    id: "", kind: "other", name: "", category: "", subcategory: "", merchant: "", payment: "", price: 0, downPayment: 0, rate: 0, count: 1,
    amortization: "price", firstDate: "", extras: [], prepayments: [], rateChanges: [], accountId: "", countAsDebt: true, status: "active", notes: "", createdAt: "", endedOn: "",
  },
  moneyIn: { id: "", date: "", amount: 0, kind: "other", from: "", description: "", notes: "", createdAt: "", updatedAt: "", goes: [], prices: [] },
};

const COLLECTIONS = Object.keys(RECORD) as Collection[];

/** `value` with the fields it's missing taken from `defaults` — the same object when it has them all. */
function fill<T extends object>(defaults: T, value: Partial<T>): T {
  let out: T | null = null;
  for (const k in defaults) {
    if (value[k] !== undefined) continue;
    out ??= { ...value } as T;
    const d = defaults[k];
    out[k] = (Array.isArray(d) ? [...d] : d) as T[typeof k];
  }
  return out ?? (value as T);
}

/** The ones with a day there is. Nothing can be said about one without, and wording its date would crash the page. */
const withDays = <T extends { date: string }>(list: T[]): T[] =>
  list.flatMap((x) => {
    const date = ISO_DATE.test(x.date) ? x.date : dateFromText(x.date);
    return date ? [date === x.date ? x : { ...x, date }] : [];
  });

export function upgradeDataset(stored: Dataset): Dataset {
  const ds = stored as Partial<Dataset>;
  const out = { ...stored };
  // records from before bills and subscriptions were told apart: guessed from the category; from before
  // they had a priority: what their payments were logged as
  const kinded = ((ds.subscriptions ?? []) as LegacySubscription[]).map((s) => (s.kind ? s : { ...s, kind: guessKind(s.category ?? "") }));
  const subs = withPriorities(kinded, ds.transactions ?? []);
  for (const k of COLLECTIONS) {
    const list = (k === "subscriptions" ? subs : (ds[k] ?? [])) as Partial<Records[typeof k]>[];
    (out as Record<Collection, unknown[]>)[k] = list.map((r) => fill(RECORD[k], r));
  }
  // copied from a sheet with a date typed by hand, before those were read (see `date` in sheet-schema.ts)
  out.transactions = withDays(out.transactions);
  out.moneyIn = withDays(out.moneyIn);
  const settings = defaultSettings(ds.settings?.locale ?? "en");
  // settings the app has since dropped (the monthly savings goal) go
  const kept = Object.fromEntries(Object.entries(ds.settings ?? {}).filter(([k]) => k in settings));
  out.settings = fill(settings, kept);
  out.settings.currency = currencyCode(out.settings.currency) || settings.currency;
  return out;
}

/**
 * This browser's cached copy of the sheet (see providers.tsx), saved by whichever version ran last, brought up
 * to this one's shape. `over` puts the changes still waiting to be sent on top: the copy is saved a moment
 * after a change, so an app closed right away has them only in the outbox.
 */
export function restoreCache(cached: string, over: (ds: Dataset, user: string) => Dataset = (ds) => ds): PersistedClient {
  const client = JSON.parse(cached) as PersistedClient;
  for (const q of client.clientState.queries) {
    // a refresh that failed last time says nothing about this one
    if (q.state.status === "error") q.state = { ...q.state, status: "success", error: null, fetchFailureCount: 0, fetchFailureReason: null };
    if (q.queryKey[0] === "dataset" && q.state.data) q.state.data = over(upgradeDataset(unpacked(q.state.data)), String(q.queryKey[2]));
  }
  return client;
}
