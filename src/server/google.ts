import "server-only";
import type { LayoutProblem } from "@/lib/sheet-layout";
import { GOOGLE_SCOPES, googleConfig } from "./config";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export class GoogleApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Google's machine-readable cause, e.g. "storageQuotaExceeded" or "SERVICE_DISABLED". */
    public reason?: string,
    /** what was changed by hand in the spreadsheet, when that's the cause */
    public problem?: LayoutProblem,
  ) {
    super(message);
  }
}

/**
 * Why a call to Google failed, in terms the app can explain to the user (see errorReason on the client):
 * - storage: their Google storage is full, so Drive refuses to create or edit files until they free space
 * - rateLimit, dailyLimit: too many requests, in this minute or today
 * - unavailable: Google is down, or can't be reached from here
 * - api, setup: the Sheets or Drive API is off, or the app's own key is wrong. A deployment problem, not the user's
 * - blocked: their company or school doesn't let apps use Drive
 * - trashed, lost: the spreadsheet is in Drive's trash, or out of the app's reach (deleted for good, or access removed)
 * - sheet: it isn't laid out as the app left it
 * - access, google: refused, or failed, with nothing more to say about it
 */
export type GoogleErrorCode = "storage" | "rateLimit" | "dailyLimit" | "unavailable" | "api" | "setup" | "blocked" | "trashed" | "lost" | "access" | "sheet" | "google";

const BY_REASON: Record<string, GoogleErrorCode> = {
  storageQuotaExceeded: "storage",
  dailyLimitExceeded: "dailyLimit",
  SERVICE_DISABLED: "api",
  accessNotConfigured: "api",
  invalid_client: "setup",
  unauthorized_client: "setup",
  deleted_client: "setup",
  domainPolicy: "blocked",
  admin_policy_enforced: "blocked",
  // ours, set by explainRefusal and readDataset
  inTrash: "trashed",
  fileNotAccessible: "lost",
};

export function googleErrorCode(err: GoogleApiError): GoogleErrorCode {
  const known = BY_REASON[err.reason ?? ""];
  if (known) return known;
  if (/storage quota/i.test(err.message)) return "storage";
  // Sheets answers 429; Drive uses 403 with a rate-limit reason.
  if (err.status === 429 || /rate_?limit|quota/i.test(err.reason ?? "")) return "rateLimit";
  // 409: two changes met in the same spreadsheet, and Google gave this one up
  if (err.status >= 500 || err.status === 409) return "unavailable";
  if (err.status === 403) return "access";
  // e.g. "Unable to parse range" after a tab was renamed or deleted by hand
  if (err.status === 400 || err.status === 404) return "sheet";
  return "google";
}

/** Google usually answers in well under a second. Without an end to it, one call left hanging would hold up every change after it (inTurn in sheets.ts). */
const PATIENCE_MS = 20_000;

/** fetch, but not getting through to Google is one more way for it to fail: the app then tries again later, as when Google is down. */
async function reach(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(PATIENCE_MS), ...init, cache: "no-store" });
  } catch (err) {
    throw new GoogleApiError(503, `Couldn't reach Google: ${err instanceof Error ? err.message : err}`);
  }
}

/** What Google answered. One that was cut short on the way counts as not getting through. */
async function bodyOf<T>(res: Response): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch {
    throw new GoogleApiError(503, "Google's answer was cut short");
  }
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ---------- sign-in: OAuth with PKCE ----------

export function randomToken(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** What Google is told of the verifier at the start; the verifier itself goes with the code, and proves both came from here */
export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/** Google's sign-in page, which sends the user back to `redirectUri` with a code (see exchangeCode) */
export function buildAuthUrl(opts: { redirectUri: string; state: string; challenge: string }): string {
  const cfg = googleConfig();
  if (!cfg) throw new Error("Google OAuth is not configured");
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    // consent is required for Google to hand out a refresh token every time
    prompt: "consent select_account",
    include_granted_scopes: "true",
    state: opts.state,
    code_challenge: opts.challenge,
    code_challenge_method: "S256",
  });
  return `${AUTH_URL}?${params}`;
}

export interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  id_token?: string;
  scope: string;
  token_type: string;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await reach(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  if (res.ok) return bodyOf<TokenResponse>(res);
  const json = await res.json().catch(() => ({}));
  throw new GoogleApiError(res.status, json.error_description || json.error || "Token request failed", json.error);
}

/** The code Google sent the user back with, for the tokens it stands for */
export async function exchangeCode(code: string, verifier: string, redirectUri: string) {
  const cfg = googleConfig()!;
  return tokenRequest({
    code,
    code_verifier: verifier,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
}

export async function refreshAccessToken(refreshToken: string) {
  const cfg = googleConfig()!;
  return tokenRequest({
    refresh_token: refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: "refresh_token",
  });
}

/**
 * Decode the id_token payload. It came straight from Google's token endpoint
 * over TLS in exchange for our client secret, so signature verification is not required.
 */
export function decodeIdToken(idToken: string): { sub: string; email: string; name?: string; picture?: string } {
  const payload = idToken.split(".")[1];
  const json = Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  return JSON.parse(json);
}

// ---------- every other call ----------

/** Authenticated JSON fetch against a Google API. */
export async function gfetch<T>(accessToken: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await reach(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(typeof init.body === "string" ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    // Drive v3 puts the cause in errors[].reason; Sheets v4 in an ErrorInfo entry of details[].
    const reason = json?.error?.errors?.[0]?.reason ?? json?.error?.details?.find((d: { reason?: string }) => d?.reason)?.reason;
    throw new GoogleApiError(res.status, json?.error?.message || `Google API error ${res.status}`, reason);
  }
  if (res.status === 204) return undefined as T;
  return bodyOf<T>(res);
}
