import "server-only";
import type { Locale } from "@/lib/types";
import { GoogleApiError, googleErrorCode, refreshAccessToken, type GoogleErrorCode } from "./google";
import { clearSession, readSession, writeSession, type Session } from "./session";
import { explainRefusal, findSpreadsheet, spreadsheetFor } from "./sheets";

/** Nobody is signed in, or Google doesn't accept the login anymore */
class AuthError extends Error {}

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

/** Cheap CSRF guard on top of SameSite=Lax: the app sends this header with every write, and cross-site forms can't. */
export const isFromApp = (request: Request): boolean => request.headers.get("x-gelbien") === "1";

/** The status for a cause, where Google's own would mislead the app: to it 429 and 502 are what can wait (canWait in outbox.ts). */
const STATUS: Partial<Record<GoogleErrorCode, number>> = { rateLimit: 429, dailyLimit: 429, unavailable: 502, setup: 403, blocked: 403 };

/** What a route answers when something went wrong. The app words it for the user by its `code` and `problem` (errors.ts). */
export function errorResponse(err: unknown): Response {
  if (err instanceof AuthError) return Response.json({ error: err.message, code: "auth" }, { status: 401 });
  if (err instanceof GoogleApiError) {
    const code = googleErrorCode(err);
    return Response.json({ error: err.message, code, problem: err.problem }, { status: STATUS[code] ?? err.status });
  }
  console.error(err);
  return Response.json({ error: "Unexpected server error" }, { status: 500 });
}
