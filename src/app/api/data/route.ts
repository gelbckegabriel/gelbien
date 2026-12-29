import { ZodError } from "zod";
import { asLocale, type Dataset, type Locale } from "@/lib/types";
import { parseMutation } from "@/lib/validation";
import { errorResponse, jsonAnswer, jsonOf, refusal, withGoogle } from "@/server/context";
import { applyMutation, readDataset, sheetUrl } from "@/server/sheets";

/** The app's language: what a new spreadsheet starts with is in it */
const localeOf = (request: Request): Locale => asLocale(new URL(request.url).searchParams.get("locale")) ?? "en";

/** Everything in the user's sheet */
export async function GET(request: Request) {
  try {
    const locale = localeOf(request);
    const dataset = await withGoogle(locale, async ({ accessToken, spreadsheetId }): Promise<Dataset> => {
      const { data, warning, problem } = await readDataset(accessToken, spreadsheetId, locale);
      return { ...data, meta: { source: "google", spreadsheetId, spreadsheetUrl: sheetUrl(spreadsheetId), syncedAt: new Date().toISOString(), warning, problem } };
    });
    return jsonAnswer(request, dataset);
  } catch (err) {
    return errorResponse(err);
  }
}

/** One change (a Mutation) written to it */
export async function POST(request: Request) {
  const refused = await refusal(request);
  if (refused) return refused;
  try {
    const mutation = parseMutation(await jsonOf(request));
    await withGoogle(localeOf(request), ({ accessToken, spreadsheetId }) => applyMutation(accessToken, spreadsheetId, mutation));
    return Response.json({ ok: true, syncedAt: new Date().toISOString() });
  } catch (err) {
    if (err instanceof ZodError) return Response.json({ error: "Invalid data", code: "invalid", issues: err.issues.slice(0, 5) }, { status: 400 });
    return errorResponse(err);
  }
}
