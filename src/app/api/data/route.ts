import { ZodError } from "zod";
import { asLocale, type Dataset, type Locale } from "@/lib/types";
import { parseChanges } from "@/lib/validation";
import { errorResponse, jsonAnswer, jsonOf, refusal, someoneElse, withGoogle } from "@/server/context";
import { applyMutations, readDataset, sheetUrl } from "@/server/sheets";

/** The app's language: what a new spreadsheet starts with is in it */
const localeOf = (request: Request): Locale => asLocale(new URL(request.url).searchParams.get("locale")) ?? "en";

/** Everything in the user's sheet */
export async function GET(request: Request) {
  const refused = await someoneElse(request);
  if (refused) return refused;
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

/**
 * One change (a Mutation) written to it, or several in order. `done`: how many are in, also when the next one failed. It can be
 * fewer than were sent with nothing wrong: the app sends the rest again (see applyMutations).
 */
export async function POST(request: Request) {
  const refused = await refusal(request);
  if (refused) return refused;
  let done = 0;
  try {
    const { ms, invalid } = parseChanges(await jsonOf(request));
    let sheet = "";
    if (ms.length) {
      await withGoogle(localeOf(request), ({ accessToken, spreadsheetId }) => {
        // tried again with a new login: goes on from there. With another spreadsheet: that one has none of them
        if (spreadsheetId !== sheet) done = 0;
        sheet = spreadsheetId;
        return applyMutations(accessToken, spreadsheetId, ms.slice(done), () => done++);
      });
    }
    if (invalid && done === ms.length) throw invalid;
    return Response.json({ ok: true, done, syncedAt: new Date().toISOString() });
  } catch (err) {
    if (err instanceof ZodError) return Response.json({ error: "Invalid data", code: "invalid", issues: err.issues.slice(0, 5), done }, { status: 400 });
    return errorResponse(err, done);
  }
}
