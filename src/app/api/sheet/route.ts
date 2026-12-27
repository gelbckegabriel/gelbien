import { z, ZodError } from "zod";
import { LOCALE_IDS } from "@/lib/types";
import { datasetSchema } from "@/lib/validation";
import { errorResponse, isFromApp, withGoogle } from "@/server/context";
import { createSpreadsheet, findSpreadsheet, restoreSpreadsheet } from "@/server/sheets";

const askedFor = z.discriminatedUnion("do", [
  z.object({ do: z.literal("restore") }),
  // `data`: what the browser still has of the one that's gone; without it, the new one starts empty
  z.object({ do: z.literal("new"), locale: z.enum(LOCALE_IDS), data: datasetSchema.optional() }),
]);

/** When the user's spreadsheet is gone: takes it out of Drive's trash, or makes another. Only ever because they asked (see SheetTrouble). */
export async function POST(request: Request) {
  if (!isFromApp(request)) return Response.json({ error: "Bad request" }, { status: 400 });
  try {
    const wanted = askedFor.parse(await request.json());
    await withGoogle("en", async ({ accessToken, spreadsheetId, ownerName, moveTo }) => {
      if (wanted.do === "restore") return void (await restoreSpreadsheet(accessToken, spreadsheetId));
      // asked for twice, or on another device already: one is enough
      moveTo((await findSpreadsheet(accessToken)) ?? (await createSpreadsheet(accessToken, wanted.locale, ownerName, wanted.data)));
    });
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof ZodError) return Response.json({ error: "Invalid data", code: "invalid", issues: err.issues.slice(0, 5) }, { status: 400 });
    return errorResponse(err);
  }
}
