import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { limitsNow, namesNow, paymentNow, savedCategories, savedSettings } from "@/lib/data/renames";
import { defaultCategories, defaultSettings } from "@/lib/defaults";
import { cellToGoes, goesToCell } from "@/lib/money-goes";
import { limitsToKeep, replaces } from "@/lib/plan-months";
import { inOrder } from "@/lib/reorder";
import { headerProblem, tabProblem, type LayoutProblem } from "@/lib/sheet-layout";
import {
  accountToRow, balanceToRow, budgetToRow, categoriesToRows, colLetter, columnOf, datasetFromRanges, datasetToRanges, goalToRow, incomeToRow, markOf, moneyInToRow, planToRow,
  planMonth, rowsToCategories, rowsToSettings, rowsWithoutDate, rowToBalance, rowToSubscription, rowToTransaction, settingsToRows, subscriptionToRow, TAB_KEYS, TABS, transactionToRow, wholeTab,
  type Cell, type Row, type TabKey,
} from "@/lib/sheet-schema";
import type { BalanceSnapshot, Dataset, Locale, Mutation, Transaction } from "@/lib/types";
import { byDate, uid } from "@/lib/utils";
import { gfetch, GoogleApiError, googleErrorCode, type GoogleErrorCode } from "./google";
import { whileMarked } from "./sheet-mark";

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

/** Whether the spreadsheet is in Drive's trash; throws when the app can't reach it at all */
const isTrashed = async (token: string, id: string) => !!(await gfetch<{ trashed?: boolean }>(token, `${DRIVE}/${id}?fields=trashed`)).trashed;

/**
 * Google Sheets answers a bare 403 "The caller does not have permission" for different causes, and a 404 without
 * saying where the file went. Find the likely one so the user can be told what to do: a full Drive (Google then
 * refuses edits to the owner's files), or a spreadsheet that's in the trash or out of the app's reach (deleted
 * for good, or the app's access removed in the Google account). Otherwise the error is returned unchanged.
 */
export async function explainRefusal(token: string, id: string, err: GoogleApiError): Promise<GoogleApiError> {
  const refused = googleErrorCode(err) === "access";
  if (!refused && (err.status !== 404 || err.reason === "inTrash")) return err;
  const because = (reason: string) => new GoogleApiError(err.status, err.message, reason);
  if (refused) {
    try {
      const { storageQuota: q } = await gfetch<{ storageQuota?: { limit?: string; usage?: string } }>(token, `${DRIVE_ABOUT}?fields=storageQuota`);
      // no limit: unlimited storage
      if (q?.limit && Number(q.usage) >= Number(q.limit)) return because("storageQuotaExceeded");
    } catch {
      /* can't tell from here — check the file itself */
    }
  }
  try {
    if (await isTrashed(token, id)) return because("inTrash");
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
/** The range of a tab's first row */
const headerRange = (tab: TabKey) => rowRange(tab, 1);

/** The spreadsheet was changed by hand, and reading it as it is would show the wrong things */
const badLayout = (problem: LayoutProblem) => new GoogleApiError(400, `The spreadsheet's layout was changed: ${JSON.stringify(problem)}`, undefined, problem);

function checkHeader(tab: TabKey, row: Row = []) {
  const problem = headerProblem(tab, row);
  if (problem) throw badLayout(problem);
}

const post = <T>(token: string, url: string, body: unknown) => gfetch<T>(token, url, { method: "POST", body: JSON.stringify(body) });

/** Changes to the spreadsheet itself (tabs, formats, rows and columns removed), in one go */
const changeSheet = <T>(token: string, id: string, requests: unknown[]) => post<T>(token, `${SHEETS}/${id}:batchUpdate`, { requests });

const addTab = (tab: TabKey) => ({ addSheet: { properties: { title: TABS[tab].title, gridProperties: { frozenRowCount: 1 } } } });

/** `start` and `end` count from 0, the end not included */
const removeLines = (sheetId: number, dimension: "ROWS" | "COLUMNS", start: number, end: number) => ({
  deleteDimension: { range: { sheetId, dimension, startIndex: start, endIndex: end } },
});

/** Values to write, from the first cell of `range` */
interface Written {
  range: string;
  values: Row[];
}

/** The rows a new tab comes with */
const NEW_TAB_ROWS = 1000;
/** Past this many characters it's years of expenses: Google may take a while over it, up to three minutes by its own limit */
const LONG = 1_000_000;
const LONG_MS = 150_000;

/** The number of the last row it reaches */
const lastRowOf = ({ range, values }: Written) => Number(/!\D+(\d+)/.exec(range)![1]) + values.length - 1;

/** Adds rows to the tabs these don't fit in. (Only what's appended makes its own room.) */
async function makeRoom(token: string, id: string, data: Written[]) {
  const { sheets } = await gfetch<{ sheets: { properties: { sheetId: number; title: string; gridProperties?: { rowCount?: number } } }[] }>(
    token,
    `${SHEETS}/${id}?fields=sheets.properties(sheetId,title,gridProperties.rowCount)`,
  );
  const missing = sheets.flatMap(({ properties: { sheetId, title, gridProperties } }) => {
    const last = Math.max(0, ...data.filter((d) => d.range.startsWith(`${title}!`)).map(lastRowOf));
    const length = last - (gridProperties?.rowCount ?? NEW_TAB_ROWS);
    return length > 0 ? [{ appendDimension: { sheetId, dimension: "ROWS", length } }] : [];
  });
  if (missing.length) await changeSheet(token, id, missing);
}

/** In one request, however long: either all of it is there, or nothing changed. */
async function writeValues(token: string, id: string, data: Written[]) {
  const nonEmpty = data.filter((d) => d.values.length);
  if (!nonEmpty.length) return;
  // RAW keeps "=..." descriptions as text (no formula injection) and ISO dates as text.
  const body = JSON.stringify({ valueInputOption: "RAW", data: nonEmpty });
  const send = () => gfetch(token, `${SHEETS}/${id}/values:batchUpdate`, { method: "POST", body, ...(body.length > LONG && { signal: AbortSignal.timeout(LONG_MS) }) });
  if (nonEmpty.some((d) => lastRowOf(d) > NEW_TAB_ROWS)) await makeRoom(token, id, nonEmpty);
  try {
    await send();
  } catch (err) {
    // a tab whose empty rows were deleted by hand has less room than a new one
    if (!(err instanceof GoogleApiError) || err.status !== 400 || !/grid limits/i.test(err.message)) throw err;
    await makeRoom(token, id, nonEmpty);
    await send();
  }
}

/** The cells of several ranges, in their order. `options`: how values are given back */
async function readValues(token: string, id: string, ranges: string[], options = ""): Promise<Row[][]> {
  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join("&");
  const { valueRanges } = await gfetch<{ valueRanges: { values?: Row[] }[] }>(token, `${SHEETS}/${id}/values:batchGet?${query}${options}`);
  // Google leaves out `values` when all the cells are empty
  return ranges.map((_, i) => valueRanges[i]?.values ?? []);
}

/** The data rows of these tabs. Read along with their headers, to be sure every column is where it should be. */
async function readTabs<K extends TabKey>(token: string, id: string, tabs: readonly K[]): Promise<Record<K, Row[]>> {
  const values = await readValues(token, id, tabs.map(wholeTab), "&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER");
  tabs.forEach((tab, i) => checkHeader(tab, values[i][0]));
  return Object.fromEntries(tabs.map((tab, i) => [tab, values[i].slice(1)])) as Record<K, Row[]>;
}

/** `rows` over all of a tab's, `before`: with blanks over the ones left at the end, and every cell given, or the ones left out would keep what they had */
function overTab(tab: TabKey, rows: Row[], before: Row[]) {
  const length = Math.max(rows.length, before.length);
  return { range: tabRange(tab, `A${FIRST_ROW}`), values: Array.from({ length }, (_, n) => TABS[tab].headers.map((_, i) => rows[n]?.[i] ?? "")) };
}

/**
 * Writes these tabs again from their first row, whatever was in them. All in one request, over the rows there.
 * Never cleared first: when Google fails right after that, or the connection does, everything in them would be gone.
 * `current`: their rows as they are, when they've been read already.
 */
async function replaceTabs(token: string, id: string, data: Partial<Record<TabKey, Row[]>>, current?: Partial<Record<TabKey, Row[]>>) {
  const tabs = Object.keys(data) as TabKey[];
  const unread = tabs.filter((tab) => !current?.[tab]);
  const before = { ...current, ...(unread.length ? await readTabs(token, id, unread) : {}) };
  await writeValues(token, id, tabs.map((tab) => overTab(tab, data[tab]!, before[tab]!)));
}

/** Rows with some of their cells changed, by header, and the rest left as it is: also rows nothing here can read, which would be lost if they were written again from what was read */
const withCells = <K extends TabKey>(tab: K, rows: Row[], change: Partial<Record<(typeof TABS)[K]["headers"][number], (cell: Cell, row: Row) => Cell>>): Row[] => {
  const byColumn = new Map(Object.entries(change).map(([header, to]) => [columnOf(tab, header as (typeof TABS)[K]["headers"][number]), to as (cell: Cell, row: Row) => Cell]));
  return rows.map((row) => row.map((cell, i) => byColumn.get(i)?.(cell, row) ?? cell));
};

/** One column of a tab with its cells changed: only it is written, so years of expenses still go in one request. None when that changes nothing. */
function changedColumn<K extends TabKey>(tab: K, rows: Row[], header: (typeof TABS)[K]["headers"][number], to: (cell: Cell, row: Row) => Cell): Written[] {
  const column = columnOf(tab, header);
  const cells = rows.map((row) => to(row[column], row));
  if (cells.every((cell, i) => cell === rows[i][column])) return [];
  return [{ range: tabRange(tab, `${colLetter(column + 1)}${FIRST_ROW}`), values: cells.map((cell) => [cell ?? ""]) }];
}

/** The number Google knows a tab by, for the requests that don't take its name */
async function sheetIdOf(token: string, id: string, tab: TabKey): Promise<number> {
  const meta = await gfetch<{ sheets: { properties: { sheetId: number; title: string } }[] }>(token, `${SHEETS}/${id}?fields=sheets.properties`);
  const found = meta.sheets.find((s) => s.properties.title === TABS[tab].title);
  if (!found) throw badLayout({ kind: "missing", tab: TABS[tab].title });
  return found.properties.sheetId;
}

// ---------------------------------------------------------------------------
// Records: rows found by the id in their first column
// ---------------------------------------------------------------------------

/** The first cell of a row, as text: a record's id, or a budget line's month */
const firstCell = (row: Row | undefined) => String(row?.[0] ?? "");

/** Every record's id, in the order of the rows: the first one is on row FIRST_ROW */
async function readIds(token: string, id: string, tab: TabKey): Promise<string[]> {
  const [header, ids] = await readValues(token, id, [headerRange(tab), tabRange(tab, "A2:A")]);
  checkHeader(tab, header[0]);
  return ids.map(firstCell);
}

/** The row of each record. One that's there twice (see `once` in sheet-schema.ts) is on its first. */
function rowsById(ids: string[]): Map<string, number> {
  const rows = new Map<string, number>();
  ids.forEach((recordId, i) => rows.has(recordId) || rows.set(recordId, i + FIRST_ROW));
  return rows;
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

/** Writes a record over its row, or at the end when it's new. `there`: it's one that was there already */
async function upsertRecord(token: string, id: string, tab: TabKey, row: Row, there = false) {
  const find = async () => rowsById(await readIds(token, id, tab)).get(firstCell(row));
  const add = () => appendRows(token, id, tab, [row]);
  if (!there && (await find()) === undefined) return add();
  await onItsOwn(token, id, async () => {
    const n = await find();
    if (n === undefined) return add();
    await gfetch(token, `${SHEETS}/${id}/values/${encodeURIComponent(rowRange(tab, n))}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [row] }) });
  });
}

/** The tabs records are deleted from one by one, and the column that tells two with the same id apart (markOf) */
const MARKED_BY = { transactions: "createdAt", moneyIn: "createdAt", goals: "createdAt", plans: "createdAt", subscriptions: "name", accounts: "name" } as const;

/**
 * A record that's there twice goes from both rows, or it would come back. Another one that only has its id (see sharedIds)
 * isn't it, and stays.
 */
async function deleteRecords<K extends keyof typeof MARKED_BY>(token: string, id: string, tab: K, recordIds: string[]) {
  const column = colLetter((columnOf as (tab: TabKey, header: string) => number)(tab, MARKED_BY[tab]) + 1);
  const [header, ids, marks] = await readValues(token, id, [headerRange(tab), tabRange(tab, "A2:A"), tabRange(tab, `${column}2:${column}`)]);
  checkHeader(tab, header[0]);
  const wanted = new Map<string, string | null>(recordIds.map((recordId) => [recordId, null]));
  const rows = ids.flatMap((row, i) => {
    const recordId = firstCell(row);
    const mark = wanted.get(recordId);
    if (mark === undefined) return [];
    if (mark === null) wanted.set(recordId, firstCell(marks[i]));
    return mark === null || mark === firstCell(marks[i]) ? [i + FIRST_ROW] : [];
  });
  await deleteRows(token, id, tab, rows);
}

// ---------------------------------------------------------------------------
// Locating / creating the spreadsheet
// ---------------------------------------------------------------------------

/** The app's spreadsheet in this Drive, the last one changed if there are several */
export async function findSpreadsheet(token: string, where: "drive" | "trash" = "drive"): Promise<string | null> {
  const q = `appProperties has { key='${APP_KEY}' and value='${DATA_MARK}' } and trashed = ${where === "trash"}`;
  const res = await gfetch<{ files: { id: string }[] }>(token, `${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&orderBy=modifiedTime%20desc&pageSize=1&spaces=drive`);
  return res.files?.[0]?.id ?? null;
}

/** Takes the spreadsheet out of Drive's trash */
export const restoreSpreadsheet = (token: string, id: string) => gfetch(token, `${DRIVE}/${id}?fields=id`, { method: "PATCH", body: JSON.stringify({ trashed: false }) });

/**
 * A new spreadsheet with everything in it: `data`, or what the app starts with (categories and settings).
 * It's marked as the app's only once it's complete. One left half made (Google failed on the way) would be
 * found at the next sign-in and used as it is, with no categories.
 */
export async function createSpreadsheet(token: string, locale: Locale, ownerName: string, data?: Omit<Dataset, "meta">): Promise<string> {
  const { id } = await post<{ id: string }>(token, `${DRIVE}?fields=id`, {
    name: ownerName ? `Gelbien — ${ownerName}` : "Gelbien — Finance",
    mimeType: "application/vnd.google-apps.spreadsheet",
    description: "Managed by Gelbien. Edit carefully: keep the header row and the id column intact.",
  });
  try {
    await fillSpreadsheet(token, id, data ? datasetToRanges(data) : { ...categoriesToRows(defaultCategories(locale)), settings: settingsToRows(defaultSettings(locale)) });
    await gfetch(token, `${DRIVE}/${id}?fields=id`, { method: "PATCH", body: JSON.stringify({ appProperties: { [APP_KEY]: DATA_MARK } }) });
    return id;
  } catch (err) {
    // nothing of the user's is in it yet: better none than half of one lying around
    await gfetch(token, `${DRIVE}/${id}`, { method: "DELETE" }).catch(() => undefined);
    throw err;
  }
}

/** Gives an empty spreadsheet every tab, their headers and these rows */
async function fillSpreadsheet(token: string, id: string, startsWith: Partial<Record<TabKey, Row[]>>) {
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

  await writeValues(token, id, TAB_KEYS.map((tab) => ({ range: tabRange(tab, "A1"), values: [headerRow(tab), ...(startsWith[tab] ?? [])] })));
}

/**
 * The spreadsheet for someone signing in. A new one is only made for someone new: for anyone else an empty app would
 * look like everything was lost. So one in the trash is still theirs, and so is the one they used in this browser
 * (`remembered`) even if it's out of reach now. The app says so then, and what can be done (see SheetTrouble).
 */
export async function spreadsheetFor(token: string, locale: Locale, ownerName: string, remembered: string | null): Promise<string> {
  return (await findSpreadsheet(token)) ?? (await findSpreadsheet(token, "trash")) ?? remembered ?? (await createSpreadsheet(token, locale, ownerName));
}

// ---------------------------------------------------------------------------
// Sheets made by an older version, or changed by hand
// ---------------------------------------------------------------------------

/** Spreadsheets this server instance has already brought up to date */
const upToDate = new Set<string>();
/** The number of the first tab of each, for the mark to go on (see sheet-mark.ts) */
const firstTab = new Map<string, number>();

/**
 * Runs `work`, which writes over rows by their number or takes some out, while no other server changes the spreadsheet.
 * What only adds rows at the end can do without: nothing moves them. One inside another is part of it: it would wait for
 * itself. `long`: for a write that can take Google a few minutes.
 */
const onItsOwn = <T>(token: string, id: string, work: () => Promise<T>, long = false): Promise<T> =>
  alone.getStore() === id ? work() : whileMarked(token, id, firstTab.get(id), () => alone.run(id, work), long);
/** The spreadsheet that what's running has to itself */
const alone = new AsyncLocalStorage<string>();

/**
 * Runs `work` on a spreadsheet that has every tab it needs. Google not finding something in it (400) can mean it was
 * changed by hand since it was last looked at: looking again says what's wrong, or puts it right.
 */
async function onSheet<T>(token: string, id: string, work: () => Promise<T>): Promise<T> {
  await ensureTabs(token, id);
  try {
    return await work();
  } catch (err) {
    if (!(err instanceof GoogleApiError) || err.status !== 400 || err.problem) throw err;
    upToDate.delete(id);
    await ensureTabs(token, id);
    return work();
  }
}

/**
 * Sheets created by an older version of Gelbien lack tabs and columns added later (e.g. Goals,
 * split expenses). Add any missing tab with its header row, and any missing header cells at the
 * end of an existing tab. One that's missing because it was renamed or deleted isn't added: an empty tab
 * in its place would look like everything in it was lost.
 */
async function ensureTabs(token: string, id: string): Promise<void> {
  if (upToDate.has(id)) return;
  const meta = await gfetch<{ sheets: { properties: { title: string; sheetId: number } }[] }>(token, `${SHEETS}/${id}?fields=sheets.properties.title,sheets.properties.sheetId`);
  if (meta.sheets[0]) firstTab.set(id, meta.sheets[0].properties.sheetId);
  const titles = new Set(meta.sheets.map((s) => s.properties.title));
  const isThere = (tab: TabKey) => titles.has(TABS[tab].title);

  const missing = TAB_KEYS.filter((tab) => !isThere(tab));
  if (missing.length) {
    const problem = tabProblem([...titles], await firstRows(token, id, [...titles].filter((title) => !TAB_KEYS.some((tab) => TABS[tab].title === title))));
    if (problem) throw badLayout(problem);
    await changeSheet(token, id, missing.map(addTab));
    await writeValues(token, id, missing.map((tab) => ({ range: tabRange(tab, "A1"), values: [headerRow(tab)] })));
  }
  const present = TAB_KEYS.filter(isThere);
  if (present.length) await updateHeaders(token, id, present);
  upToDate.add(id);
}

/** The first row of these tabs, which aren't the app's, by their names */
async function firstRows(token: string, id: string, titles: string[]): Promise<Map<string, Row>> {
  if (!titles.length) return new Map();
  // any name can be there: in quotes, with its own quotes doubled
  const rows = await readValues(token, id, titles.map((title) => `'${title.replace(/'/g, "''")}'!A1:Z1`));
  return new Map(titles.map((title, i) => [title, rows[i][0] ?? []]));
}

async function updateHeaders(token: string, id: string, tabs: TabKey[]) {
  const rows = await readValues(token, id, tabs.map(headerRange));
  const headers = new Map(tabs.map((tab, i) => [tab, rows[i][0] ?? []]));

  // A pre-release build had a "tags" column at P of Transactions, dropped again before release:
  // remove it so group / bill line up with the columns above. (Only ever on the developer's sheet.)
  const ofTransactions = headers.get("transactions");
  if (ofTransactions?.[15] === "tags") {
    await changeSheet(token, id, [removeLines(await sheetIdOf(token, id, "transactions"), "COLUMNS", 15, 16)]);
    ofTransactions.splice(15, 1);
  }

  // before anything is added at their end: with a column missing, that would be the wrong place
  for (const tab of tabs) checkHeader(tab, headers.get(tab));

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
  const find = async () => rowsById(await readIds(token, id, "transactions"));
  const before = await find();
  if (!txs.some((t) => before.has(t.id))) return appendTransactions(token, id, txs, before);
  await onItsOwn(token, id, async () => {
    const rowOf = await find();
    await overwriteTransactions(token, id, txs, rowOf);
    await appendTransactions(token, id, txs, rowOf);
  });
}

/**
 * Rewrites the parts of split purchase `group`: updates parts that already have a row, deletes
 * the ones left out, appends the new ones.
 */
async function replaceGroup(token: string, id: string, group: string, txs: Transaction[]) {
  const groupColumn = colLetter(columnOf("transactions", "group") + 1);
  const kept = new Set(txs.map((t) => t.id));
  const look = async () => {
    const [header, ids, groups] = await readValues(token, id, [headerRange("transactions"), tabRange("transactions", "A2:A"), tabRange("transactions", `${groupColumn}2:${groupColumn}`)]);
    checkHeader("transactions", header[0]);
    const rows = ids.map((r, i) => ({ id: firstCell(r), n: i + FIRST_ROW, group: firstCell(groups[i]) }));
    return { rowOf: rowsById(rows.map((r) => r.id)), leftOut: rows.filter((r) => r.group === group && !kept.has(r.id)).map((r) => r.n) };
  };

  const before = await look();
  if (!before.leftOut.length && !txs.some((t) => before.rowOf.has(t.id))) return appendTransactions(token, id, txs, before.rowOf);
  await onItsOwn(token, id, async () => {
    const { rowOf, leftOut } = await look();
    // over their rows first, while the numbers still hold
    await overwriteTransactions(token, id, txs, rowOf);
    await deleteRows(token, id, "transactions", leftOut);
    await appendTransactions(token, id, txs, rowOf);
  });
}

type Change<Op extends Mutation["op"]> = Extract<Mutation, { op: Op }>;

const text = (cell: Cell) => String(cell ?? "").trim();
/** The rows that name a category, a subcategory and a payment method, each in a column of its own */
const NAMING = ["transactions", "subscriptions", "plans"] as const;

async function saveSettings(token: string, id: string, change: Change<"saveSettings">) {
  const before = await readTabs(token, id, ["settings"]);
  const now = rowsToSettings(before.settings, change.settings.locale);
  const { settings, renames } = savedSettings(change, now);
  const written: Written[] = [overTab("settings", settingsToRows(settings), before.settings)];
  // Expenses, recurring payments and commitments name their payment method: that column is rewritten where a name changed. Also
  // when an old name is listed again: a row that still says it (from a device that hadn't heard) isn't the new one's.
  if (renames.size || Object.keys(now.formerPayments).some((name) => settings.paymentMethods.includes(name))) {
    const isNow = paymentNow(now);
    const current = await readTabs(token, id, NAMING);
    const called = (cell: Cell): Cell => {
      const name = isNow(text(cell));
      return renames.get(name) ?? (name === text(cell) ? cell : name);
    };
    written.push(...NAMING.flatMap((tab) => changedColumn(tab, current[tab], "payment", called)));
  }
  // in one request: with the settings there and the names not yet, sending it again would find it done (see renames.ts)
  await writeValues(token, id, written);
}

/**
 * Everything that names a category or subcategory follows, whatever name its row still says: read even when nothing is renamed,
 * since a new category can take a name another one had, and those rows aren't its own.
 */
async function saveCategories(token: string, id: string, change: Change<"saveCategories">) {
  const current = await readTabs(token, id, ["categories", "subcategories", ...NAMING, "budgets", "moneyIn"]);
  const before = rowsToCategories(current.categories, current.subcategories);
  const { categories, renames, subRenames } = savedCategories(change, before);
  const saved = categoriesToRows(categories);

  const now = namesNow(before);
  const rename = (name: string) => renames.find((r) => r.from === now.category(name))?.to ?? now.category(name);
  const called = (cell: Cell): Cell => (rename(text(cell)) === text(cell) ? cell : rename(text(cell)));
  const calledSub = (cell: Cell, category: Cell): Cell => {
    const was = now.category(text(category));
    const sub = now.sub(was, text(cell));
    // keyed by the category's name before this save
    const to = subRenames.find((r) => r.category === was && r.from === sub)?.to ?? sub;
    return to === text(cell) ? cell : to;
  };
  const inBudgets = columnOf("budgets", "category");
  const limitOf = (row: Row, name: string) => row.map((cell, i) => (i === inBudgets ? name : cell));
  const limits = limitsNow(current.budgets, now.category, (row) => text(row[inBudgets]), limitOf).map((row) => limitOf(row, rename(text(row[inBudgets]))));

  await writeValues(token, id, [
    overTab("categories", saved.categories, current.categories),
    overTab("subcategories", saved.subcategories, current.subcategories),
    ...NAMING.flatMap((tab) => [
      ...changedColumn(tab, current[tab], "category", called),
      ...changedColumn(tab, current[tab], "subcategory", (cell, row) => calledSub(cell, row[columnOf(tab, "category")])),
    ]),
    ...(JSON.stringify(limits) === JSON.stringify(current.budgets) ? [] : [overTab("budgets", limits, current.budgets)]),
    ...changedColumn("moneyIn", current.moneyIn, "goes", (cell) => {
      const goes = cellToGoes(text(cell));
      return goes.some((g) => rename(g.category) !== g.category) ? goesToCell(goes.map((g) => ({ ...g, category: rename(g.category) }))) : cell;
    }),
  ]);
}

async function saveBudget(token: string, id: string, { month, lines, income, clearIncome }: Change<"saveBudget">) {
  const current = await readTabs(token, id, ["budgets", "income"]);
  /** The rows a plan for `m` leaves as they are */
  const without = (rows: Row[], m: string) => rows.filter((r) => !replaces(m, planMonth(r[0])));
  const updates: Partial<Record<TabKey, Row[]>> = { budgets: [...without(current.budgets, month), ...limitsToKeep(month, lines).map(budgetToRow)] };
  if (income || clearIncome) {
    const others = clearIncome ? without(current.income, month) : current.income;
    updates.income = income ? [...without(others, income.month), incomeToRow(income)] : others;
  }
  await replaceTabs(token, id, updates, current);
}

/** Drops the account, its balance history, and any goal or plan links to it. */
async function deleteAccount(token: string, id: string, accountId: string) {
  const current = await readTabs(token, id, ["balances", "goals", "plans"]);
  await replaceTabs(token, id, {
    balances: current.balances.filter((r) => firstCell(r) !== accountId),
    goals: withCells("goals", current.goals, { accountIds: (cell) => String(cell ?? "").split("|").filter((a) => a.trim() !== accountId).join("|") }),
    plans: withCells("plans", current.plans, { account: (cell) => (String(cell ?? "").trim() === accountId ? "" : cell) }),
  }, current);
  await deleteRecords(token, id, "accounts", [accountId]);
}

/** Everything there is, for something else (an import, a backup). Rows whose date can't be read stay after the new ones: the user has been told to put them right, not that they'd go. */
async function replaceAll(token: string, id: string, data: Change<"replaceAll">["data"]) {
  const current = await readTabs(token, id, TAB_KEYS);
  const rows = datasetToRanges(data);
  for (const tab of ["transactions", "moneyIn"] as const) rows[tab].push(...rowsWithoutDate(tab, current[tab]).map((n) => current[tab][n - FIRST_ROW]));
  await replaceTabs(token, id, rows, current);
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
  const read = current.balances.map((row) => ({ row, b: rowToBalance(row) }));
  const kept = read.flatMap(({ b }) => (b && !incoming.has(key(b)) ? [b] : []));
  // one that can't be read (its date typed wrong, say) stays there to be put right, after the others
  const unread = read.flatMap(({ row, b }) => (!b && firstCell(row) ? [row] : []));
  await replaceTabs(token, id, { balances: [...[...kept, ...balances].sort(byDate).map(balanceToRow), ...unread] }, current);
}

// ---------------------------------------------------------------------------
// What the API routes use
// ---------------------------------------------------------------------------

/**
 * Two imports used to give their first expenses the same ids, and their recurring payments: changing one of those would
 * change (or delete) the other. From the second on, each gets an id of its own: these are the cells to write.
 */
function sharedIds(tab: "transactions" | "subscriptions", rows: Row[]): { range: string; values: Row[] }[] {
  const marks = new Map<string, string>();
  return rows.flatMap((row, i) => {
    const record = tab === "transactions" ? rowToTransaction(row) : rowToSubscription(row);
    if (!record) return [];
    const mark = markOf(record);
    const first = marks.get(record.id);
    if (first === undefined) marks.set(record.id, mark);
    // the same mark: it's the same one, there twice
    return first === undefined || first === mark ? [] : [{ range: tabRange(tab, `A${i + FIRST_ROW}`), values: [[uid(tab === "transactions" ? "imp" : "imp_sub")]] }];
  });
}

/** The whole dataset, plus `warning` or `problem` when it can be read but the user has to do something about the sheet. */
export async function readDataset(token: string, id: string, locale: Locale): Promise<{ data: Omit<Dataset, "meta">; warning?: GoogleErrorCode; problem?: LayoutProblem }> {
  const readAll = () => readTabs(token, id, TAB_KEYS);
  let warning: GoogleErrorCode | undefined;
  const read = onSheet(token, id, readAll).catch(async (err) => {
    // Adding the columns of a newer version is a write. When Google refuses writes (a full Drive,
    // say) the data can still be read: show it, and say why changes can't be saved.
    if (!(err instanceof GoogleApiError) || err.status !== 403) throw err;
    warning = googleErrorCode(await explainRefusal(token, id, err));
    return readAll();
  });
  // A sheet in the trash still opens, until Google deletes it for good 30 days later: say so while it can be saved.
  // (Not being able to tell isn't worth failing for.)
  const [asRead, trashed] = await Promise.all([read, isTrashed(token, id).catch(() => false)]);
  let rows = asRead;
  if (trashed) {
    // unless there's another one by now (started over on another device): that's the one to use
    if (await findSpreadsheet(token)) throw new GoogleApiError(404, "The spreadsheet is in the trash", "inTrash");
    warning = "trashed";
  }
  const shared = (all: typeof rows) => [...sharedIds("transactions", all.transactions), ...sharedIds("subscriptions", all.subscriptions)];
  if (!warning && shared(rows).length) {
    // read again in turn, so no row moves before its id is written. (Not being able to isn't worth failing for: they stay as they were.)
    rows = await inTurn(id, () =>
      onItsOwn(token, id, async () => {
        await writeValues(token, id, shared(await readAll()));
        return readAll();
      }),
    ).catch(() => asRead);
  }
  return { data: datasetFromRanges(rows, locale), warning, problem: undatedRows(rows) };
}

/** What to put right for the expenses and the money in whose date can't be made out */
function undatedRows(rows: Record<TabKey, Row[]>): LayoutProblem | undefined {
  for (const tab of ["transactions", "moneyIn"] as const) {
    const lines = rowsWithoutDate(tab, rows[tab]);
    if (lines.length) return { kind: "dates", tab: TABS[tab].title, rows: `${lines.slice(0, 5).join(", ")}${lines.length > 5 ? "…" : ""}` };
  }
}

/** The changes going on, by spreadsheet */
const turns = new Map<string, Promise<unknown>>();
/** Longer than a change takes, whatever Google does (PATIENCE_MS in google.ts): past it, whatever it's waiting for isn't coming back */
const LONGEST_TURN_MS = 45_000;

/**
 * Changes to a spreadsheet go one at a time. Each one finds its rows by their number and then writes to them: with another
 * device's deletion in between, they'd have moved, and it would write over someone else's row. A save sent again while its first
 * try is still going would add everything twice. (That's within this server. Between several, see `onItsOwn`; what a save sent
 * twice at once can still leave there is read once, see `once` in sheet-schema.ts.)
 */
async function inTurn<T>(id: string, work: () => Promise<T>): Promise<T> {
  const before = turns.get(id);
  const mine = (async () => {
    if (before) await atMost(before, LONGEST_TURN_MS);
    return work();
  })();
  const over = mine.catch(() => undefined);
  turns.set(id, over);
  try {
    return await mine;
  } finally {
    // the last one in line: nobody waits for it
    if (turns.get(id) === over) turns.delete(id);
  }
}

/** Waits for `p`, but no longer than this */
function atMost(p: Promise<unknown>, ms: number): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise((resolve) => (timer = setTimeout(resolve, ms)))]).finally(() => clearTimeout(timer));
}

/** What only adds rows, unless it's sent again */
const ADDS: ReadonlySet<Mutation["op"]> = new Set(["addTransaction", "addTransactions", "upsertMoneyIn"]);
/** Past this no other change is begun: the app is waiting for an answer, and so are the other devices for their turn */
const ROUND_MS = 10_000;

/**
 * Writes changes to the sheet, in order; `onDone` hears of each one that's in. They can arrive twice (see outbox.ts), so doing
 * one again has to change nothing. What each does is the same as in the app: see applyMutationToDataset (reducer.ts).
 * Several (what waited without a signal) have the spreadsheet to themselves once for all of them: that takes two of the
 * sixty writes Google gives a person each minute, and each on its own would take two more. When they'd take too long the last
 * ones are left, for the app to send again.
 */
export const applyMutations = (token: string, id: string, ms: Mutation[], onDone?: () => void): Promise<void> => {
  let next = 0;
  let until = 0;
  const all = async () => {
    until ||= Date.now() + ROUND_MS;
    while (next < ms.length && (next === 0 || Date.now() < until)) {
      await write(token, id, ms[next]);
      next++;
      onDone?.();
    }
  };
  // one that writes over rows does it by itself (see `write`)
  const once = ms.filter((m) => !ADDS.has(m.op)).length > 1;
  return inTurn(id, () => onSheet(token, id, () => (once ? onItsOwn(token, id, all) : all())));
};
export const applyMutation = (token: string, id: string, m: Mutation): Promise<void> => applyMutations(token, id, [m]);

async function write(token: string, id: string, m: Mutation): Promise<void> {
  const onIts = (work: () => Promise<void>) => onItsOwn(token, id, work);
  switch (m.op) {
    case "addTransaction":
    case "updateTransaction":
      return upsertRecord(token, id, "transactions", transactionToRow(m.tx), m.op === "updateTransaction");
    case "deleteTransaction":
      return onIts(() => deleteRecords(token, id, "transactions", [m.id]));
    case "addTransactions":
      return addTransactions(token, id, m.txs);
    case "deleteTransactions":
      return onIts(() => deleteRecords(token, id, "transactions", m.ids));
    case "saveTransactionGroup":
      return replaceGroup(token, id, m.group, m.txs);
    case "deleteTransactionGroup":
      return replaceGroup(token, id, m.group, []);
    case "saveCategories":
      return onIts(() => saveCategories(token, id, m));
    case "saveBudget":
      return onIts(() => saveBudget(token, id, m));
    case "upsertSubscription":
      return upsertRecord(token, id, "subscriptions", subscriptionToRow(m.sub));
    case "deleteSubscription":
      return onIts(() => deleteRecords(token, id, "subscriptions", [m.id]));
    case "saveSettings":
      return onIts(() => saveSettings(token, id, m));
    case "upsertAccount":
      return upsertRecord(token, id, "accounts", accountToRow(m.account));
    case "deleteAccount":
      return onIts(() => deleteAccount(token, id, m.id));
    case "orderAccounts":
      return onIts(() => orderAccounts(token, id, m.ids));
    case "saveBalances":
      return onIts(() => saveBalances(token, id, m.balances));
    case "upsertGoal":
      return upsertRecord(token, id, "goals", goalToRow(m.goal));
    case "deleteGoal":
      return onIts(() => deleteRecords(token, id, "goals", [m.id]));
    case "upsertPlan":
      return upsertRecord(token, id, "plans", planToRow(m.plan));
    case "deletePlan":
      return onIts(() => deleteRecords(token, id, "plans", [m.id]));
    case "upsertMoneyIn":
      return upsertRecord(token, id, "moneyIn", moneyInToRow(m.entry));
    case "deleteMoneyIn":
      return onIts(() => deleteRecords(token, id, "moneyIn", [m.id]));
    case "replaceAll":
      return onItsOwn(token, id, () => replaceAll(token, id, m.data), true);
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
