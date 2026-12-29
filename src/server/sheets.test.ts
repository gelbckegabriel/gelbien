import { afterEach, describe, expect, it, vi } from "vitest";
import { buildDemoDataset } from "@/lib/demo";
import { TAB_KEYS, TABS, type Row } from "@/lib/sheet-schema";
import { GoogleApiError, googleErrorCode } from "./google";
import { applyMutation, explainRefusal, readDataset } from "./sheets";

vi.mock("server-only", () => ({}));

const refused = () => new GoogleApiError(403, "The caller does not have permission");
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Fake Google: `routes` maps a URL fragment to its response; first match wins. */
function google(routes: [string, () => Response][]) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(url);
      const hit = routes.find(([part]) => decodeURIComponent(url).includes(part));
      if (!hit) throw new Error(`unexpected request ${url}`);
      return hit[1]();
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("explainRefusal", () => {
  it("blames a full Drive", async () => {
    google([["/drive/v3/about", () => json({ storageQuota: { limit: "100", usage: "101" } })]]);
    expect(googleErrorCode(await explainRefusal("at", "sheet", refused()))).toBe("storage");
  });

  it("blames a spreadsheet the app can't reach anymore", async () => {
    google([
      ["/drive/v3/about", () => json({ storageQuota: { limit: "100", usage: "10" } })],
      ["/drive/v3/files/sheet", () => json({ error: { code: 404, message: "File not found" } }, 404)],
    ]);
    expect(googleErrorCode(await explainRefusal("at", "sheet", refused()))).toBe("lost");
  });

  it("leaves a refusal it can't explain, and other errors, as they are", async () => {
    google([
      ["/drive/v3/about", () => json({ storageQuota: { usage: "10" } })],
      ["/drive/v3/files/sheet", () => json({ id: "sheet" })],
    ]);
    expect(googleErrorCode(await explainRefusal("at", "sheet", refused()))).toBe("access");
    const busy = new GoogleApiError(429, "Quota exceeded");
    expect(await explainRefusal("at", "sheet", busy)).toBe(busy);
  });
});

/** What values:batchGet answers for the tabs it's asked for: their headers, and `rows` under them */
function batchGet(url: string, rows: Row[] = []) {
  const ranges = new URL(url).searchParams.getAll("ranges");
  const headersOf = (range: string) => [...Object.values(TABS).find((tab) => range.startsWith(`${tab.title}!`))!.headers];
  return json({ valueRanges: ranges.map((r) => (r.includes("!A1:") ? { values: [headersOf(r), ...(/\d$/.test(r) ? [] : rows)] } : { values: rows })) });
}

describe("readDataset", () => {
  it("still reads the sheet when adding new columns is refused, and says why", async () => {
    const calls = google([
      ["?fields=sheets.properties.title", () => json({ sheets: TAB_KEYS.map((k) => ({ properties: { title: TABS[k].title } })) })],
      // header rows from an older version: one column short everywhere
      ["values:batchGet", () => json({ valueRanges: TAB_KEYS.map((k) => ({ values: [TABS[k].headers.slice(0, -1)] })) })],
      ["values:batchUpdate", () => json({ error: { code: 403, message: "The caller does not have permission", status: "PERMISSION_DENIED" } }, 403)],
      ["/drive/v3/about", () => json({ storageQuota: { limit: "100", usage: "100" } })],
      ["/drive/v3/files/old-sheet", () => json({ trashed: false })],
    ]);
    const { data, warning } = await readDataset("at", "old-sheet", "en");
    expect(warning).toBe("storage");
    expect(data.transactions).toEqual([]);
    expect(calls.some((u) => decodeURIComponent(u).includes("valueRenderOption"))).toBe(true);
  });
});

describe("applyMutation", () => {
  it("doesn't add expenses twice when a save is sent again", async () => {
    const [a, b] = buildDemoDataset("en", "2026-12-21").transactions;
    const bodies: [string, { data?: { range: string }[]; values?: unknown[][] }][] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.body) bodies.push([decodeURIComponent(url), JSON.parse(String(init.body))]);
        const u = decodeURIComponent(url);
        if (u.includes("?fields=sheets.properties.title")) return json({ sheets: TAB_KEYS.map((k) => ({ properties: { title: TABS[k].title } })) });
        // the first of the two is there already, in row 3
        return u.includes("values:batchGet") ? batchGet(url, [["other"], [a.id]]) : json({});
      }),
    );
    await applyMutation("at", "resend", { op: "addTransactions", txs: [a, b] });
    const written = bodies.find(([u]) => u.includes("values:batchUpdate"))?.[1];
    const added = bodies.find(([u]) => u.includes(":append"))?.[1];
    expect(written?.data?.map((d) => d.range)).toEqual([expect.stringMatching(/!A3:[A-Z]+3$/)]);
    expect(added?.values?.map((r) => r[0])).toEqual([b.id]);
  });

  it("puts the accounts' rows in order over the old ones, keeping everything in them", async () => {
    const writes: [string, { data?: { range: string; values: unknown[][] }[] }][] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const u = decodeURIComponent(url);
        if (init?.body) writes.push([u, JSON.parse(String(init.body))]);
        if (u.includes("?fields=sheets.properties.title")) return json({ sheets: TAB_KEYS.map((k) => ({ properties: { title: TABS[k].title } })) });
        // Google leaves out the empty cells at the end of a row, and a row emptied by hand comes back as []
        return batchGet(url, [["a", "Chequing", "Neo", "chequing", "#111111", false, "mine", 0], [], ["b", "Car", "", "property", "#222222", false, "", 15], ["c", "Cash", "", "cash"], ["new", "Added elsewhere", "", "cash"]]);
      }),
    );
    await applyMutation("at", "order", { op: "orderAccounts", ids: ["c", "b", "a", "gone"] });
    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toContain("values:batchUpdate");
    expect(writes[0][1].data).toEqual([
      {
        range: `${TABS.accounts.title}!A2`,
        values: [
          ["c", "Cash", "", "cash", "", "", "", "", ""],
          ["b", "Car", "", "property", "#222222", false, "", 15, ""],
          ["a", "Chequing", "Neo", "chequing", "#111111", false, "mine", 0, ""],
          ["new", "Added elsewhere", "", "cash", "", "", "", "", ""],
          ["", "", "", "", "", "", "", "", ""],
        ],
      },
    ]);
  });
});
