import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as callback } from "@/app/api/auth/callback/route";
import { GET as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as session } from "@/app/api/auth/session/route";
import { GET as readData, POST as writeData } from "@/app/api/data/route";
import { POST as writeReceipt } from "@/app/api/receipts/route";
import { POST as recoverSheet } from "@/app/api/sheet/route";
import { gunzip, gzip, jsonIn, jsonRequest, ZIPPED } from "@/lib/data/gzip";
import { applyMutationToDataset } from "@/lib/data/reducer";
import { buildDemoDataset } from "@/lib/demo";
import { extraPaymentLink } from "@/lib/plans";
import type { Dataset, Mutation } from "@/lib/types";
import { answer, fakeGoogle } from "./fake-google";

// The API as the browser uses it: the real routes, with Google and the cookies in memory.

vi.mock("server-only", () => ({}));
const cookies = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookies.has(name) ? { value: cookies.get(name) } : undefined),
    set: (name: string, value: string) => void cookies.set(name, value),
    delete: (name: string | { name: string }) => void cookies.delete(typeof name === "string" ? name : name.name),
  }),
}));

const ORIGIN = "http://localhost:3000";
let google: ReturnType<typeof fakeGoogle>;

beforeEach(() => {
  vi.stubEnv("GOOGLE_CLIENT_ID", "client");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
  vi.stubEnv("AUTH_SECRET", "a secret of at least 32 characters");
  vi.stubEnv("APP_URL", ORIGIN);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  cookies.clear();
  google = fakeGoogle();
  vi.stubGlobal("fetch", google.fetch);
});

/** Goes to Google and back. Returns where the user ends up. */
async function signIn({ returnTo = "/dashboard", state }: { returnTo?: string; state?: string } = {}) {
  const res = await login(new Request(`${ORIGIN}/api/auth/login?locale=en&returnTo=${encodeURIComponent(returnTo)}`));
  cookies.set("gelbien_oauth", /gelbien_oauth=([^;]+)/.exec(res.headers.get("set-cookie")!)![1]);
  const sent = new URL(res.headers.get("location")!).searchParams.get("state")!;
  const back = await callback(new Request(`${ORIGIN}/api/auth/callback?code=code&state=${state ?? sent}`));
  return back.headers.get("location")!.replace(ORIGIN, "");
}

const read = () => readData(new Request(`${ORIGIN}/api/data?locale=en`));
const send = (m: unknown, headers: Record<string, string> = {}) =>
  writeData(new Request(`${ORIGIN}/api/data?locale=en`, { method: "POST", headers: { "x-gelbien": "1", "x-gelbien-user": "u1", ...headers }, body: JSON.stringify(m) }));
const status = async (res: Response) => [res.status, ((await res.json()) as { code?: string }).code];

describe("signing in", () => {
  it("makes the spreadsheet the first time, and finds it again the next", async () => {
    expect(await signIn({ returnTo: "/budget?side=plan" })).toBe("/budget?side=plan");
    expect(google.books.size).toBe(1);
    const { user, spreadsheetId } = await (await session()).json();
    expect(user).toMatchObject({ sub: "u1", email: "ana@example.com" });

    await logout();
    expect((await (await session()).json()).user).toBeNull();
    await signIn();
    expect((await (await session()).json()).spreadsheetId).toBe(spreadsheetId);
    expect(google.books.size).toBe(1);
  });

  it("only comes back to the app, and only for the sign-in that was started", async () => {
    expect(await signIn({ returnTo: "https://evil.example" })).toBe("/dashboard");
    expect(await signIn({ returnTo: "//evil.example" })).toBe("/dashboard");
    expect(await signIn({ state: "someone else's" })).toBe("/login?error=generic");
  });

  it("says so when the Drive is full", async () => {
    google.answerWith((method, url) => (method === "POST" && url.includes("/drive/v3/files") ? answer({ error: { message: "full", errors: [{ reason: "storageQuotaExceeded" }] } }, 403) : null));
    expect(await signIn()).toBe("/login?error=storage");
  });
});

/** The demo, with a split purchase and an extra payment: something for every change to work on */
function everything(): Dataset {
  const ds = buildDemoDataset("en", "2026-12-21");
  const [first, ...rest] = ds.moneyIn;
  return {
    ...ds,
    transactions: [...ds.transactions, { ...ds.transactions[30], id: "extra", billId: extraPaymentLink("plan_car") }],
    moneyIn: [first, { ...rest[0], goes: [{ category: ds.categories[2].name, amount: 100 }, { category: "", amount: rest[0].amount - 100 }] }, ...rest.slice(1)],
  };
}

/** One of every change the app can make */
function everyChange(ds: Dataset): { [Op in Mutation["op"]]: Extract<Mutation, { op: Op }> } {
  const [tx, other] = ds.transactions.slice(20);
  const parts = ds.transactions.filter((t) => t.group === "demo_split");
  const [groceries, housing] = [ds.categories[2], ds.categories[0]];
  const { meta, ...data } = ds;
  void meta;
  // the lists go by when each was added, and the demo's were all added at noon
  const added = (minute: number) => ({ createdAt: `2026-12-21T20:0${minute}:00.000Z` });
  return {
    addTransaction: { op: "addTransaction", tx: { ...tx, ...added(0), id: "new", description: "=SUM(A1)", prices: [1, 2.5, -0.5] } },
    updateTransaction: { op: "updateTransaction", tx: { ...tx, amount: -12.5, notes: "back" } },
    deleteTransaction: { op: "deleteTransaction", id: tx.id },
    addTransactions: { op: "addTransactions", txs: [{ ...tx, ...added(0), id: "new1" }, { ...other, notes: "sent before" }] },
    deleteTransactions: { op: "deleteTransactions", ids: [tx.id, other.id, "gone already"] },
    saveTransactionGroup: { op: "saveTransactionGroup", group: "demo_split", txs: [{ ...parts[0], ...added(1), amount: 5 }, { ...parts[0], ...added(0), id: "part3" }] },
    deleteTransactionGroup: { op: "deleteTransactionGroup", group: "demo_split" },
    saveCategories: {
      op: "saveCategories",
      categories: ds.categories.map((c) => (c === groceries ? { ...c, name: "Food", subcategories: ["Shop", ...c.subcategories.slice(1)] } : c)),
      renames: [{ from: groceries.name, to: "Food" }],
      subRenames: [{ category: groceries.name, from: groceries.subcategories[0], to: "Shop" }],
    },
    saveBudget: { op: "saveBudget", month: "2026-12", lines: [{ month: "2026-12", category: housing.name, amount: 1800 }], income: { month: "2026-12", gross: 9000, net: 7000, note: "" } },
    upsertSubscription: { op: "upsertSubscription", sub: { ...ds.subscriptions[1], amount: 20.99 } },
    deleteSubscription: { op: "deleteSubscription", id: ds.subscriptions[1].id },
    saveSettings: { op: "saveSettings", settings: { ...ds.settings, warnAt: 0.7, paymentMethods: ["Visa"] }, paymentRenames: [{ from: ds.settings.paymentMethods[0], to: "Visa" }] },
    upsertAccount: { op: "upsertAccount", account: { ...ds.accounts[0], id: "acc_new" } },
    deleteAccount: { op: "deleteAccount", id: "acc_carloan" },
    orderAccounts: { op: "orderAccounts", ids: ds.accounts.map((a) => a.id).reverse() },
    saveBalances: { op: "saveBalances", balances: [{ ...ds.balances[0], balance: 1 }, { accountId: "acc_neo", date: "2026-12-21", balance: 2 }] },
    upsertGoal: { op: "upsertGoal", goal: { ...ds.goals[1], pausedMonths: [1, 7] } },
    deleteGoal: { op: "deleteGoal", id: ds.goals[1].id },
    upsertPlan: { op: "upsertPlan", plan: { ...ds.plans[0], rateChanges: [{ from: "2027-06", rate: 5.1, keep: "payment" }], extras: [{ from: "2027-01", amount: 50 }] } },
    deletePlan: { op: "deletePlan", id: ds.plans[1].id },
    upsertMoneyIn: { op: "upsertMoneyIn", entry: { ...ds.moneyIn[0], amount: 75, goes: [{ category: groceries.name, amount: 50 }, { category: "", amount: 25 }] } },
    deleteMoneyIn: { op: "deleteMoneyIn", id: ds.moneyIn[0].id },
    replaceAll: { op: "replaceAll", data: { ...data, goals: [] } },
  };
}

describe("every change", () => {
  const start = everything();
  /** What's compared: everything but when it was read */
  const content = ({ meta, ...data }: Dataset) => (void meta, data);

  it.each(Object.values(everyChange(start)).map((m) => [m.op, m] as const))("%s: the sheet ends up as the app shows it, sent once or twice", async (_, m) => {
    await signIn();
    await send({ op: "replaceAll", data: content(start) });
    const before = (await (await read()).json()) as Dataset;

    expect((await send(m)).status).toBe(200);
    const after = content(await (await read()).json());
    expect(after).toEqual(content(applyMutationToDataset(before, m)));
    // the answer to a save can get lost on the way back: it's sent again
    expect((await send(m)).status).toBe(200);
    expect(content(await (await read()).json())).toEqual(after);
    // and nothing's left in it of how it was done (sheet-mark.ts)
    expect([...google.named.values()].flat()).toEqual([]);
  });
});

describe("years of expenses", () => {
  const { meta, ...data } = everything();
  void meta;
  const many: Mutation = { op: "replaceAll", data: { ...data, transactions: Array.from({ length: 6_000 }, (_, i) => ({ ...data.transactions[i % data.transactions.length], id: `t${i}`, group: "", billId: "" })) } };

  it("go zipped both ways, far under what Vercel takes", async () => {
    await signIn();
    const { body, headers } = await jsonRequest(many);
    expect(headers[ZIPPED]).toBe("1");
    expect((body as Blob).size).toBeLessThan(JSON.stringify(many).length / 5);
    const url = `${ORIGIN}/api/data?locale=en`;
    expect((await writeData(new Request(url, { method: "POST", headers: { ...headers, "x-gelbien": "1", "x-gelbien-user": "u1" }, body }))).status).toBe(200);

    const asked = () => readData(new Request(url, { headers: { [ZIPPED]: "1" } }));
    expect((await (await asked()).blob()).size).toBeLessThan(1_000_000);
    const res = await asked();
    // Next takes it off, and the browser would be left with something it can't read
    expect(res.headers.get("content-encoding")).toBeNull();
    expect(((await jsonIn(res)) as Dataset).transactions).toHaveLength(6_000);
    // one that doesn't ask, from before this, gets it as it was
    expect(((await (await read()).json()) as Dataset).transactions).toHaveLength(6_000);
  });

  it("a small one goes as it is, and one that unzips into too much is turned away", async () => {
    expect((await jsonRequest({ op: "deleteGoal", id: "g" })).body).toBe('{"op":"deleteGoal","id":"g"}');
    expect(await gunzip(gzip("x".repeat(5_000)), 4_000)).toBeNull();
    expect(await gunzip(gzip("é — 日本"), 4_000)).toBe("é — 日本");
  });

  it("an answer that was cut short is no answer, never an empty one", async () => {
    const whole = await new Response(gzip(JSON.stringify(data))).arrayBuffer();
    const cut = (length: number, headers: HeadersInit) => jsonIn(new Response(whole.slice(0, length), { headers }));
    await expect(cut(whole.byteLength, { [ZIPPED]: "1" })).resolves.toMatchObject({ settings: data.settings });
    await expect(cut(whole.byteLength / 2, { [ZIPPED]: "1" })).rejects.toThrow();
    await expect(jsonIn(new Response("<html>Sign in to this Wi-Fi"))).rejects.toThrow();
  });
});

describe("renames that meet", () => {
  const start = everything();
  const used = (ds: Dataset, of: "category" | "payment") => {
    const by: Record<string, number> = {};
    for (const t of ds.transactions) by[t[of]] = (by[t[of]] ?? 0) + 1;
    return by;
  };
  /** The two first categories with expenses, and the two first payment methods */
  const [a, b] = start.categories.map((c) => c.name).filter((name) => used(start, "category")[name]);
  const [visa, debit] = Object.keys(used(start, "payment"));
  const called = (to: Record<string, string>) => (name: string) => to[name] ?? name;
  const categories = (to: Record<string, string>): Mutation => ({
    op: "saveCategories",
    categories: start.categories.map((c) => ({ ...c, name: called(to)(c.name) })),
    renames: Object.entries(to).map(([from, name]) => ({ from, to: name })),
  });
  const payments = (to: Record<string, string>): Mutation => ({
    op: "saveSettings",
    settings: { ...start.settings, paymentMethods: start.settings.paymentMethods.map(called(to)) },
    paymentRenames: Object.entries(to).map(([from, name]) => ({ from, to: name })),
  });

  it.each([
    ["a category takes the name of another that's renamed too", "category", categories({ [a]: b, [b]: "Third" }), { [b]: used(start, "category")[a], Third: used(start, "category")[b] }],
    ["two categories swap names", "category", categories({ [a]: b, [b]: a }), { [b]: used(start, "category")[a], [a]: used(start, "category")[b] }],
    ["the same with payment methods", "payment", payments({ [visa]: debit, [debit]: "Third" }), { [debit]: used(start, "payment")[visa], Third: used(start, "payment")[debit] }],
  ] as const)("%s: sent again, or laid over the sheet that has it, nothing gets mixed", async (_, of, m, expected) => {
    await signIn();
    await send({ op: "replaceAll", data: start });
    for (let sent = 0; sent < 2; sent++) {
      expect((await send(m)).status).toBe(200);
      const now = (await (await read()).json()) as Dataset;
      expect(used(now, of)).toMatchObject(expected);
      expect(used(applyMutationToDataset(now, m), of)).toEqual(used(now, of));
    }
  });
});

describe("changes that meet", () => {
  const some = everything().transactions.slice(0, 6).map((t, i) => ({ ...t, id: `r${i}`, description: `row ${i}`, group: "", billId: "" }));
  const left = async () => ((await (await read()).json()) as Dataset).transactions.map((t) => `${t.id}: ${t.description}`).sort();
  /** Google takes its time to write: long enough for anything else to get in between */
  const slowly = (isWrite: (method: string, url: string) => boolean) => {
    const real = google.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (isWrite(init?.method ?? "GET", decodeURIComponent(url))) await new Promise((resolve) => setTimeout(resolve, 30));
      return real(url, init);
    });
  };
  beforeEach(async () => {
    await signIn();
    await send({ op: "replaceAll", data: { ...everything(), transactions: some } });
  });

  it("an expense changed as another device deletes one above it is written over its own row", async () => {
    slowly((method) => method === "PUT");
    await Promise.all([send({ op: "updateTransaction", tx: { ...some[3], description: "changed" } }), send({ op: "deleteTransaction", id: "r1" })]);
    expect(await left()).toEqual(["r0: row 0", "r2: row 2", "r3: changed", "r4: row 4", "r5: row 5"]);
  });

  it("a save sent again while the first try is still going isn't added twice", async () => {
    slowly((_, url) => url.includes(":append"));
    const add = { op: "addTransaction", tx: { ...some[0], id: "new" } };
    await Promise.all([send(add), send(add)]);
    const { rows } = [...google.books.values()][0].get("Transactions")!;
    expect(rows.filter((r) => r[0] === "new")).toHaveLength(1);
  });

  it("one that fails doesn't hold up the next", async () => {
    google.answerWith((method) => (method === "PUT" ? answer({ error: { message: "down" } }, 503) : null));
    const [refused, deleted] = await Promise.all([send({ op: "updateTransaction", tx: some[3] }), send({ op: "deleteTransaction", id: "r1" })]);
    expect([refused.status, deleted.status]).toEqual([502, 200]);
  });

  it("one that's in the sheet twice (two servers, say) counts once, and both go when it's deleted", async () => {
    const { rows } = [...google.books.values()][0].get("Transactions")!;
    rows.push([...rows[2]]);
    expect(await left()).toHaveLength(6);
    await send({ op: "deleteTransaction", id: "r1" });
    expect(await left()).toEqual(["r0: row 0", "r2: row 2", "r3: row 3", "r4: row 4", "r5: row 5"]);
  });

  it("gives an id of its own to an expense, or a recurring payment, that got another's from an import", async () => {
    const twice = { ...some[0], id: "imp_20261201_0000" };
    const [bill] = everything().subscriptions;
    await send({
      op: "replaceAll",
      data: {
        ...everything(),
        transactions: [{ ...twice, description: "Milk", createdAt: "2026-12-01T10:00:00.000Z" }, { ...twice, description: "Bread", createdAt: "2026-12-05T10:00:00.000Z" }],
        subscriptions: [{ ...bill, id: "imp_sub_0", name: "Netflix" }, { ...bill, id: "imp_sub_0", name: "Spotify" }],
      },
    });
    // deleted from a page opened before they had one each: only the first of them goes, as it always did
    const { rows } = [...google.books.values()][0].get("Transactions")!;
    const both = rows.map((row) => [...row]);
    await send({ op: "deleteTransaction", id: twice.id });
    expect(rows.slice(1).map((row) => row[4]).filter(Boolean)).toEqual(["Bread"]);
    rows.splice(0, rows.length, ...both);

    const ds = (await (await read()).json()) as Dataset;
    expect(new Set(ds.transactions.map((t) => t.id)).size).toBe(2);
    expect(new Set(ds.subscriptions.map((s) => s.id)).size).toBe(2);
    // the sheet has them now: the right one goes
    await send({ op: "deleteTransaction", id: ds.transactions.find((t) => t.description === "Bread")!.id });
    const after = (await (await read()).json()) as Dataset;
    expect(after.transactions.map((t) => t.description)).toEqual(["Milk"]);
    expect(after.subscriptions.map((s) => s.name)).toEqual(["Netflix", "Spotify"]);
  });
});

describe("changes that meet on two servers", () => {
  const some = everything().transactions.slice(0, 6).map((t, i) => ({ ...t, id: `r${i}`, description: `row ${i}`, group: "", billId: "" }));
  const left = async () => ((await (await read()).json()) as Dataset).transactions.map((t) => `${t.id}: ${t.description}`).sort();
  const changed: Mutation = { op: "updateTransaction", tx: { ...some[3], description: "changed" } };
  const id = () => [...google.books.keys()][0];
  /** Another server: the same code, with nothing in common but the spreadsheet */
  const another = async () => {
    vi.resetModules();
    const { POST } = await import("@/app/api/data/route");
    return (m: Mutation) => POST(new Request(`${ORIGIN}/api/data?locale=en`, { method: "POST", headers: { "x-gelbien": "1", "x-gelbien-user": "u1" }, body: JSON.stringify(m) }));
  };
  /** What Google does with a request, by what's in it; null for the usual */
  const when = (does: (method: string, body: string) => Promise<Response | null> | null) => {
    const real = google.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => (await does(init?.method ?? "GET", String(init?.body ?? ""))) ?? real(url, init));
  };
  const slow = () => new Promise<null>((resolve) => setTimeout(resolve, 30, null));

  beforeEach(async () => {
    await signIn();
    await send({ op: "replaceAll", data: { ...everything(), transactions: some } });
  });

  it("an expense changed as another device deletes one above it is written over its own row", async () => {
    const sendThere = await another();
    when((method) => (method === "PUT" ? slow() : null));
    await Promise.all([send(changed), sendThere({ op: "deleteTransaction", id: "r1" })]);
    expect(await left()).toEqual(["r0: row 0", "r2: row 2", "r3: changed", "r4: row 4", "r5: row 5"]);
  });

  it("two deletions take out their own rows, and two check-ins are both kept", async () => {
    const sendThere = await another();
    when((_, body) => (/deleteDimension|"Balances/.test(body) ? slow() : null));
    await Promise.all([send({ op: "deleteTransaction", id: "r4" }), sendThere({ op: "deleteTransaction", id: "r1" })]);
    expect(await left()).toEqual(["r0: row 0", "r2: row 2", "r3: row 3", "r5: row 5"]);

    const checkIn = (balance: number): Mutation => ({ op: "saveBalances", balances: [{ accountId: `acc_${balance}`, date: "2026-12-21", balance }] });
    await Promise.all([send(checkIn(11)), sendThere(checkIn(22))]);
    const { balances } = (await (await read()).json()) as Dataset;
    expect(balances.filter((b) => [11, 22].includes(b.balance))).toHaveLength(2);
    expect(google.named.get(id())).toEqual([]);
  });

  it("what a server left behind when it went away is taken over, by one", async () => {
    const [mark, turn] = ["gelbien_saving", "gelbien_turn_gone"];
    google.named.set(id(), [{ namedRangeId: mark, name: `${mark}_${Date.now() - 61_000}` }, { namedRangeId: turn, name: turn }, { namedRangeId: "mine", name: "Rent" }]);
    const sendThere = await another();
    const answers = await Promise.all([send(changed), sendThere({ op: "deleteTransaction", id: "r1" })]);
    expect(answers.map((r) => r.status)).toEqual([200, 200]);
    expect(await left()).toEqual(["r0: row 0", "r2: row 2", "r3: changed", "r4: row 4", "r5: row 5"]);
    // the user's own ranges are theirs
    expect(google.named.get(id())).toEqual([{ namedRangeId: "mine", name: "Rent" }]);
  });

  it("one that's still at it is waited for, and then the change is told to wait, but nothing that's only added", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    try {
      google.named.set(id(), [{ namedRangeId: "gelbien_saving", name: `gelbien_saving_${Date.now()}` }]);
      expect((await send({ op: "addTransaction", tx: { ...some[0], id: "r6", description: "row 6" } })).status).toBe(200);
      let answer: Response | undefined;
      void send(changed).then((res) => (answer = res));
      // a pause at a time, with a real moment in between for all that isn't a pause
      for (let i = 0; i < 60 && !answer; i++) {
        await vi.advanceTimersByTimeAsync(250);
        await new Promise((resolve) => setImmediate(resolve));
      }
      expect(await status(answer!)).toEqual([502, "unavailable"]);
    } finally {
      vi.useRealTimers();
    }
    expect(await left()).toEqual(["r0: row 0", "r1: row 1", "r2: row 2", "r3: row 3", "r4: row 4", "r5: row 5", "r6: row 6"]);
  });

  it("one whose mark went in but whose answer was lost doesn't keep the next one waiting", async () => {
    const real = google.fetch;
    let lost = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const res = await real(url, init);
      return String(init?.body ?? "").includes("addNamedRange") && !lost++ ? answer({ error: { message: "gone" } }, 503) : res;
    });
    expect((await send(changed)).status).toBe(502);
    expect(google.named.get(id())).toEqual([]);
    expect((await send(changed)).status).toBe(200);
    expect(await left()).toContain("r3: changed");
  });

  it("goes on without a mark where Google won't have any, and past one that couldn't be taken off", async () => {
    const refuse = (what: string, code: number) => when((_, body) => (body.includes(what) ? Promise.resolve(answer({ error: { message: "no" } }, code)) : null));
    const sendThere = await another();
    refuse("addNamedRange", 400);
    expect((await sendThere(changed)).status).toBe(200);
    expect(await left()).toContain("r3: changed");

    refuse("deleteNamedRange", 503);
    expect((await send({ op: "deleteTransaction", id: "r1" })).status).toBe(200);
    expect(google.named.get(id())).toHaveLength(2);
    vi.stubGlobal("fetch", google.fetch);
    const before = Date.now();
    expect((await send({ op: "deleteTransaction", id: "r2" })).status).toBe(200);
    expect(Date.now() - before).toBeLessThan(1_000);
    expect(await left()).toEqual(["r0: row 0", "r3: changed", "r4: row 4", "r5: row 5"]);
    expect(google.named.get(id())).toEqual([]);
  });
});

describe("a plan that changes", () => {
  it("starts where it's changed, in the sheet as in the app, and the months before keep theirs", async () => {
    await signIn();
    const start = everything();
    await send({ op: "replaceAll", data: start });
    let app = (await (await read()).json()) as Dataset;
    const [a, b] = start.categories;
    const plan = (month: string, amounts: [number, number], net: number | null): Mutation => ({
      op: "saveBudget",
      month,
      lines: [a, b].map((c, i) => ({ month, category: c.name, amount: amounts[i] })),
      income: net === null ? null : { month, gross: 0, net, note: "" },
    });
    const changes = [
      plan("2026-10+", [100, 200], 5000),
      plan("2027-02+", [150, 250], 5500),
      plan("2026-12", [10, 20], 7000),
      // replaces the one that was to start in February, not December's own
      plan("2027-01+", [170, 0], null),
      // no limits at all from March on
      plan("2027-03+", [0, 0], null),
      { op: "saveBudget", month: "2026-12", lines: [], income: null, clearIncome: true } as Mutation,
    ];
    const plans = ({ budgets, incomes }: Dataset) => ({ budgets, incomes });
    for (const m of changes) {
      app = applyMutationToDataset(app, m);
      // the second time as when its answer was lost
      for (let sent = 0; sent < 2; sent++) {
        expect((await send(m)).status).toBe(200);
        expect(plans((await (await read()).json()) as Dataset)).toEqual(plans(app));
      }
    }
    expect([...new Set(app.budgets.map((l) => l.month))]).toEqual([...new Set(start.budgets.map((l) => l.month).filter((m) => m !== "2026-12")), "2026-10+", "2027-01+", "2027-03+"]);
    expect((await send(plan("2026-13+", [1, 1], null))).status).toBe(400);
  });
});

describe("what's refused", () => {
  it("writes nothing without a login, from another site, for someone else, or that isn't a change", async () => {
    expect(await status(await send({ op: "deleteGoal", id: "g" }))).toEqual([401, "auth"]);
    expect(await status(await read())).toEqual([401, "auth"]);
    await signIn();
    const sheet = JSON.stringify([...google.books.values()].map((b) => [...b]));
    expect((await send({ op: "deleteGoal", id: "g" }, { "x-gelbien": "" })).status).toBe(400);
    expect(await status(await send({ op: "deleteGoal", id: "g" }, { "x-gelbien-user": "u2" }))).toEqual([409, "user"]);
    expect((await send({ op: "deleteGoal", id: "" })).status).toBe(400);
    expect((await send({ op: "dropEverything" })).status).toBe(400);
    expect(JSON.stringify([...google.books.values()].map((b) => [...b]))).toBe(sheet);
  });

  it("doesn't put a receipt, or a new spreadsheet, in the Drive of whoever signed in since", async () => {
    await signIn();
    const files = google.books.size;
    const form = new FormData();
    form.set("file", new File(["x"], "r.png", { type: "image/png" }));
    const other = { "x-gelbien": "1", "x-gelbien-user": "u2" };
    expect(await status(await writeReceipt(new Request(`${ORIGIN}/api/receipts`, { method: "POST", headers: other, body: form })))).toEqual([409, "user"]);
    expect(await status(await recoverSheet(new Request(`${ORIGIN}/api/sheet`, { method: "POST", headers: other, body: JSON.stringify({ do: "new", locale: "en" }) })))).toEqual([409, "user"]);
    expect(google.books.size).toBe(files);
    // it isn't a login that expired
    expect((await (await session()).json()).user).toMatchObject({ sub: "u1" });
  });

  it("only takes receipts it can keep", async () => {
    await signIn();
    const upload = (file: File, headers: Record<string, string> = { "x-gelbien": "1" }) => {
      const body = new FormData();
      body.set("file", file);
      return writeReceipt(new Request(`${ORIGIN}/api/receipts`, { method: "POST", headers, body }));
    };
    const photo = new File(["…"], "receipt.jpg", { type: "image/jpeg" });
    expect(await (await upload(photo)).json()).toEqual({ id: "receipt", url: "https://drive.google.com/file/d/receipt/view" });
    expect((await upload(photo, {})).status).toBe(400);
    expect((await upload(new File(["…"], "a.exe", { type: "application/x-msdownload" }))).status).toBe(415);
    expect((await upload(new File([new Uint8Array(4 * 1024 * 1024 + 1)], "big.jpg", { type: "image/jpeg" }))).status).toBe(413);
  });
});

describe("Google in trouble", () => {
  const sheetsSay = (code: number, message = "no") => google.answerWith((_, url) => (url.includes("sheets.googleapis.com") ? answer({ error: { message } }, code) : null));

  it("says why, so the app can explain it", async () => {
    await signIn();
    sheetsSay(429);
    expect(await status(await read())).toEqual([429, "rateLimit"]);
    sheetsSay(503);
    expect(await status(await read())).toEqual([502, "unavailable"]);
    sheetsSay(400, "Unable to parse range");
    expect(await status(await send({ op: "deleteGoal", id: "g" }))).toEqual([400, "sheet"]);
  });

  it("gets a new token when the one it has is refused, and tries again", async () => {
    await signIn();
    let refused = 0;
    google.answerWith((_, url) => (url.includes("sheets.googleapis.com") && refused++ === 0 ? answer({ error: { message: "expired" } }, 401) : null));
    expect((await read()).status).toBe(200);
  });

  it.each([
    ["userRateLimitExceeded", 403, [429, "rateLimit"]],
    ["dailyLimitExceeded", 403, [429, "dailyLimit"]],
    ["ABORTED", 409, [502, "unavailable"]],
    ["domainPolicy", 403, [403, "blocked"]],
    ["SERVICE_DISABLED", 403, [403, "api"]],
    ["storageQuotaExceeded", 403, [403, "storage"]],
  ])("tells %s from the others", async (reason, code, said) => {
    await signIn();
    google.answerWith((_, url) => (url.includes("sheets.googleapis.com") ? answer({ error: { message: "no", errors: [{ reason }] } }, code) : null));
    expect(await status(await read())).toEqual(said);
  });

  it("says it can wait when Google can't be reached at all", async () => {
    await signIn();
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    expect(await status(await read())).toEqual([502, "unavailable"]);
    expect(await status(await send({ op: "deleteGoal", id: "g" }))).toEqual([502, "unavailable"]);
  });

  it("doesn't blame the login when the app's own key is wrong", async () => {
    await signIn();
    google.answerWith((_, url) => (url.endsWith("/token") ? answer({ error: "invalid_client" }, 401) : url.includes("sheets.googleapis.com") ? answer({ error: { message: "expired" } }, 401) : null));
    expect(await status(await read())).toEqual([403, "setup"]);
    expect((await (await session()).json()).user).not.toBeNull();
    expect(await signIn()).toBe("/login?error=setup");
  });

  // a save that Google fails halfway, then sent again by itself (outbox.ts)
  const start = everything();
  it.each(["saveBalances", "saveBudget", "saveCategories", "deleteAccount", "saveSettings", "replaceAll"] as const)("loses nothing when it fails in the middle of %s", async (op) => {
    await signIn();
    await send({ op: "replaceAll", data: start });
    const before = (await (await read()).json()) as Dataset;
    const m = everyChange(start)[op];
    // every request of it fails once, one after another: whichever was the last, what's there is still all there
    for (let nth = 1, done = false; !done && nth < 12; nth++) {
      let asked = 0;
      google.answerWith((_, url) => (url.includes("sheets.googleapis.com") && ++asked === nth ? answer({ error: { message: "down" } }, 503) : null));
      done = (await send(m)).status === 200;
      google.answerWith(() => null);
      const now = (await (await read()).json()) as Dataset;
      if (op !== "replaceAll") expect(now.transactions).toHaveLength(before.transactions.length);
      if (op !== "deleteAccount" && op !== "replaceAll") expect(now.balances.length).toBeGreaterThanOrEqual(before.balances.length);
    }
    const after = (await (await read()).json()) as Dataset;
    expect({ ...after, meta: null }).toEqual({ ...applyMutationToDataset(before, m), meta: null });
  });

  it("signs out when Google doesn't take the login anymore", async () => {
    await signIn();
    google.answerWith((_, url) => (url.includes("sheets.googleapis.com") ? answer({ error: { message: "expired" } }, 401) : url.endsWith("/token") ? answer({ error: "invalid_grant" }, 400) : null));
    expect(await status(await read())).toEqual([401, "auth"]);
    expect((await (await session()).json()).user).toBeNull();
  });
});

describe("a spreadsheet that's gone", () => {
  const add = { op: "addTransaction", tx: { ...buildDemoDataset("en", "2026-12-21").transactions[0], id: "mine" } };
  const recover = (body: unknown, headers: Record<string, string> = { "x-gelbien": "1" }) => recoverSheet(new Request(`${ORIGIN}/api/sheet`, { method: "POST", headers, body: JSON.stringify(body) }));
  const ids = async (): Promise<string[]> => ((await (await read()).json()) as Dataset).transactions.map((t) => t.id);
  beforeEach(async () => {
    await signIn();
    await send(add);
  });

  it("is still used from the trash, with a warning, also after signing in again", async () => {
    google.trashEverything();
    const ds = (await (await read()).json()) as Dataset;
    expect([ds.meta.warning, ds.transactions.length]).toEqual(["trashed", 1]);
    await logout();
    expect(await signIn()).toBe("/dashboard");
    expect(await ids()).toEqual(["mine"]);
    expect(google.books.size).toBe(1);

    expect((await recover({ do: "restore" })).status).toBe(200);
    expect(((await (await read()).json()) as Dataset).meta.warning).toBeUndefined();
  });

  it("is said to be in the trash when Google won't open it there", async () => {
    google.trashEverything();
    google.answerWith((_, url) => (url.includes("sheets.googleapis.com") ? answer({ error: { message: "no" } }, 404) : null));
    expect(await status(await read())).toEqual([404, "trashed"]);
    google.answerWith((_, url) => (url.includes("sheets.googleapis.com") ? answer({ error: { message: "no" } }, 403) : null));
    expect(await status(await read())).toEqual([403, "trashed"]);
  });

  it("is never replaced by an empty one, only by one that was asked for", async () => {
    google.loseEverything();
    expect(await status(await read())).toEqual([404, "lost"]);
    expect(await status(await send(add))).toEqual([404, "lost"]);
    // nor by signing in again in this browser
    await logout();
    expect(await signIn()).toBe("/dashboard");
    expect(await status(await read())).toEqual([404, "lost"]);
    expect(google.books.size).toBe(0);

    expect((await recover({ do: "new", locale: "en" }, {})).status).toBe(400);
    expect(google.books.size).toBe(0);
    expect((await recover({ do: "new", locale: "en" })).status).toBe(200);
    expect(await ids()).toEqual([]);
    // asked twice: still one
    expect((await recover({ do: "new", locale: "en" })).status).toBe(200);
    expect(google.books.size).toBe(1);
  });

  it("is made again from what the browser still has", async () => {
    await send({ op: "replaceAll", data: everything() });
    const copy = (await (await read()).json()) as Dataset;
    google.loseEverything();
    expect((await recover({ do: "new", locale: "en", data: copy })).status).toBe(200);
    const { meta, ...now } = (await (await read()).json()) as Dataset;
    expect({ ...now, meta: null }).toEqual({ ...copy, meta: null });
    expect((await (await session()).json()).spreadsheetId).toBe(meta.spreadsheetId);
  });

  it("gives way to another one, on every device that still had it", async () => {
    google.trashEverything();
    const thisDevice = new Map(cookies);
    await recover({ do: "new", locale: "en" });
    expect(await ids()).toEqual([]);
    cookies.clear();
    for (const [name, value] of thisDevice) cookies.set(name, value);
    expect(await ids()).toEqual([]);
  });

  it("isn't left half made when Google fails while making it", async () => {
    google.loseEverything();
    cookies.clear();
    google.answerWith((_, url) => (url.includes("sheets.googleapis.com") ? answer({ error: { message: "down" } }, 503) : null));
    expect(await signIn()).toBe("/login?error=unavailable");
    expect(google.books.size).toBe(0);
    google.answerWith(() => null);
    await signIn();
    expect(((await (await read()).json()) as Dataset).categories.length).toBeGreaterThan(0);
  });
});

describe("a spreadsheet changed by hand", () => {
  const book = () => [...google.books.values()][0];
  const problem = async (res: Response) => ((await res.json()) as { problem?: unknown }).problem;
  beforeEach(async () => {
    await signIn();
    await send({ op: "addTransaction", tx: { ...buildDemoDataset("en", "2026-12-21").transactions[0], id: "mine" } });
  });

  it("says which tab was renamed, and works again once it's put back", async () => {
    const tab = book().get("Transactions")!;
    book().set("My 'own' expenses", tab);
    book().delete("Transactions");
    expect(await problem(await read())).toEqual({ kind: "renamed", tab: "Transactions", now: "My 'own' expenses" });
    expect(await problem(await send({ op: "deleteTransaction", id: "mine" }))).toEqual({ kind: "renamed", tab: "Transactions", now: "My 'own' expenses" });
    expect(book().has("Transactions")).toBe(false);
    book().set("Transactions", tab);
    book().delete("My 'own' expenses");
    expect(((await (await read()).json()) as Dataset).transactions).toHaveLength(1);
  });

  it("neither reads nor writes with the columns moved", async () => {
    const { rows } = book().get("Transactions")!;
    for (const row of rows) row.splice(5, 0, "");
    expect(await problem(await read())).toEqual({ kind: "columns", tab: "Transactions", column: "amount" });
    const as = JSON.stringify(rows);
    expect((await send({ op: "deleteTransaction", id: "mine" })).status).toBe(400);
    expect((await send({ op: "saveTransactionGroup", group: "g", txs: [] })).status).toBe(400);
    expect(JSON.stringify(rows)).toBe(as);
  });

  it("reads a date typed as text, and says which rows it can't make out, without ever losing them", async () => {
    const { rows } = book().get("Transactions")!;
    const [mine] = rows.slice(1);
    const typed = (id: string, date: string) => mine.map((cell, i) => (i === 0 ? id : i === 1 ? date : cell));
    rows.push(typed("typed", "31/12/2026"), typed("odd", "last Friday"));
    const ds = (await (await read()).json()) as Dataset;
    expect(new Map(ds.transactions.map((t) => [t.id, t.date]))).toEqual(new Map([["typed", "2026-12-31"], ["mine", mine[1]]]));
    expect(ds.meta.problem).toEqual({ kind: "dates", tab: "Transactions", rows: "4" });

    // its category renamed, it's still there to be put right
    const { category } = ds.transactions[0];
    await send({ op: "saveCategories", categories: ds.categories.map((c) => (c.name === category ? { ...c, name: "Renamed" } : c)), renames: [{ from: category, to: "Renamed" }] });
    expect(rows.slice(1).map((r) => [r[0], r[2]])).toEqual([["mine", "Renamed"], ["typed", "Renamed"], ["odd", "Renamed"]]);
    // nor does it go with an import, which writes everything again
    const { meta, ...data } = ds;
    void meta;
    await send({ op: "replaceAll", data: { ...data, transactions: data.transactions.map((t) => ({ ...t, category: "Renamed" })) } });
    expect(rows.slice(1).map((r) => r[0]).sort()).toEqual(["mine", "odd", "typed"]);
    rows[3][1] = "2026-12-18";
    const after = (await (await read()).json()) as Dataset;
    expect([after.transactions.length, after.meta.problem]).toEqual([3, undefined]);
  });

  it("says so when the row with the columns' names is gone", async () => {
    book().get("Transactions")!.rows.shift();
    expect(await problem(await read())).toEqual({ kind: "header", tab: "Transactions" });
  });
});
