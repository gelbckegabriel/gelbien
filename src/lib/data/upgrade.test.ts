import { describe, expect, it } from "vitest";
import { defaultSettings } from "../defaults";
import type { Dataset } from "../types";
import { datasetSchema } from "../validation";
import { summarizeMonth } from "../finance";
import { buildDemoDataset } from "../demo";
import { toCacheText } from "./cache-text";
import { createOutbox } from "./outbox";
import { RECORD, restoreCache, upgradeDataset } from "./upgrade";

// A dataset as the first release stored it: before split purchases, bill links, recurring kinds /
// subcategories / merchants, accounts, balances and goals. Frozen — never add fields here: every field
// added since must still load from it (this browser's cached copy) and restore from it (a backup).
const FIRST_RELEASE = {
  transactions: [
    {
      id: "t1", date: "2026-08-03", category: "Groceries", subcategory: "Supermarket", description: "Weekly groceries", amount: 120.5, payment: "Debit",
      type: "variable", priority: "essential", merchant: "Superstore", recurring: false, notes: "", receiptUrl: "", createdAt: "2026-08-03T10:00:00Z", updatedAt: "2026-08-03T10:00:00Z",
    },
  ],
  categories: [{ name: "Groceries", color: "#2fb37a", icon: "ShoppingCart", order: 0, subcategories: ["Supermarket"], archived: false }],
  budgets: [{ month: "default", category: "Groceries", amount: 600 }],
  incomes: [{ month: "default", gross: 6000, net: 4800, note: "" }],
  subscriptions: [{ id: "s1", name: "Netflix", category: "Subscriptions", amount: 18.99, cycle: "monthly", billingDay: 18, payment: "Credit", status: "active", trialEnd: "", worthIt: "maybe", notes: "" }],
  settings: { currency: "CAD", locale: "en", reserve: 0, savingsGoal: 500, paymentMethods: ["Credit", "Debit"], warnAt: 0.8 },
  meta: { source: "google", syncedAt: "2026-08-03T10:00:00Z" },
};

const stored = () => structuredClone(FIRST_RELEASE) as unknown as Dataset;
const keys = (o: object) => Object.keys(o).sort();

describe("upgradeDataset", () => {
  it("gives every record of a first-release dataset every field added since", () => {
    const ds = upgradeDataset(stored());
    for (const k of Object.keys(RECORD) as (keyof typeof RECORD)[]) {
      for (const r of ds[k]) expect(keys(r), k).toEqual(keys(RECORD[k]));
    }
    expect(keys(ds.settings)).toEqual(keys(defaultSettings("en")));
    expect(ds).toMatchObject({ accounts: [], balances: [], goals: [], settings: { paymentStyles: {}, checkInDay: 1, currency: "CAD" } });
    expect(ds.transactions[0]).toMatchObject({ amount: 120.5, merchant: "Superstore", group: "", billId: "", prices: [] });
    // a recurring payment from before bills and subscriptions were told apart: guessed from its category
    expect(ds.subscriptions[0]).toMatchObject({ name: "Netflix", kind: "subscription", subcategory: "", merchant: "", nextCharge: "" });
    // its "worth it?" rating (maybe) became a priority: nothing logged for it, a subscription is important
    expect(ds.subscriptions[0].priority).toBe("important");
  });

  it("restores the same first-release data from a backup", () => {
    const upgraded: Partial<Dataset> = upgradeDataset(stored());
    delete upgraded.meta;
    expect(datasetSchema.parse(stored())).toEqual(upgraded);
  });

  it("leaves records that are already up to date as they are", () => {
    const ds = upgradeDataset(stored());
    const again = upgradeDataset(ds);
    expect(again.transactions[0]).toBe(ds.transactions[0]);
    expect(again.subscriptions[0]).toBe(ds.subscriptions[0]);
  });
});

describe("dates typed by hand in the sheet", () => {
  const typed = (date: string) => ({ ...stored(), transactions: [{ ...stored().transactions[0], date }] });

  it("are read in a copy from before they were, and one that can't be is left out: it would crash the page", () => {
    expect(upgradeDataset(typed("31/12/2026")).transactions[0].date).toBe("2026-12-31");
    expect(upgradeDataset(typed("last Friday")).transactions).toEqual([]);
  });

  it("don't keep a backup from being restored", () => {
    expect(datasetSchema.parse(typed("31/12/2026")).transactions[0].date).toBe("2026-12-31");
    expect(datasetSchema.safeParse(typed("last Friday")).success).toBe(false);
  });
});

describe("restoreCache", () => {
  it("upgrades the sheet this browser cached under an older version, before anything reads it", () => {
    const session = { user: { email: "me@example.com" } };
    const cached = JSON.stringify({
      timestamp: 1,
      buster: "v5",
      clientState: {
        mutations: [],
        queries: [
          { queryKey: ["dataset", "google", "user-1"], queryHash: "d", state: { data: FIRST_RELEASE, status: "success" } },
          { queryKey: ["session"], queryHash: "s", state: { data: session, status: "success" } },
        ],
      },
    });
    const [dataset, other] = restoreCache(cached).clientState.queries.map((q) => q.state.data);
    expect((dataset as Dataset).subscriptions[0]).toMatchObject({ merchant: "", kind: "subscription" });
    expect(other).toEqual(session);
  });
  it("opens with what was read before a refresh that failed (no signal)", () => {
    const state = { data: FIRST_RELEASE, status: "error", error: {}, fetchFailureCount: 2, fetchFailureReason: {} };
    const [q] = restoreCache(JSON.stringify({ clientState: { queries: [{ queryKey: ["dataset", "google", "user-1"], state }] } })).clientState.queries;
    expect(q.state).toMatchObject({ status: "success", error: null, fetchFailureCount: 0 });
    expect((q.state.data as Dataset).transactions).toHaveLength(1);
  });

  it("puts the changes still waiting to be sent on top of the copy", () => {
    const cached = JSON.stringify({ clientState: { queries: [{ queryKey: ["dataset", "google", "user-1"], state: { data: FIRST_RELEASE } }] } });
    const over = (ds: Dataset, user: string) => ({ ...ds, transactions: user === "user-1" ? [] : ds.transactions });
    const [q] = restoreCache(cached, over).clientState.queries;
    expect((q.state.data as Dataset).transactions).toEqual([]);
  });

  it("brings changes up to date that have been waiting since before an update", () => {
    const user = "user-1";
    const old = <T extends object>(record: T, ...added: (keyof T)[]) => Object.fromEntries(Object.entries(record).filter(([k]) => !added.includes(k as keyof T)));
    const waiting = [
      { op: "upsertMoneyIn", entry: old({ ...RECORD.moneyIn, id: "in", date: "2026-08-20", amount: 50 }, "goes") },
      { op: "addTransaction", tx: old({ ...RECORD.transactions, id: "t2", date: "2026-08-20", category: "Groceries", amount: 5 }, "prices", "group", "billId") },
      // goes through the money in there is, the one above included
      { op: "saveCategories", categories: [{ ...FIRST_RELEASE.categories[0], name: "Food" }], renames: [{ from: "Groceries", to: "Food" }] },
    ];
    const kept = JSON.stringify([{ id: "w", user, ms: waiting }]);
    const nothing = () => undefined;
    const box = createOutbox({ storage: () => ({ getItem: () => kept, setItem: nothing, removeItem: nothing }), send: async () => ({ syncedAt: "", done: 1 }), alone: (fn) => fn(), onHeld: nothing, onSent: nothing, onRefused: nothing });
    const cached = JSON.stringify({ clientState: { queries: [{ queryKey: ["dataset", "google", user], state: { data: FIRST_RELEASE } }] } });
    const ds = restoreCache(cached, box.over).clientState.queries[0].state.data as Dataset;
    expect(ds.moneyIn).toEqual([{ ...RECORD.moneyIn, id: "in", date: "2026-08-20", amount: 50, goes: [] }]);
    expect(ds.transactions.map((t) => [t.id, t.category, t.prices])).toEqual([["t2", "Food", []], ["t1", "Food", []]]);
    expect(summarizeMonth(ds, "2026-08", "2026-08-21").total).toBe(125.5);
  });
});

describe("this browser's copy, as it's written down", () => {
  const client = (data: unknown) => ({ timestamp: 1, buster: "v5", clientState: { mutations: [], queries: [{ queryKey: ["session"], state: { status: "success", data: { user: { sub: "u1" } } } }, { queryKey: ["dataset", "google", "u1"], state: { status: "success", data } }] } }) as never;
  const demo = buildDemoDataset("en", "2026-12-21");
  const ds: Dataset = { ...demo, transactions: [{ ...demo.transactions[0], description: "Café — 日本 😀 \\u0041", prices: [1, 2.5] }, ...demo.transactions.slice(1)] };

  it("comes back exactly as it was", () => {
    const back = restoreCache(toCacheText(client(ds)));
    expect(back.clientState.queries[1].state.data).toEqual(ds);
    expect(back.clientState.queries[0].state.data).toEqual({ user: { sub: "u1" } });
  });

  it("takes half the room, and never the two bytes a letter that one long dash costs the whole text", () => {
    const text = toCacheText(client(ds));
    expect([...text].every((c) => c.charCodeAt(0) < 256)).toBe(true);
    const each = (n: number) => toCacheText(client({ ...ds, transactions: Array.from({ length: n }, (_, i) => demo.transactions[i % demo.transactions.length]) })).length;
    expect((each(2_000) - each(1_000)) / 1_000).toBeLessThan(230);
  });

  it("is still read when it's from before it was written like this", () => {
    expect(restoreCache(JSON.stringify(client(ds))).clientState.queries[1].state.data).toEqual(ds);
  });
});
