import "server-only";
import { gunzip, gzip, upTo, ZIPPED, ZIP_TYPE } from "@/lib/data/gzip";
import type { Locale } from "@/lib/types";
import { GoogleApiError, googleErrorCode, refreshAccessToken, type GoogleErrorCode } from "./google";
import { clearSession, readSession, writeSession, type Session } from "./session";
import { explainRefusal, findSpreadsheet, spreadsheetFor } from "./sheets";

/** Nobody is signed in, or Google doesn't accept the login anymore */
class AuthError extends Error {}

/** More was sent than anyone has */
class TooLarge extends Error {}

/** What was sent isn't what the app sends, or part of it got lost on the way */
class Unreadable extends Error {}

interface GoogleContext {
  accessToken: string;
  spreadsheetId: string;
  ownerName: string;
  /** From now on this is their spreadsheet */
  moveTo: (spreadsheetId: string) => void;
}

/** The app's own key is wrong, or the user's company blocks it: signing in again changes nothing */
const isNotTheLogin = (err: GoogleApiError) => ["setup", "blocked"].includes(googleErrorCode(err));

/** The session with an access token that works: the one it has while it lasts, else (or with `force`) a new one */
async function freshToken(session: Session, force = false): Promise<Session> {
  const now = Math.floor(Date.now() / 1000);
  if (!force && session.at && session.atExp - 60 > now) return session;
  try {
    const tok = await refreshAccessToken(session.rt);
    return { ...session, at: tok.access_token, atExp: now + tok.expires_in, rt: tok.refresh_token ?? session.rt };
  } catch (err) {
    if (err instanceof GoogleApiError && (err.status === 400 || err.status === 401) && !isNotTheLogin(err)) {
      throw new AuthError("Google session expired");
    }
    throw err;
  }
}

/**
 * Resolve the signed-in user's Google context for a route handler, refreshing the
 * access token as needed, then run `fn`. Retries once with a new token when the one it had is refused, and with
 * their other spreadsheet when this one is gone and there is another. It never makes one: see spreadsheetFor.
 */
export async function withGoogle<T>(locale: Locale, fn: (ctx: GoogleContext) => Promise<T>): Promise<T> {
  try {
    return await withSession(locale, fn);
  } catch (err) {
    // Google no longer accepts this login: the refresh token expired or was revoked, or a request
    // was refused even with a fresh token. Drop the cookie too — while it's there /login treats
    // the user as signed in and sends them straight back here. (Out here, after withSession's own cookie write.)
    if (err instanceof AuthError || (err instanceof GoogleApiError && err.status === 401 && !isNotTheLogin(err))) {
      await clearSession();
      throw err instanceof AuthError ? err : new AuthError("Google session expired");
    }
    throw err;
  }
}

async function withSession<T>(locale: Locale, fn: (ctx: GoogleContext) => Promise<T>): Promise<T> {
  const stored = await readSession();
  if (!stored) throw new AuthError("Not signed in");

  // never changed in place: a new object means there's something new for the cookie
  let session = await freshToken(stored);
  const moveTo = (sid: string) => void (session = { ...session, sid });
  const run = () => fn({ accessToken: session.at, spreadsheetId: session.sid, ownerName: session.name, moveTo });
  if (!session.sid) moveTo(await spreadsheetFor(session.at, locale, session.name, null));

  try {
    return await run();
  } catch (err) {
    if (!(err instanceof GoogleApiError)) throw err;
    if (err.status === 401) session = await freshToken(session, true);
    else {
      const why = await explainRefusal(session.at, session.sid, err);
      // gone, but there may be another by now: this one restored from a copy, or started over on another device
      const other = ["trashed", "lost"].includes(googleErrorCode(why)) ? await findSpreadsheet(session.at) : null;
      if (!other || other === session.sid) throw why;
      moveTo(other);
    }
    return await run();
  } finally {
    if (session !== stored) await writeSession(session);
  }
}

/**
 * What every write is asked first, before anything it brought is read; null when it can go on. Reading comes after there's
 * someone signed in: a few KB can be made to unzip into many MB, and a handful of those at once, from anyone at all, would
 * take all the memory there is. The app sends a header with each one that cross-site forms
 * can't (a cheap CSRF guard, on top of SameSite=Lax), and says who it's from: a page can stay open, or a change wait in the
 * browser (outbox.ts), while someone else signs in there. What it sends then isn't for their Drive. (This isn't a login
 * that expired, so the cookie stays.)
 */
export async function refusal(request: Request): Promise<Response | null> {
  if (request.headers.get("x-gelbien") !== "1") return Response.json({ error: "Bad request" }, { status: 400 });
  if (!(await readSession())) return errorResponse(new AuthError("Not signed in"));
  return someoneElse(request);
}

/** Reading is asked this too: a page left open from before would show their data as its own, and keep it in this browser under the wrong name */
export async function someoneElse(request: Request): Promise<Response | null> {
  const user = request.headers.get("x-gelbien-user");
  const session = await readSession();
  if (user && session && session.sub !== user) return Response.json({ error: "Signed in as someone else", code: "user" }, { status: 409 });
  return null;
}

/**
 * Another site is asking, from the browser of someone who's on it. Every browser says so, and a page can't change it. For what
 * can't be asked for the app's own header (see refusal): copies of the app from before wouldn't send it.
 */
export const fromAnotherSite = (request: Request): boolean => ["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site") ?? "");

/** Far more than anyone's sheet comes to: some 80,000 expenses, and no more than 50,000 are taken (validation.ts) */
const MOST_BYTES = 32 * 1024 * 1024;

/** What a request brought, by `read`; null is that it was too much. Failing to is the request's fault, not the server's */
async function readable<T>(read: () => Promise<T | null>): Promise<T> {
  const what = await read().catch(() => {
    throw new Unreadable("Can't be read");
  });
  if (what === null) throw new TooLarge("Too large");
  return what;
}

/** What a request brought, zipped or not (see gzip.ts) */
export function jsonOf(request: Request): Promise<unknown> {
  const body = request.body ?? new Blob().stream();
  return readable(async () => {
    const text = request.headers.get(ZIPPED) === "1" ? await gunzip(body, MOST_BYTES) : ((await (await upTo(body, MOST_BYTES))?.text()) ?? null);
    // (in a box: `null` is JSON too)
    return text === null ? null : { json: JSON.parse(text) as unknown };
  }).then(({ json }) => json);
}

/** A form with a file of up to `most` bytes in it */
export function formOf(request: Request, most: number): Promise<FormData> {
  const headers = { "Content-Type": request.headers.get("content-type") ?? "" };
  return readable(async () => {
    // there's a little more to it than the file
    const all = await upTo(request.body ?? new Blob().stream(), most + 64 * 1024);
    return all && new Response(all, { headers }).formData();
  });
}

/** `data` as JSON, never cached; zipped, and streamed, for an app that says it can take it (see gzip.ts) */
export function jsonAnswer(request: Request, data: unknown): Response {
  const headers = { "Cache-Control": "no-store" };
  if (request.headers.get(ZIPPED) !== "1") return Response.json(data, { headers });
  return new Response(gzip(JSON.stringify(data)), { headers: { ...headers, "Content-Type": ZIP_TYPE, [ZIPPED]: "1" } });
}

/** The status for a cause, where Google's own would mislead the app: to it 429 and 502 are what can wait (canWait in outbox.ts). */
const STATUS: Partial<Record<GoogleErrorCode, number>> = { rateLimit: 429, dailyLimit: 429, unavailable: 502, setup: 403, blocked: 403 };

/**
 * What a route answers when something went wrong. The app words it for the user by its `code` and `problem` (errors.ts).
 * `done`: how many of the changes it was sent are in the sheet all the same.
 */
export function errorResponse(err: unknown, done = 0): Response {
  if (err instanceof AuthError) return Response.json({ error: err.message, code: "auth", done }, { status: 401 });
  if (err instanceof TooLarge) return Response.json({ error: err.message, code: "invalid", done }, { status: 413 });
  // without a code: "invalid" would have a change that waited thrown away (neverAccepted in outbox.ts), and it may be fine the next time
  if (err instanceof Unreadable) return Response.json({ error: err.message, done }, { status: 400 });
  if (err instanceof GoogleApiError) {
    const code = googleErrorCode(err);
    return Response.json({ error: err.message, code, problem: err.problem, done }, { status: STATUS[code] ?? err.status });
  }
  console.error(err);
  return Response.json({ error: "Unexpected server error", done }, { status: 500 });
}
