import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import type { Locale } from "@/lib/types";
import { appOrigin, DRIVE_SCOPE, googleConfig, OAUTH_COOKIE } from "@/server/config";
import { decodeIdToken, exchangeCode, GoogleApiError, googleErrorCode, type GoogleErrorCode } from "@/server/google";
import { rememberedSheet, unseal, writeSession } from "@/server/session";
import { spreadsheetFor } from "@/server/sheets";

/** The sign-in as it was started (see ../login) */
interface Flow {
  state: string;
  verifier: string;
  returnTo: string;
  locale: Locale;
}

/** What went wrong with Google that the sign-in page has words for (see its ERRORS). Creating the first spreadsheet needs room in Drive, say. */
const EXPLAINED: GoogleErrorCode[] = ["storage", "api", "setup", "blocked", "rateLimit", "dailyLimit", "unavailable"];

/** What Google sends the user back with when it didn't let them in */
const REFUSED: Record<string, string> = { access_denied: "denied", admin_policy_enforced: "blocked", org_internal: "blocked" };

/** Back from Google: trades the code for tokens, finds or makes the user's spreadsheet, and signs them in. */
export async function GET(request: Request) {
  const origin = appOrigin(request);
  const fail = (code: string) => NextResponse.redirect(`${origin}/login?error=${code}`);
  if (!googleConfig()) return fail("config");

  const url = new URL(request.url);
  const store = await cookies();
  const flow = await unseal<Flow>(store.get(OAUTH_COOKIE)?.value);
  store.delete({ name: OAUTH_COOKIE, path: "/api/auth" });

  const code = url.searchParams.get("code");
  const refused = url.searchParams.get("error");
  if (refused) return fail(REFUSED[refused] ?? "generic");
  if (!flow) {
    // The 10-minute flow cookie is missing: flow expired, or the sign-in started on a different host (localhost vs 127.0.0.1).
    console.error("OAuth callback: flow cookie missing — open the app at the same host as APP_URL / the redirect URI");
    return fail("cookie");
  }
  if (!code || flow.state !== url.searchParams.get("state")) return fail("generic");

  try {
    const tok = await exchangeCode(code, flow.verifier, `${origin}/api/auth/callback`);
    // Google's granular consent lets people untick Drive access — without it there's no database.
    if (!tok.scope.split(" ").includes(DRIVE_SCOPE)) return fail("scope");
    if (!tok.refresh_token || !tok.id_token) return fail("generic");

    const profile = decodeIdToken(tok.id_token);
    const sid = await spreadsheetFor(tok.access_token, flow.locale, profile.name ?? "", await rememberedSheet(profile.sub));
    await writeSession({
      sub: profile.sub,
      email: profile.email,
      name: profile.name ?? profile.email,
      picture: profile.picture ?? "",
      rt: tok.refresh_token,
      at: tok.access_token,
      atExp: Math.floor(Date.now() / 1000) + tok.expires_in,
      sid,
    });
    return NextResponse.redirect(`${origin}${flow.returnTo}`);
  } catch (err) {
    console.error("OAuth callback failed:", err instanceof Error ? err.message : err);
    const code = err instanceof GoogleApiError ? googleErrorCode(err) : "google";
    return fail(EXPLAINED.includes(code) ? code : "generic");
  }
}
