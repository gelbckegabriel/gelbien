/**
 * Whether the spreadsheet still has the layout Gelbien reads (TABS). It's the user's own file, so tabs get
 * renamed and columns moved. Reading it anyway would show no expenses, or amounts of 0, with nothing said:
 * this finds what was changed, so they can be told what to put back. Pure, so it's unit-tested.
 */
import { TAB_KEYS, TABS, type Row, type TabKey } from "./sheet-schema";
import { ISO_DATE, ISO_MONTH } from "./utils";

/** What to put back in the spreadsheet. The app words it (`err.sheet.…`, see errorReason). */
export type LayoutProblem =
  | { kind: "renamed"; tab: string; now: string }
  | { kind: "missing"; tab: string }
  | { kind: "columns"; tab: string; column: string }
  | { kind: "header"; tab: string }
  /** `rows`: their numbers, "57, 60". The rest of the sheet can be used. */
  | { kind: "dates"; tab: string; rows: string };

const text = (row: Row): string[] => row.map((cell) => String(cell ?? "").trim().toLowerCase());
const headersOf = (tab: TabKey): string[] => text([...TABS[tab].headers]);

/**
 * What's wrong with a tab's first row, if anything. A header that was only worded differently (translated, say)
 * is fine, since its column is still where it was. So is one that's not there yet: an older version made the sheet.
 */
export function headerProblem(tab: TabKey, row: Row): LayoutProblem | null {
  const wanted = headersOf(tab);
  const found = text(row);
  const moved = wanted.some((header, i) => found[i] !== header && found.includes(header));
  const title = TABS[tab].title;
  if (moved) return { kind: "columns", tab: title, column: TABS[tab].headers[wanted.findIndex((header, i) => found[i] !== header)] };
  // the row with the names was deleted, and the first record is in its place
  const none = !wanted.some((header, i) => found[i] === header);
  if (none && row.some((cell) => typeof cell === "number" || ISO_DATE.test(String(cell ?? "")) || ISO_MONTH.test(String(cell ?? "")))) return { kind: "header", tab: title };
  return null;
}

/** Whether a tab with another name has this one's columns */
function looksLike(tab: TabKey, row: Row): boolean {
  const wanted = headersOf(tab);
  const found = text(row).slice(0, wanted.length);
  return found.length >= 2 && found.filter((header, i) => header === wanted[i]).length >= found.length * 0.8;
}

/**
 * What's wrong with the tabs there are, if anything. `others`: the first row of each tab that isn't one of ours.
 * New tabs only ever went at the end of TABS, so a sheet made by an older version lacks the last ones. One missing
 * from before those was there once: it was renamed or deleted.
 */
export function tabProblem(titles: string[], others: Map<string, Row>): LayoutProblem | null {
  const isThere = (tab: TabKey) => titles.includes(TABS[tab].title);
  const last = TAB_KEYS.findLastIndex(isThere);
  for (const [i, tab] of TAB_KEYS.entries()) {
    if (isThere(tab)) continue;
    const renamed = [...others].find(([, row]) => looksLike(tab, row));
    if (renamed) return { kind: "renamed", tab: TABS[tab].title, now: renamed[0] };
    if (i < last) return { kind: "missing", tab: TABS[tab].title };
  }
  return null;
}
