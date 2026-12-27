import { ZodError } from "zod";
import { asLocale, type Dataset, type Locale } from "@/lib/types";
import { parseMutation } from "@/lib/validation";
import { errorResponse, isFromApp, withGoogle } from "@/server/context";
import { readSession } from "@/server/session";
import { applyMutation, readDataset, sheetUrl } from "@/server/sheets";

/** The app's language: what a new spreadsheet starts with is in it */
const localeOf = (request: Request): Locale => asLocale(new URL(request.url).searchParams.get("locale")) ?? "en";

/** Everything in the user's sheet */
export async function GET(request: Request) {
  try {
    const locale = localeOf(request);
    const dataset = await withGoogle(locale, async ({ accessToken, spreadsheetId }): Promise<Dataset> => {
      const { data, warning } = await readDataset(accessToken, spreadsheetId, locale);
      return { ...data, meta: { source: "google", spreadsheetId, spreadsheetUrl: sheetUrl(spreadsheetId), syncedAt: new Date().toISOString(), warning } };
    });
    return Response.json(dataset, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}

/** One change (a Mutation) written to it */
export async function POST(request: Request) {
  if (!isFromApp(request)) return Response.json({ error: "Bad request" }, { status: 400 });
  try {
    // A change can wait in the browser for a while (outbox.ts). If someone else has signed in there since, it
    // isn't for their sheet. (Before withGoogle: this isn't a login that expired, so the cookie stays.)
    const user = request.headers.get("x-gelbien-user");
    const session = await readSession();
    if (user && session && session.sub !== user) return Response.json({ error: "Signed in as someone else", code: "user" }, { status: 409 });
    const mutation = parseMutation(await request.json());
    await withGoogle(localeOf(request), ({ accessToken, spreadsheetId }) => applyMutation(accessToken, spreadsheetId, mutation));
    return Response.json({ ok: true, syncedAt: new Date().toISOString() });
  } catch (err) {
    if (err instanceof ZodError) return Response.json({ error: "Invalid data", code: "invalid", issues: err.issues.slice(0, 5) }, { status: 400 });
    return errorResponse(err);
  }
}
