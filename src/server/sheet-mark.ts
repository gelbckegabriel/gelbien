import "server-only";
import { gfetch, GoogleApiError } from "./google";

/**
 * One change at a time to a spreadsheet, whichever server it reached. Changes find their rows by number and then write to
 * them: a row taken out in between, from another device, would leave the wrong one written over. Within a server that's
 * `inTurn` (sheets.ts). Between two of them nothing is shared but the spreadsheet, so that's where it's said: the one
 * that's writing puts a mark in it, a named range, for the second it takes.
 *
 * What makes it work are two things Google promises: a named range can't be added with the id of one that's there, and the
 * requests of a batch all go through or none does. It has to be able to fail without anything being lost by it: a mark
 * whose server is gone is taken over once it's old, and where Google won't have marks at all, changes go on as they would
 * without them.
 */

const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

/** The mark: only one can be there. Its name ends with when it was put */
const MARK = "gelbien_saving";
/** Beside it, one whose id is nobody else's: whoever takes the mark off has to take this one off too, so it's only ever done by one */
const TURN = "gelbien_turn_";

/** Longer than a change takes (LONGEST_TURN_MS in sheets.ts): whoever put it isn't coming back for it */
const OLD_MS = 60_000;
/** On top of that for a whole import: its mark is dated ahead */
const LONG_MS = 120_000;
/** How long one waits for the other. The browser stops waiting at 20 s, and keeps the change to send it again */
const PATIENCE_MS = 8_000;
const PAUSE_MS = 250;
/** Refused this many times with no mark there to explain it: it's not that someone else is writing */
const ENOUGH = 3;

interface NamedRange {
  namedRangeId: string;
  name: string;
}

/** Spreadsheets that took a mark, and the ones that wouldn't, as far as this server knows */
const takesMarks = new Map<string, boolean>();
/** Marks of this server's that couldn't be taken off: nobody is writing under them */
const leftBehind = new Set<string>();

const change = (token: string, id: string, requests: unknown[]) => gfetch(token, `${SHEETS}/${id}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests }) });
const remove = (namedRangeId: string) => ({ deleteNamedRange: { namedRangeId } });

/** Runs `work` while no other server changes the spreadsheet. `sheetId`: any of its tabs, for the mark to be on (none known: there's no mark). */
export async function whileMarked<T>(token: string, id: string, sheetId: number | undefined, work: () => Promise<T>, long = false): Promise<T> {
  const unmark = sheetId === undefined || takesMarks.get(id) === false ? null : await mark(token, id, sheetId, long ? LONG_MS : 0);
  try {
    return await work();
  } finally {
    await unmark?.();
  }
}

/** Puts the mark, waiting for another's to go. Gives back what takes it off; null when there can't be one. */
async function mark(token: string, id: string, sheetId: number, ahead: number): Promise<(() => Promise<void>) | null> {
  const since = Date.now();
  let old: NamedRange[] = [];
  let refused = 0;
  for (;;) {
    const turn = TURN + crypto.randomUUID().replaceAll("-", "");
    // the first cell of the headers, which never go
    const add = (namedRangeId: string, name: string) => ({
      addNamedRange: { namedRange: { namedRangeId, name, range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 } } },
    });
    try {
      await change(token, id, [...old.map((r) => remove(r.namedRangeId)), add(MARK, `${MARK}_${Date.now() + ahead}`), add(turn, turn)]);
      takesMarks.set(id, true);
      return () => unmark(token, id, turn);
    } catch (err) {
      if (!(err instanceof GoogleApiError) || err.status !== 400) {
        // Google may have put the mark, and only its answer got lost: it goes, or the same change sent again would wait
        // for it until it's old
        if (err instanceof GoogleApiError && err.status >= 500) await unmark(token, id, turn, 1);
        // whatever it was would have refused the change itself just the same
        throw err;
      }
    }

    const { namedRanges = [] } = await gfetch<{ namedRanges?: NamedRange[] }>(token, `${SHEETS}/${id}?fields=namedRanges(namedRangeId,name)`);
    const ours = namedRanges.filter((r) => r.namedRangeId === MARK || r.namedRangeId.startsWith(TURN));
    const there = ours.find((r) => r.namedRangeId === MARK);
    const put = Number(/_(\d+)$/.exec(there?.name ?? "")?.[1] ?? 0);
    const abandoned = !!there && (Date.now() - put > OLD_MS || ours.some((r) => leftBehind.has(r.namedRangeId)));
    old = abandoned ? ours : [];
    if (there && !abandoned) {
      refused = 0;
      if (Date.now() - since > PATIENCE_MS) throw new GoogleApiError(409, "Another change to this spreadsheet is still being saved");
    } else if (++refused >= ENOUGH) {
      // one that has taken them before does: this was bad luck, not to be held against the next
      if (!takesMarks.has(id)) takesMarks.set(id, false);
      return null;
    }
    if (!abandoned) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
}

async function unmark(token: string, id: string, turn: string, tries = 2) {
  for (; tries > 0; tries--) {
    try {
      return void (await change(token, id, [remove(turn), remove(MARK)]));
    } catch (err) {
      // not there: it never was, or it took so long that another took it over, and the mark that's there is theirs
      if (err instanceof GoogleApiError && err.status === 400) return;
    }
  }
  leftBehind.add(turn);
}
