"use client";

/**
 * Browser-side AI calls (bring-your-own key). Requests go directly from the
 * user's browser to Anthropic or Google — the key never reaches our server.
 * SDKs are imported lazily so they only load when AI is actually used.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Dataset, Locale } from "../types";
import { todayISO } from "../utils";
import type { AiSettings } from "./config";
import { buildFinanceContext, LANGUAGE_NAME } from "./context";
import { AiError } from "./errors";
import type { ChatTurn } from "./turns";

const FALLBACK_BETA = "server-side-fallback-2026-07-01";

function assistantInstructions(locale: Locale) {
  return [
    "You are Gelbien, a warm, sharp personal-finance assistant inside a budgeting app.",
    "You only know what is in the financial snapshot provided; if something isn't in the data, say so instead of guessing.",
    "Ground every claim in the user's real numbers, and do the arithmetic carefully.",
    "Be concise and concrete: short paragraphs or bullet lists, amounts formatted with the currency, no filler.",
    "Suggest practical, specific actions when useful. You are not a licensed financial advisor — don't recommend specific investments or securities.",
    `Always reply in ${LANGUAGE_NAME[locale]}.`,
  ].join("\n");
}

async function anthropic(ai: AiSettings): Promise<Anthropic> {
  const { default: Client } = await import("@anthropic-ai/sdk");
  return new Client({ apiKey: ai.key, dangerouslyAllowBrowser: true, maxRetries: 2 });
}

async function gemini(ai: AiSettings) {
  const { GoogleGenAI } = await import("@google/genai");
  return new GoogleGenAI({ apiKey: ai.key });
}

type Effort = "low" | "medium" | "high";

/** When the model declines, another one answers in the same request (a purchase at a pharmacy can look like something else). Haiku has none to fall back on. */
const fallback = (model: string): { betas?: string[]; fallbacks?: "default" } => (model.startsWith("claude-haiku") ? {} : { betas: [FALLBACK_BETA], fallbacks: "default" });

interface JsonRequest<T> {
  schema: z.ZodType<T>;
  /** what to do, and a picture or PDF to do it with */
  ask: string;
  file?: ReceiptInput;
  /** who the model is */
  system?: string;
  /** the snapshot of the user's finances, after `system`: kept in the provider's cache between requests */
  context?: string;
  effort: Effort;
  /** what it is to say when the model won't */
  refused?: AiError["why"];
  /** stops asking */
  signal?: AbortSignal;
}

/** Asks for an answer in the shape of `schema`, from whichever provider the user has. */
async function askForJson<T>(ai: AiSettings, { schema, ask, file, system, context, effort, refused = "refused", signal }: JsonRequest<T>): Promise<T> {
  if (ai.provider === "anthropic") {
    const client = await anthropic(ai);
    const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
    const format = betaZodOutputFormat(schema);
    const res = await client.beta.messages.create(
      {
        model: ai.model,
        max_tokens: 16000,
        ...(system ? { system: context ? cachedSystem(system, context) : system } : {}),
        messages: [{ role: "user", content: file ? [claudeFile(file), { type: "text", text: ask }] : ask }],
        output_config: { format, effort },
        ...fallback(ai.model),
      },
      { signal },
    );
    if (res.stop_reason === "refusal") throw new AiError(refused);
    // anything else than a normal end (cut short, or it never got to the shape asked for) is a piece of JSON
    if (res.stop_reason !== "end_turn") throw new AiError("unfinished");
    try {
      return format.parse(res.content.map((block) => (block.type === "text" ? block.text : "")).join(""));
    } catch {
      throw new AiError("unfinished");
    }
  }

  const client = await gemini(ai);
  const res = await client.models.generateContent({
    model: ai.model,
    contents: file ? [{ role: "user", parts: [{ inlineData: { mimeType: file.mediaType, data: file.base64 } }, { text: ask }] }] : ask,
    config: {
      ...(system ? { systemInstruction: context ? `${system}\n\n${context}` : system } : {}),
      responseMimeType: "application/json",
      responseJsonSchema: z.toJSONSchema(schema),
      abortSignal: signal,
    },
  });
  try {
    return schema.parse(JSON.parse(res.text ?? ""));
  } catch {
    throw new AiError("unfinished");
  }
}

/** The instructions, then the user's snapshot: the long part, cached so a chat doesn't pay for it every time */
const cachedSystem = (system: string, context: string): Anthropic.Beta.BetaTextBlockParam[] => [
  { type: "text", text: system },
  { type: "text", text: context, cache_control: { type: "ephemeral" } },
];

const claudeFile = ({ mediaType, base64 }: ReceiptInput): Anthropic.Beta.BetaContentBlockParam =>
  mediaType === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: mediaType, data: base64 } }
    : { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } };

/** Throws when the key or the model is no good */
export async function testConnection(ai: AiSettings): Promise<void> {
  if (ai.provider === "anthropic") {
    const client = await anthropic(ai);
    await client.models.retrieve(ai.model);
  } else {
    const client = await gemini(ai);
    await client.models.get({ model: ai.model });
  }
}

// ---------------------------------------------------------------------------
// Category translation
// ---------------------------------------------------------------------------

const categoryTranslationSchema = z.object({
  categories: z.array(
    z.object({
      name: z.string().describe("The category name exactly as given"),
      translation: z.string(),
      subcategories: z.array(
        z.object({
          name: z.string().describe("The subcategory name exactly as given"),
          translation: z.string(),
        }),
      ),
    }),
  ),
});

export interface NameGroup {
  name: string;
  subcategories: string[];
}

/**
 * Translate the user's own category/subcategory labels (built-in ones have fixed translations).
 * Returns original name → translation; names the model skipped are simply absent.
 */
export async function translateCategoryNames(
  ai: AiSettings,
  groups: NameGroup[],
  locale: Locale,
  signal?: AbortSignal,
): Promise<Map<string, { name: string; subcategories: Map<string, string> }>> {
  const language = LANGUAGE_NAME[locale];
  const ask = [
    `Translate these spending categories and their subcategories into ${language}.`,
    "Keep each label short and natural — the way a native speaker would name it in a budgeting app, not a word-for-word translation.",
    "Keep brand names, proper names and acronyms (e.g. Netflix, Costco, TFSA) as they are.",
    `If a label is already in ${language}, return it unchanged.`,
    "Return every category and subcategory given, with its name exactly as given.",
    "",
    JSON.stringify(groups),
  ].join("\n");

  const raw = await askForJson(ai, { schema: categoryTranslationSchema, ask, system: "You translate short labels for a personal-finance budgeting app.", effort: "low", signal });
  return new Map(
    raw.categories.map((c) => [
      c.name,
      { name: c.translation.trim(), subcategories: new Map(c.subcategories.map((s) => [s.name, s.translation.trim()])) },
    ]),
  );
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

/** Answers the last message, a piece at a time through `onText`. */
export async function streamChat(
  ai: AiSettings,
  ds: Dataset,
  locale: Locale,
  history: ChatTurn[],
  onText: (delta: string) => void,
  signal: AbortSignal,
): Promise<void> {
  const context = buildFinanceContext(ds);
  // The (volatile) date goes on the latest user turn, so the cached system prefix stays the same.
  const said = (turn: ChatTurn, i: number) => (i === history.length - 1 && turn.role === "user" ? `Today is ${todayISO()}.\n\n${turn.content}` : turn.content);

  if (ai.provider === "anthropic") {
    const client = await anthropic(ai);
    const stream = client.beta.messages.stream(
      {
        model: ai.model,
        max_tokens: 64000,
        system: cachedSystem(assistantInstructions(locale), context),
        messages: history.map((turn, i) => ({ role: turn.role, content: said(turn, i) })),
        output_config: { effort: "medium" },
        ...fallback(ai.model),
      },
      { signal },
    );
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") onText(event.delta.text);
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") throw new AiError("refused");
    return;
  }

  const client = await gemini(ai);
  const stream = await client.models.generateContentStream({
    model: ai.model,
    contents: history.map((turn, i) => ({ role: turn.role === "assistant" ? "model" : "user", parts: [{ text: said(turn, i) }] })),
    config: { systemInstruction: `${assistantInstructions(locale)}\n\n${context}`, abortSignal: signal },
  });
  for await (const chunk of stream) {
    if (signal.aborted) break;
    const text = chunk.text;
    if (text) onText(text);
  }
}

// ---------------------------------------------------------------------------
// Receipts
// ---------------------------------------------------------------------------

export const RECEIPT_FIELDS = ["amount", "date", "merchant", "description", "category", "subcategory", "payment", "priority"] as const;
export type ReceiptField = (typeof RECEIPT_FIELDS)[number];

function receiptSchema(categories: string[], payments: string[]) {
  return z.object({
    amount: z.number().nullable().describe("Total actually paid, including taxes and tip. Positive number."),
    date: z.string().nullable().describe("Purchase date as YYYY-MM-DD"),
    merchant: z.string().nullable().describe("Store or business name as printed"),
    description: z.string().nullable().describe("Short description of what was bought, max 60 characters"),
    category: z.string().nullable().describe(`Exactly one of: ${categories.join(" | ")}`),
    subcategory: z.string().nullable().describe("Best matching subcategory from the list for the chosen category"),
    payment: z.string().nullable().describe(`Payment method if visible on the receipt, exactly one of: ${payments.join(" | ")}`),
    priority: z.string().nullable().describe("One of: essential | important | superfluous"),
    currency: z.string().nullable().describe("ISO currency code printed on the receipt, if any"),
    uncertain: z.array(z.string()).describe(`Fields you could not read confidently, from: ${RECEIPT_FIELDS.join(", ")}`),
  });
}
export type ReceiptResult = z.infer<ReturnType<typeof receiptSchema>>;

export interface ReceiptInput {
  base64: string;
  mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif" | "application/pdf";
}

/** What a receipt says, to fill in the form with */
export async function parseReceipt(ai: AiSettings, input: ReceiptInput, ds: Dataset, locale: Locale): Promise<ReceiptResult> {
  const cats = ds.categories.filter((c) => !c.archived);
  const schema = receiptSchema(
    cats.map((c) => c.name),
    ds.settings.paymentMethods,
  );
  const catalog = cats.map((c) => `- ${c.name}: ${c.subcategories.join("; ")}`).join("\n");
  const ask = [
    "Extract the purchase from this receipt or invoice for a personal expense tracker.",
    `Today is ${todayISO()}; the user's currency is ${ds.settings.currency}.`,
    "Pick the category and subcategory from this list (use the exact names):",
    catalog,
    `Payment methods available: ${ds.settings.paymentMethods.join(", ")}.`,
    "Priority: essential = needs (rent, groceries, medicine); important = useful but flexible; superfluous = treats and wants.",
    `Write the description in ${LANGUAGE_NAME[locale]}. Use null for anything you cannot find, and list every guessed field in "uncertain".`,
  ].join("\n");

  return askForJson(ai, { schema, ask, file: input, effort: "low", refused: "refusedFile" });
}
