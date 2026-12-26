import "server-only";
import { defaultCategories, defaultSettings } from "@/lib/defaults";
import { inOrder } from "@/lib/reorder";
import {
  accountToRow, balanceToRow, budgetToRow, categoriesToRows, colLetter, columnOf, dataRange, datasetFromRanges, datasetToRanges, goalToRow, incomeToRow, moneyInToRow, planToRow,
  readRows, rowToBalance, rowToGoal, rowToPlan, rowToTransaction, settingsToRows, subscriptionToRow, TAB_KEYS, TABS, transactionToRow, type Cell, type Row, type TabKey,
} from "@/lib/sheet-schema";
import type { BalanceSnapshot, Dataset, Locale, Mutation, Transaction } from "@/lib/types";
import { byDate } from "@/lib/utils";
import { gfetch, GoogleApiError, googleErrorCode, type GoogleErrorCode } from "./google";

/**
 * Everything the app does with the user's Google Drive: finding (or making) their spreadsheet, reading it,
 * writing each change to it, and keeping receipts. In here, `token` is the user's Google access token and
 * `id` their spreadsheet's.
 */

const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const DRIVE_ABOUT = "https://www.googleapis.com/drive/v3/about";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

/** What the app's own files are marked with, to find them again: gelbien = data-v1 or receipts */
const APP_KEY = "gelbien";
const DATA_MARK = "data-v1";
const RECEIPTS_MARK = "receipts";

export const sheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

/**
 * Google Sheets answers a bare 403 "The caller does not have permission" for different causes.
 * Find the likely one so the user can be told what to do: a full Drive (Google then refuses
 * edits to the owner's files), or a spreadsheet out of the app's reach (deleted for good, or
 * the app's access removed in the Google account). Otherwise the error is returned unchanged.
 */
export async function explainRefusal(token: string, id: string, err: GoogleApiError): Promise<GoogleApiError> {
  if (err.status !== 403 || googleErrorCode(err) !== "access") return err;
  const because = (reason: string) => new GoogleApiError(err.status, err.message, reason);
  try {
    const { storageQuota: q } = await gfetch<{ storageQuota?: { limit?: string; usage?: string } }>(token, `${DRIVE_ABOUT}?fields=storageQuota`);
    // no limit: unlimited storage
    if (q?.limit && Number(q.usage) >= Number(q.limit)) return because("storageQuotaExceeded");
  } catch {
    /* can't tell from here — check the file itself */
  }
  try {
    await gfetch(token, `${DRIVE}/${id}?fields=id`);
  } catch (e) {
    if (e instanceof GoogleApiError && (e.status === 403 || e.status === 404)) return because("fileNotAccessible");
  }
  return err;
}

// ---------------------------------------------------------------------------
// Requests to the Sheets API
// ---------------------------------------------------------------------------

/** Row 1 has the headers */
const FIRST_ROW = 2;

/** Cells of a tab: tabRange("goals", "A2:A") → "Goals!A2:A" */
const tabRange = (tab: TabKey, cells: string) => `${TABS[tab].title}!${cells}`;
/** One whole row of a tab, by its number in the sheet */
const rowRange = (tab: TabKey, n: number) => tabRange(tab, `A${n}:${colLetter(TABS[tab].headers.length)}${n}`);
const headerRow = (tab: TabKey): Row => [...TABS[tab].headers];

const post = <T>(token: string, url: string, body: unknown) => gfetch<T>(token, url, { method: "POST", body: JSON.stringify(body) });

/** Changes to the spreadsheet itself (tabs, formats, rows and columns removed), in one go */
const changeSheet = <T>(token: string, id: string, requests: unknown[]) => post<T>(token, `${SHEETS}/${id}:batchUpdate`, { requests });

const addTab = (tab: TabKey) => ({ addSheet: { properties: { title: TABS[tab].title, gridProperties: { frozenRowCount: 1 } } } });

/** `start` and `end` count from 0, the end not included */
const removeLines = (sheetId: number, dimension: "ROWS" | "COLUMNS", start: number, end: number) => ({
  deleteDimension: { range: { sheetId, dimension, startIndex: start, endIndex: end } },
});

async function writeValues(token: string, id: string, data: { range: string; values: Row[] }[]) {
  const nonEmpty = data.filter((d) => d.values.length);
  if (!nonEmpty.length) return;
  // RAW keeps "=..." descriptions as text (no formula injection) and ISO dates as text.
  await post(token, `${SHEETS}/${id}/values:batchUpdate`, { valueInputOption: "RAW", data: nonEmpty });
}

/** The cells of several ranges, in their order. `options`: how values are given back */
async function readValues(token: string, id: string, ranges: string[], options = ""): Promise<Row[][]> {
  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join("&");
  const { valueRanges } = await gfetch<{ valueRanges: { values?: Row[] }[] }>(token, `${SHEETS}/${id}/values:batchGet?${query}${options}`);
  // Google leaves out `values` when all the cells are empty
  return ranges.map((_, i) => valueRanges[i]?.values ?? []);
}

/** The data rows of these tabs */
async function readTabs<K extends TabKey>(token: string, id: string, tabs: readonly K[]): Promise<Record<K, Row[]>> {
  const values = await readValues(token, id, tabs.map(dataRange), "&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER");
  return Object.fromEntries(tabs.map((tab, i) => [tab, values[i]])) as Record<K, Row[]>;
}

/** Writes these tabs again from the first row, whatever was in them. */
async function replaceTabs(token: string, id: string, data: Partial<Record<TabKey, Row[]>>) {
  const tabs = Object.keys(data) as TabKey[];
  await post(token, `${SHEETS}/${id}/values:batchClear`, { ranges: tabs.map(dataRange) });
  await writeValues(token, id, tabs.map((tab) => ({ range: tabRange(tab, `A${FIRST_ROW}`), values: data[tab]! })));
}

/** The number Google knows a tab by, for the requests that don't take its name */
async function sheetIdOf(token: string, id: string, tab: TabKey): Promise<number> {
  const meta = await gfetch<{ sheets: { properties: { sheetId: number; title: string } }[] }>(token, `${SHEETS}/${id}?fields=sheets.properties`);
  const found = meta.sheets.find((s) => s.properties.title === TABS[tab].title);
  if (!found) throw new GoogleApiError(404, `Tab ${TABS[tab].title} is missing from the spreadsheet`);
  return found.properties.sheetId;
}

// ---------------------------------------------------------------------------
// Records: rows found by the id in their first column
// ---------------------------------------------------------------------------

/** The first cell of a row, as text: a record's id, or a budget line's month */
const firstCell = (row: Row | undefined) => String(row?.[0] ?? "");

/** Every record's id, in the order of the rows: the first one is on row FIRST_ROW */
async function readIds(token: string, id: string, tab: TabKey): Promise<string[]> {
  const res = await gfetch<{ values?: Row[] }>(token, `${SHEETS}/${id}/values/${encodeURIComponent(tabRange(tab, "A2:A"))}`);
  return (res.values ?? []).map(firstCell);
}

/** The row number of a record, or null when it isn't there */
async function findRow(token: string, id: string, tab: TabKey, recordId: string): Promise<number | null> {
  const index = (await readIds(token, id, tab)).indexOf(recordId);
  return index === -1 ? null : index + FIRST_ROW;
}

async function appendRows(token: string, id: string, tab: TabKey, rows: Row[]) {
  if (!rows.length) return;
  await post(token, `${SHEETS}/${id}/values/${encodeURIComponent(tabRange(tab, "A1"))}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: rows });
}

async function deleteRows(token: string, id: string, tab: TabKey, rowNumbers: number[]) {
  if (!rowNumbers.length) return;
  const sheetId = await sheetIdOf(token, id, tab);
  // bottom-up, so deleting one row doesn't shift the ones still to delete
  const fromTheBottom = [...rowNumbers].sort((a, b) => b - a);
  await changeSheet(token, id, fromTheBottom.map((n) => removeLines(sheetId, "ROWS", n - 1, n)));
}

/** Writes a record over its row, or at the end when it's new. */
async function upsertRecord(token: string, id: string, tab: TabKey, row: Row) {
  const n = await findRow(token, id, tab, firstCell(row));
  if (n === null) return appendRows(token, id, tab, [row]);
  await gfetch(token, `${SHEETS}/${id}/values/${encodeURIComponent(rowRange(tab, n))}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [row] }) });
}

async function deleteRecord(token: string, id: string, tab: TabKey, recordId: string) {
  const n = await findRow(token, id, tab, recordId);
  if (n !== null) await deleteRows(token, id, tab, [n]);
}

// ---------------------------------------------------------------------------
// Locating / creating the spreadsheet
// ---------------------------------------------------------------------------

async function findSpreadsheet(token: string): Promise<string | null> {
  const q = `appProperties has { key='${APP_KEY}' and value='${DATA_MARK}' } and trashed = false`;
  const res = await gfetch<{ files: { id: string }[] }>(token, `${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&orderBy=modifiedTime%20desc&pageSize=1&spaces=drive`);
  return res.files?.[0]?.id ?? null;
}

/** A new spreadsheet with every tab, their headers, and what the app starts with (categories and settings) */
async function createSpreadsheet(token: string, locale: Locale, ownerName: string): Promise<string> {
  const { id } = await post<{ id: string }>(token, `${DRIVE}?fields=id`, {
    name: ownerName ? `Gelbien — ${ownerName}` : "Gelbien — Finance",
    mimeType: "application/vnd.google-apps.spreadsheet",
    appProperties: { [APP_KEY]: DATA_MARK },
    description: "Managed by Gelbien. Edit carefully: keep the header row and the id column intact.",
  });

  // It comes with one tab, which becomes Transactions; the others are added.
  const meta = await gfetch<{ sheets: { properties: { sheetId: number } }[] }>(token, `${SHEETS}/${id}?fields=sheets.properties.sheetId`);
  const firstId = meta.sheets[0].properties.sheetId;
  const created = await changeSheet<{ replies: { addSheet?: { properties: { sheetId: number } } }[] }>(token, id, [
    {
      updateSheetProperties: {
        properties: { sheetId: firstId, title: TABS.transactions.title, gridProperties: { frozenRowCount: 1 } },
        fields: "title,gridProperties.frozenRowCount",
      },
    },
    ...TAB_KEYS.filter((tab) => tab !== "transactions").map(addTab),
  ]);
  const sheetIds = [firstId, ...created.replies.slice(1).map((r) => r.addSheet!.properties.sheetId)];

  // Header styling: bold gold on near-black, like the app
  await changeSheet(
    token,
    id,
    sheetIds.map((sheetId) => ({
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.08, green: 0.08, blue: 0.09 },
            textFormat: { bold: true, foregroundColor: { red: 0.85, green: 0.71, blue: 0.37 } },
          },
        },
        fields: "userEnteredFormat(backgroundColor,textFormat)",
      },
    })),
  );

  const startsWith: Partial<Record<TabKey, Row[]>> = { ...categoriesToRows(defaultCategories(locale)), settings: settingsToRows(defaultSettings(locale)) };
  await writeValues(token, id, TAB_KEYS.map((tab) => ({ range: tabRange(tab, "A1"), values: [headerRow(tab), ...(startsWith[tab] ?? [])] })));
  return id;
}

export async function ensureSpreadsheet(token: string, locale: Locale, ownerName: string): Promise<string> {
  return (await findSpreadsheet(token)) ?? (await createSpreadsheet(token, locale, ownerName));
}

// ---------------------------------------------------------------------------
// Sheets made by an older version
// ---------------------------------------------------------------------------

/** Spreadsheets this server instance has already brought up to date */
const upToDate = new Set<string>();

/**
 * Sheets created by an older version of Gelbien lack tabs and columns added later (e.g. Goals,
 * split expenses). Add any missing tab with its header row, and any missing header cells at the
 * end of an existing tab.
 */
async function ensureTabs(token: string, id: string): Promise<void> {
  if (upToDate.has(id)) return;
  const meta = await gfetch<{ sheets: { properties: { title: string } }[] }>(token, `${SHEETS}/${id}?fields=sheets.properties.title`);
  const titles = new Set(meta.sheets.map((s) => s.properties.title));
  const isThere = (tab: TabKey) => titles.has(TABS[tab].title);

  const missing = TAB_KEYS.filter((tab) => !isThere(tab));
  if (missing.length) {
    await changeSheet(token, id, missing.map(addTab));
    await writeValues(token, id, missing.map((tab) => ({ range: tabRange(tab, "A1"), values: [headerRow(tab)] })));
  }
  const present = TAB_KEYS.filter(isThere);
  if (present.length) await updateHeaders(token, id, present);
  upToDate.add(id);
}

async function updateHeaders(token: string, id: string, tabs: TabKey[]) {
  const rows = await readValues(token, id, tabs.map((tab) => rowRange(tab, 1)));
  const headers = new Map(tabs.map((tab, i) => [tab, rows[i][0] ?? []]));

  // A pre-release build had a "tags" column at P of Transactions, dropped again before release:
  // remove it so group / bill line up with the columns above. (Only ever on the developer's sheet.)
  const ofTransactions = headers.get("transactions");
  if (ofTransactions?.[15] === "tags") {
    await changeSheet(token, id, [removeLines(await sheetIdOf(token, id, "transactions"), "COLUMNS", 15, 16)]);
    ofTransactions.splice(15, 1);
  }

  // only past the cells already there, so nothing typed into the sheet is overwritten
  const fixes = tabs.flatMap((tab) => {
    const already = headers.get(tab)!.length;
    const wanted = headerRow(tab);
    return already < wanted.length ? [{ range: tabRange(tab, `${colLetter(already + 1)}1`), values: [wanted.slice(already)] }] : [];
  });
  // Subscriptions' J held a "worth it?" rating before recurring payments had a priority (P): its header says it's unused now
  if (headers.get("subscriptions")?.[9] === "worthIt") fixes.push({ range: tabRange("subscriptions", "J1"), values: [["(unused)"]] });
  await writeValues(token, id, fixes);
}

// ---------------------------------------------------------------------------
// Changes that take more than one row
// ---------------------------------------------------------------------------

/** Writes these expenses over the rows they have (by id), all in one request. */
const overwriteTransactions = (token: string, id: string, txs: Transaction[], rowOf: Map<string, number>) =>
  writeValues(token, id, txs.filter((t) => rowOf.has(t.id)).map((t) => ({ range: rowRange("transactions", rowOf.get(t.id)!), values: [transactionToRow(t)] })));

/** Adds the expenses that have no row yet, all in one request. */
const appendTransactions = (token: string, id: string, txs: Transaction[], rowOf: Map<string, number>) =>
  appendRows(token, id, "transactions", txs.filter((t) => !rowOf.has(t.id)).map(transactionToRow));

/**
 * Adds these expenses. One that already has a row is written over it instead: a save whose
 * answer got lost on the way back is sent again (see outbox.ts), and mustn't add everything twice.
 */
async function addTransactions(token: string, id: string, txs: Transaction[]) {
  const ids = await readIds(token, id, "transactions");
  const rowOf = new Map(ids.map((txId, i) => [txId, i + FIRST_ROW]));
  await overwriteTransactions(token, id, txs, rowOf);
  await appendTransactions(token, id, txs, rowOf);
}

async function deleteTransactions(token: string, id: string, txIds: string[]) {
  const wanted = new Set(txIds);
  const ids = await readIds(token, id, "transactions");
  await deleteRows(token, id, "transactions", ids.flatMap((txId, i) => (wanted.has(txId) ? [i + FIRST_ROW] : [])));
}

/**
 * Rewrites the parts of split purchase `group`: updates parts that already have a row, deletes
 * the ones left out, appends the new ones. One read, then at most three writes.
 */
async function replaceGroup(token: string, id: string, group: string, txs: Transaction[]) {
  const groupColumn = colLetter(columnOf("transactions", "group") + 1);
  const [ids, groups] = await readValues(token, id, [tabRange("transactions", "A2:A"), tabRange("transactions", `${groupColumn}2:${groupColumn}`)]);
  const rows = ids.map((r, i) => ({ id: firstCell(r), n: i + FIRST_ROW, group: firstCell(groups[i]) }));
  const rowOf = new Map(rows.map((r) => [r.id, r.n]));
  const kept = new Set(txs.map((t) => t.id));

  // over their rows first, while the numbers still hold
  await overwriteTransactions(token, id, txs, rowOf);
  await deleteRows(token, id, "transactions", rows.filter((r) => r.group === group && !kept.has(r.id)).map((r) => r.n));
  await appendTransactions(token, id, txs, rowOf);
}

type Change<Op extends Mutation["op"]> = Extract<Mutation, { op: Op }>;

async function saveSettings(token: string, id: string, { settings, paymentRenames }: Change<"saveSettings">) {
  await replaceTabs(token, id, { settings: settingsToRows(settings) });
  if (!paymentRenames?.length) return;
  // Expenses, recurring payments and commitments name their payment method: rewrite just that column, where a name changed.
  const renames = new Map(paymentRenames.map((r) => [r.from, r.to]));
  const tabs = ["transactions", "subscriptions", "plans"] as const;
  const current = await readTabs(token, id, tabs);
  const columns = tabs.flatMap((tab) => {
    const column = columnOf(tab, "payment");
    const names = current[tab].map((r) => String(r[column] ?? ""));
    if (!names.some((name) => renames.has(name))) return [];
    return [{ range: tabRange(tab, `${colLetter(column + 1)}${FIRST_ROW}`), values: names.map((name) => [renames.get(name) ?? name]) }];
  });
  await writeValues(token, id, columns);
}

async function saveCategories(token: string, id: string, { categories, renames, subRenames = [] }: Change<"saveCategories">) {
  const updates: Partial<Record<TabKey, Row[]>> = categoriesToRows(categories);
  if (renames.length || subRenames.length) {
    // Everything that names a category or subcategory follows.
    const current = await readTabs(token, id, ["transactions", "budgets", "subscriptions", "plans"]);
    const rename = (name: Cell): Cell => renames.find((r) => r.from === String(name ?? ""))?.to ?? name;
    // keyed by the category name before this save
    const renameSub = (category: Cell, sub: Cell): string => subRenames.find((r) => r.category === String(category ?? "") && r.from === String(sub ?? ""))?.to ?? String(sub ?? "");
    /** The rows with both names brought up to date, the other cells as they are */
    const renameIn = (tab: "subscriptions" | "plans") => {
      const [category, subcategory] = [columnOf(tab, "category"), columnOf(tab, "subcategory")];
      return current[tab].map((r) => r.map((cell, i) => (i === category ? rename(cell) : i === subcategory ? renameSub(r[category], cell) : cell)));
    };
    updates.transactions = readRows(current.transactions, rowToTransaction).map((t) =>
      transactionToRow({ ...t, category: String(rename(t.category)), subcategory: renameSub(t.category, t.subcategory) }),
    );
    updates.budgets = current.budgets.map(([month, category, amount]) => [month, rename(category), amount]);
    updates.subscriptions = renameIn("subscriptions");
    updates.plans = renameIn("plans");
  }
  await replaceTabs(token, id, updates);
}

async function saveBudget(token: string, id: string, { month, lines, income, clearIncome }: Change<"saveBudget">) {
  const current = await readTabs(token, id, ["budgets", "income"]);
  /** The rows of every month but this one */
  const without = (rows: Row[], m: string) => rows.filter((r) => firstCell(r) !== m);
  const updates: Partial<Record<TabKey, Row[]>> = { budgets: [...without(current.budgets, month), ...lines.filter((l) => l.amount > 0).map(budgetToRow)] };
  if (income || clearIncome) {
    const others = clearIncome ? without(current.income, month) : current.income;
    updates.income = income ? [...without(others, income.month), incomeToRow(income)] : others;
  }
  await replaceTabs(token, id, updates);
}

/** Drops the account, its balance history, and any goal or plan links to it. */
async function deleteAccount(token: string, id: string, accountId: string) {
  const current = await readTabs(token, id, ["balances", "goals", "plans"]);
  await replaceTabs(token, id, {
    balances: current.balances.filter((r) => firstCell(r) !== accountId),
    goals: readRows(current.goals, rowToGoal).map((g) => goalToRow({ ...g, accountIds: g.accountIds.filter((a) => a !== accountId) })),
    plans: readRows(current.plans, rowToPlan).map((p) => planToRow(p.accountId === accountId ? { ...p, accountId: "" } : p)),
  });
  await deleteRecord(token, id, "accounts", accountId);
}

/**
 * Their rows' order is their order. Written over the ones there in one go, never cleared first; every cell
 * is given, so none is left with what the row before had in it. Empty rows go last.
 */
async function orderAccounts(token: string, id: string, accountIds: string[]) {
  const { accounts } = await readTabs(token, id, ["accounts"]);
  const rows = [...inOrder(accounts.filter(firstCell), accountIds, firstCell), ...accounts.filter((r) => !firstCell(r))];
  await writeValues(token, id, [{ range: tabRange("accounts", `A${FIRST_ROW}`), values: rows.map((r) => TABS.accounts.headers.map((_, i) => r[i] ?? "")) }]);
}

/** Adds these balances, over the ones already there for the same account and day. */
async function saveBalances(token: string, id: string, balances: BalanceSnapshot[]) {
  const key = (b: BalanceSnapshot) => `${b.accountId}|${b.date}`;
  const incoming = new Set(balances.map(key));
  const current = await readTabs(token, id, ["balances"]);
  const kept = readRows(current.balances, rowToBalance).filter((b) => !incoming.has(key(b)));
  await replaceTabs(token, id, { balances: [...kept, ...balances].sort(byDate).map(balanceToRow) });
}

// ---------------------------------------------------------------------------
// What the API routes use
// ---------------------------------------------------------------------------

/** The whole dataset, plus `warning` when the sheet can be read but not written (why changes won't save). */
export async function readDataset(token: string, id: string, locale: Locale): Promise<{ data: Omit<Dataset, "meta">; warning?: GoogleErrorCode }> {
  let warning: GoogleErrorCode | undefined;
  try {
    await ensureTabs(token, id);
  } catch (err) {
    // Adding the columns of a newer version is a write. When Google refuses writes (a full Drive,
    // say) the data can still be read: show it, and say why changes can't be saved.
    // 401 and 404 go up — withGoogle refreshes the token or finds the spreadsheet again.
    if (!(err instanceof GoogleApiError) || err.status === 401 || err.status === 404) throw err;
    warning = googleErrorCode(await explainRefusal(token, id, err));
  }
  return { data: datasetFromRanges(await readTabs(token, id, TAB_KEYS), locale), warning };
}

/**
 * Writes one change to the sheet. It can arrive twice (see outbox.ts), so doing it again has to change nothing.
 * What each one does is the same as in the app: see applyMutationToDataset (reducer.ts).
 */
export async function applyMutation(token: string, id: string, m: Mutation): Promise<void> {
  await ensureTabs(token, id);
  switch (m.op) {
    case "addTransaction":
    case "updateTransaction":
      return upsertRecord(token, id, "transactions", transactionToRow(m.tx));
    case "deleteTransaction":
      return deleteRecord(token, id, "transactions", m.id);
    case "addTransactions":
      return addTransactions(token, id, m.txs);
    case "deleteTransactions":
      return deleteTransactions(token, id, m.ids);
    case "saveTransactionGroup":
      return replaceGroup(token, id, m.group, m.txs);
    case "deleteTransactionGroup":
      return replaceGroup(token, id, m.group, []);
    case "saveCategories":
      return saveCategories(token, id, m);
    case "saveBudget":
      return saveBudget(token, id, m);
    case "upsertSubscription":
      return upsertRecord(token, id, "subscriptions", subscriptionToRow(m.sub));
    case "deleteSubscription":
      return deleteRecord(token, id, "subscriptions", m.id);
    case "saveSettings":
      return saveSettings(token, id, m);
    case "upsertAccount":
      return upsertRecord(token, id, "accounts", accountToRow(m.account));
    case "deleteAccount":
      return deleteAccount(token, id, m.id);
    case "orderAccounts":
      return orderAccounts(token, id, m.ids);
    case "saveBalances":
      return saveBalances(token, id, m.balances);
    case "upsertGoal":
      return upsertRecord(token, id, "goals", goalToRow(m.goal));
    case "deleteGoal":
      return deleteRecord(token, id, "goals", m.id);
    case "upsertPlan":
      return upsertRecord(token, id, "plans", planToRow(m.plan));
    case "deletePlan":
      return deleteRecord(token, id, "plans", m.id);
    case "upsertMoneyIn":
      return upsertRecord(token, id, "moneyIn", moneyInToRow(m.entry));
    case "deleteMoneyIn":
      return deleteRecord(token, id, "moneyIn", m.id);
    case "replaceAll":
      return replaceTabs(token, id, datasetToRanges(m.data));
    default: {
      // doesn't compile when a mutation is missing above
      const never: never = m;
      throw new Error(`Unknown mutation ${(never as { op: string }).op}`);
    }
  }
}

/** The "Gelbien Receipts" folder, made the first time */
async function receiptsFolder(token: string): Promise<string> {
  const mimeType = "application/vnd.google-apps.folder";
  const q = `appProperties has { key='${APP_KEY}' and value='${RECEIPTS_MARK}' } and mimeType = '${mimeType}' and trashed = false`;
  const found = await gfetch<{ files: { id: string }[] }>(token, `${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1&spaces=drive`);
  if (found.files?.[0]) return found.files[0].id;
  const folder = await post<{ id: string }>(token, `${DRIVE}?fields=id`, { name: "Gelbien Receipts", mimeType, appProperties: { [APP_KEY]: RECEIPTS_MARK } });
  return folder.id;
}

/** Store a receipt in the user's Drive ("Gelbien Receipts" folder) and return a view link. */
export async function uploadReceipt(token: string, file: { name: string; type: string; bytes: Uint8Array<ArrayBuffer> }): Promise<{ id: string; url: string }> {
  const parent = await receiptsFolder(token);
  // one request with two parts: what the file is called, then the file itself
  const boundary = `gelbien_${crypto.randomUUID()}`;
  const details = JSON.stringify({ name: file.name, parents: [parent] });
  const parts = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${details}\r\n--${boundary}\r\nContent-Type: ${file.type}\r\n\r\n`,
    file.bytes,
    `\r\n--${boundary}--`,
  ]);
  const res = await gfetch<{ id: string; webViewLink: string }>(token, `${UPLOAD}?uploadType=multipart&fields=id,webViewLink`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: new Uint8Array(await parts.arrayBuffer()),
  });
  return { id: res.id, url: res.webViewLink };
}
