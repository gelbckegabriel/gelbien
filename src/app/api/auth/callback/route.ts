import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import type { Locale } from "@/lib/types";
import { appOrigin, DRIVE_SCOPE, googleConfig, OAUTH_COOKIE } from "@/server/config";
import { decodeIdToken, exchangeCode, isApiDisabled, isStorageFull } from "@/server/google";
import { unseal, writeSession } from "@/server/session";
import { ensureSpreadsheet } from "@/server/sheets";

/** The sign-in as it was started (see ../login) */
interface Flow {
  state: string;
  verifier: string;
  returnTo: string;
  locale: Locale;
}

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
  if (refused) return fail(refused === "access_denied" ? "denied" : "generic");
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
    const sid = await ensureSpreadsheet(tok.access_token, flow.locale, profile.name ?? "");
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
    // Creating the spreadsheet is the first write to a new user's Drive, so a full account fails here.
    if (isStorageFull(err)) return fail("storage");
    if (isApiDisabled(err)) return fail("api");
    return fail("generic");
  }
}
