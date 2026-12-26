import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as callback } from "@/app/api/auth/callback/route";
import { GET as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as session } from "@/app/api/auth/session/route";
import { GET as readData, POST as writeData } from "@/app/api/data/route";
import { POST as writeReceipt } from "@/app/api/receipts/route";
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
  return { ...ds, transactions: [...ds.transactions, { ...ds.transactions[30], id: "extra", billId: extraPaymentLink("plan_car") }] };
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
    upsertMoneyIn: { op: "upsertMoneyIn", entry: { ...ds.moneyIn[0], amount: 75 } },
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

  it("signs out when Google doesn't take the login anymore", async () => {
    await signIn();
    google.answerWith((_, url) => (url.includes("sheets.googleapis.com") ? answer({ error: { message: "expired" } }, 401) : url.endsWith("/token") ? answer({ error: "invalid_grant" }, 400) : null));
    expect(await status(await read())).toEqual([401, "auth"]);
    expect((await (await session()).json()).user).toBeNull();
  });

  it("makes another spreadsheet when the user deleted theirs", async () => {
    await signIn();
    google.loseEverything();
    const ds = (await (await read()).json()) as Dataset;
    expect(ds.transactions).toEqual([]);
    expect(ds.categories.length).toBeGreaterThan(0);
    expect((await (await session()).json()).spreadsheetId).toBe(ds.meta.spreadsheetId);
  });
});
