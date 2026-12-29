import type { MessageKey, TFn } from "../i18n";

/** The model answered, but with nothing to use. What the providers themselves refuse comes with a status instead. */
export class AiError extends Error {
  constructor(public why: "refused" | "refusedFile" | "unfinished") {
    super(why);
  }
}

const BY_WHY: Record<AiError["why"], MessageKey> = { refused: "err.ai.refused", refusedFile: "err.ai.refusedFile", unfinished: "err.ai.unfinished" };

function known(err: unknown): MessageKey | null {
  if (err instanceof AiError) return BY_WHY[err.why];
  const { status, message = "", name = "" } = (err ?? {}) as { status?: number; message?: string; name?: string };
  // Gemini answers a wrong key with a 400
  if (status === 401 || status === 403 || (status === 400 && /api[ _]?key/i.test(message))) return "err.ai.key";
  if (status === 404) return "err.ai.model";
  if (status === 429) return "err.ai.limit";
  if (status === 400 && /credit|billing/i.test(message)) return "err.ai.credit";
  if (status !== undefined && status >= 500) return "err.ai.busy";
  // it never got there: fetch's own error, or what the SDKs make of it
  if (status === undefined && (err instanceof TypeError || name === "TimeoutError" || /connection error|timed out|failed to fetch/i.test(message))) return "err.ai.network";
  return null;
}

/** Why the AI didn't answer, in the app's language, to go inside a sentence. What nobody foresaw is said as the provider said it. */
export function aiErrorReason(err: unknown, t: TFn): string {
  const key = known(err);
  if (key) return t(key);
  const said = (err as Error)?.message || String(err);
  return said.length > 160 ? `${said.slice(0, 160)}…` : said;
}
