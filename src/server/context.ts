import "server-only";
import type { Locale } from "@/lib/types";
import { GoogleApiError, googleErrorCode, refreshAccessToken } from "./google";
import { clearSession, readSession, writeSession, type Session } from "./session";
import { ensureSpreadsheet, explainRefusal } from "./sheets";

/** Nobody is signed in, or Google doesn't accept the login anymore */
class AuthError extends Error {}

interface GoogleContext {
  accessToken: string;
  spreadsheetId: string;
}

/** The session with an access token that works: the one it has while it lasts, else (or with `force`) a new one */
async function freshToken(session: Session, force = false): Promise<Session> {
  const now = Math.floor(Date.now() / 1000);
  if (!force && session.at && session.atExp - 60 > now) return session;
  try {
    const tok = await refreshAccessToken(session.rt);
    return { ...session, at: tok.access_token, atExp: now + tok.expires_in, rt: tok.refresh_token ?? session.rt };
  } catch (err) {
    if (err instanceof GoogleApiError && (err.status === 400 || err.status === 401)) {
      throw new AuthError("Google session expired");
    }
    throw err;
  }
}

/**
 * Resolve the signed-in user's Google context for a route handler, refreshing the
 * access token and (re)locating the spreadsheet as needed, then run `fn`.
 * Retries once on a stale token or a spreadsheet that was deleted from Drive.
 */
export async function withGoogle<T>(locale: Locale, fn: (ctx: GoogleContext) => Promise<T>): Promise<T> {
  try {
    return await withSession(locale, fn);
  } catch (err) {
    // Google no longer accepts this login: the refresh token expired or was revoked, or a request
    // was refused even with a fresh token. Drop the cookie too — while it's there /login treats
    // the user as signed in and sends them straight back here. (Out here, after withSession's own cookie write.)
    if (err instanceof AuthError || (err instanceof GoogleApiError && err.status === 401)) {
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
  const locateSheet = async () => ({ ...session, sid: await ensureSpreadsheet(session.at, locale, session.name) });
  const run = () => fn({ accessToken: session.at, spreadsheetId: session.sid });
  if (!session.sid) session = await locateSheet();

  try {
    return await run();
  } catch (err) {
    if (!(err instanceof GoogleApiError)) throw err;
    if (err.status === 401) session = await freshToken(session, true);
    else if (err.status === 404) session = await locateSheet();
    else throw await explainRefusal(session.at, session.sid, err);
    return await run();
  } finally {
    if (session !== stored) await writeSession(session);
  }
}

/** Cheap CSRF guard on top of SameSite=Lax: the app sends this header with every write, and cross-site forms can't. */
export const isFromApp = (request: Request): boolean => request.headers.get("x-gelbien") === "1";

/** What a route answers when something went wrong. The app words it for the user by its `code` (errors.ts). */
export function errorResponse(err: unknown): Response {
  if (err instanceof AuthError) return Response.json({ error: err.message, code: "auth" }, { status: 401 });
  if (err instanceof GoogleApiError) {
    return Response.json({ error: err.message, code: googleErrorCode(err) }, { status: err.status >= 500 ? 502 : err.status });
  }
  console.error(err);
  return Response.json({ error: "Unexpected server error" }, { status: 500 });
}
