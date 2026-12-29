/**
 * Google, in memory: enough of Sheets, Drive and the sign-in for the server code to run against, reading and
 * writing cells the way the real ones do. For tests only (api.test.ts).
 */
import type { Row } from "@/lib/sheet-schema";

interface Tab {
  sheetId: number;
  rows: Row[];
  /** how many rows it has, empty ones included: nothing can be written past them, only appended */
  rowCount: number;
}
type Spreadsheet = Map<string, Tab>;

interface NamedRange {
  namedRangeId: string;
  name: string;
}

/** The changes to a spreadsheet the app asks for (see changeSheet) */
interface SheetRequest {
  addSheet?: { properties: { title: string } };
  updateSheetProperties?: { properties: { sheetId: number; title: string } };
  addNamedRange?: { namedRange: NamedRange };
  deleteNamedRange?: { namedRangeId: string };
  appendDimension?: { sheetId: number; dimension: "ROWS"; length: number };
  deleteDimension?: { range: { sheetId: number; dimension: "ROWS" | "COLUMNS"; startIndex: number; endIndex: number } };
}
interface Body {
  requests: SheetRequest[];
  data: { range: string; values: Row[] }[];
  values: Row[];
  mimeType: string;
  appProperties?: Record<string, string>;
  trashed?: boolean;
}

export const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const pastTheEnd = (range: string, { rowCount }: Tab) => answer({ error: { message: `Range (${range}) exceeds grid limits. Max rows: ${rowCount}` } }, 400);
const noRange = (range: string) => answer({ error: { message: `Unable to parse range: ${range}` } }, 400);

/** "Plans!A2:V" → the tab, and where it starts and ends, from 0 (null: as far as there are cells) */
function parseRange(range: string) {
  const [, name, startCol, startRow, endCol, endRow] = /^(.+)!([A-Z]+)(\d+)(?::([A-Z]+)(\d+)?)?$/.exec(range)!;
  const title = /^'.*'$/.test(name) ? name.slice(1, -1).replace(/''/g, "'") : name;
  const column = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  return { title, col: column(startCol), row: Number(startRow) - 1, lastCol: endCol ? column(endCol) : null, lastRow: endRow ? Number(endRow) - 1 : null };
}

/** Like Google: undefined without the tab, and no empty cells at the end of a row, nor empty rows at the end */
function read(book: Spreadsheet, range: string): Row[] | undefined {
  const { title, col, row, lastCol, lastRow } = parseRange(range);
  const rows = book.get(title)?.rows.slice(row, lastRow === null ? undefined : lastRow + 1).map((r) => {
    const cells = Array.from(r.slice(col, lastCol === null ? undefined : lastCol + 1), (c) => c ?? "");
    while (cells.length && cells.at(-1) === "") cells.pop();
    return cells;
  });
  while (rows?.length && !rows.at(-1)!.length) rows.pop();
  return rows;
}

/** false without the tab */
function write(book: Spreadsheet, range: string, values: Row[]): boolean {
  const { title, col, row } = parseRange(range);
  const rows = book.get(title)?.rows;
  if (!rows) return false;
  values.forEach((cells, i) => {
    while (rows.length <= row + i) rows.push([]);
    cells.forEach((c, j) => (rows[row + i][col + j] = c));
  });
  return true;
}

export function fakeGoogle() {
  const books = new Map<string, Spreadsheet>();
  /** the named ranges of each spreadsheet */
  const named = new Map<string, NamedRange[]>();
  /** what's in the user's Drive, and what each file is marked with */
  const files: { id: string; mark: string; trashed: boolean }[] = [];
  /** answers instead of the usual ones (null: the usual one after all) */
  let instead: ((method: string, url: string) => Response | null) | null = null;
  let lastId = 0;

  function change(book: Spreadsheet, { addSheet, updateSheetProperties, appendDimension, deleteDimension }: SheetRequest) {
    const byId = (id: number) => [...book].find(([, tab]) => tab.sheetId === id)!;
    if (addSheet) {
      const sheetId = ++lastId;
      book.set(addSheet.properties.title, { sheetId, rows: [], rowCount: 1000 });
      return { addSheet: { properties: { sheetId } } };
    }
    if (updateSheetProperties) {
      const [title, tab] = byId(updateSheetProperties.properties.sheetId);
      book.delete(title);
      book.set(updateSheetProperties.properties.title, tab);
    }
    if (appendDimension) byId(appendDimension.sheetId)[1].rowCount += appendDimension.length;
    if (deleteDimension) {
      const { sheetId, dimension, startIndex, endIndex } = deleteDimension.range;
      const tab = byId(sheetId)[1];
      const { rows } = tab;
      if (dimension === "ROWS") tab.rowCount -= endIndex - startIndex;
      for (const list of dimension === "ROWS" ? [rows] : rows) list.splice(startIndex, endIndex - startIndex);
    }
    return {};
  }

  /** Like Google: every request goes through, or none of them does. False when one can't: an id or a name that's taken, or that isn't there. */
  function nameRanges(id: string, requests: SheetRequest[]): boolean {
    let ranges = [...(named.get(id) ?? [])];
    for (const { addNamedRange, deleteNamedRange } of requests) {
      const range = addNamedRange?.namedRange;
      if (range && ranges.some((r) => r.namedRangeId === range.namedRangeId || r.name === range.name)) return false;
      if (range) ranges.push(range);
      if (deleteNamedRange && !ranges.some((r) => r.namedRangeId === deleteNamedRange.namedRangeId)) return false;
      if (deleteNamedRange) ranges = ranges.filter((r) => r.namedRangeId !== deleteNamedRange.namedRangeId);
    }
    named.set(id, ranges);
    return true;
  }

  function sheets(method: string, url: URL, body: Body): Response {
    const [, id, what] = /^\/v4\/spreadsheets\/([^/:]+)(.*)$/.exec(decodeURIComponent(url.pathname))!;
    const book = books.get(id);
    if (!book) return answer({ error: { message: "Requested entity was not found." } }, 404);
    if (what === "" && url.searchParams.get("fields")!.startsWith("namedRanges")) return answer({ namedRanges: named.get(id) });
    if (what === "") return answer({ sheets: [...book].map(([title, { sheetId, rowCount }]) => ({ properties: { title, sheetId, gridProperties: { rowCount } } })) });
    if (what === ":batchUpdate" && !nameRanges(id, body.requests)) return answer({ error: { message: "Invalid requests" } }, 400);
    if (what === ":batchUpdate") return answer({ replies: body.requests.map((r) => change(book, r)) });
    if (what === "/values:batchGet") {
      const ranges = url.searchParams.getAll("ranges");
      const missing = ranges.find((r) => !read(book, r));
      return missing ? noRange(missing) : answer({ valueRanges: ranges.map((r) => ({ values: read(book, r) })) });
    }
    if (what === "/values:batchUpdate") {
      // all of it or nothing
      const past = body.data.find((d) => {
        const { title, row } = parseRange(d.range);
        return row + d.values.length > (book.get(title)?.rowCount ?? Infinity);
      });
      if (past) return pastTheEnd(past.range, book.get(parseRange(past.range).title)!);
      const missing = body.data.find((d) => !write(book, d.range, d.values));
      return missing ? noRange(missing.range) : answer({});
    }
    const range = what.slice("/values/".length);
    if (range.endsWith(":append")) {
      const tab = book.get(parseRange(range.slice(0, -":append".length)).title)!;
      tab.rows.push(...body.values);
      tab.rowCount += body.values.length;
      return answer({});
    }
    if (method === "PUT") return write(book, range, body.values) ? answer({}) : noRange(range);
    const values = read(book, range);
    return values ? answer({ values }) : noRange(range);
  }

  function drive(method: string, url: URL, body: Body): Response {
    if (url.pathname.endsWith("/about")) return answer({ storageQuota: { limit: "100", usage: "10" } });
    if (url.pathname.startsWith("/upload/")) return answer({ id: "receipt", webViewLink: "https://drive.google.com/file/d/receipt/view" });
    if (method === "POST") {
      const id = `file-${++lastId}`;
      files.push({ id, mark: body.appProperties?.gelbien ?? "", trashed: false });
      if (body.mimeType.endsWith(".spreadsheet")) books.set(id, new Map([["Sheet1", { sheetId: 0, rows: [], rowCount: 1000 }]]));
      return answer({ id });
    }
    const q = url.searchParams.get("q");
    if (q) return answer({ files: files.filter((f) => q.includes(`value='${f.mark}'`) && q.includes(`trashed = ${f.trashed}`)) });
    const file = files.find((f) => f.id === url.pathname.split("/").at(-1));
    if (!file) return answer({ error: { message: "File not found" } }, 404);
    if (method === "DELETE") {
      files.splice(files.indexOf(file), 1);
      books.delete(file.id);
      return new Response(null, { status: 204 });
    }
    if (method === "PATCH") Object.assign(file, { mark: body.appProperties?.gelbien ?? file.mark, trashed: body.trashed ?? file.trashed });
    return answer({ id: file.id, trashed: file.trashed });
  }

  return {
    books,
    named,
    /** Google answers with this from here on, when it isn't null */
    answerWith: (f: typeof instead) => (instead = f),
    /** Every spreadsheet put in the trash: they can still be opened from there */
    trashEverything: () => files.forEach((f) => (f.trashed = true)),
    /** The spreadsheet deleted for good */
    loseEverything: () => {
      books.clear();
      files.length = 0;
    },
    fetch: async (input: string, init: RequestInit = {}): Promise<Response> => {
      const url = new URL(input);
      const method = init.method ?? "GET";
      const other = instead?.(method, decodeURIComponent(input));
      if (other) return other;
      const body = (typeof init.body === "string" ? JSON.parse(init.body) : null) as Body;
      if (url.host === "sheets.googleapis.com") return sheets(method, url, body);
      if (url.host === "www.googleapis.com") return drive(method, url, body);
      if (url.pathname === "/token") {
        const claims = Buffer.from(JSON.stringify({ sub: "u1", email: "ana@example.com", name: "Ana" })).toString("base64url");
        return answer({ access_token: "at", expires_in: 3600, refresh_token: "rt", id_token: `header.${claims}.signature`, scope: "openid https://www.googleapis.com/auth/drive.file" });
      }
      throw new Error(`unexpected request ${method} ${input}`);
    },
  };
}
