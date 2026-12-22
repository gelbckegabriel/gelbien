/**
 * Links that open the entry ticket with what a phone's automation knows already (the guide's "Automations"):
 *   /add#amount=12.50&merchant=Tim Hortons&card=Visa
 * They only fill in the form: nothing is saved until the user does. After the "#" by choice: that part of an
 * address never leaves the phone, so what was bought isn't in any server's logs ("?" works as well).
 *
 * What comes in is whatever a phone or a bank writes ("CA$12.50", "TIM HORTONS #1234"), often put into the
 * address as it is, so reading it is forgiving.
 */
import { knownMerchants } from "./finance";
import type { Dataset } from "./types";
import { isValidISODate, normalize, parseAmount, round2, todayISO } from "./utils";

export const ENTRY_PATH = "/add";
const KEYS = ["amount", "merchant", "card", "date", "text", "in"] as const;
type EntryLink = Partial<Record<(typeof KEYS)[number], string>>;

/** What the ticket opens with; "" is what the link didn't say (or nothing here could make out) */
export interface EntryPrefill {
  amount: string;
  merchant: string;
  /** one of the user's payment methods */
  payment: string;
  date: string;
  moneyIn: boolean;
  /** the parameters it came from, to come back to after signing in */
  link: string;
}

function decode(s: string, plus = true): string {
  let out = plus ? s.replace(/\+/g, " ") : s;
  // twice: some apps encode what was encoded already
  for (let i = 0; i < 2 && /%[0-9a-f]{2}/i.test(out); i++) {
    try {
      out = decodeURIComponent(out);
    } catch {
      break;
    }
  }
  return out.trim();
}

/**
 * Reads the address's parameters. An "&" or "#" inside a name that wasn't encoded ("A&W #12") stays in it.
 * They can also come encoded all together, "=" and "&" included: that's what the guide's steps make.
 */
export function readEntryLink(search: string, hash: string): EntryLink {
  const out: EntryLink = {};
  const key = (part: string) => KEYS.find((k) => part.toLowerCase().startsWith(`${k}=`));
  const whole = hash.length > 1 ? hash.slice(1) : search.slice(1);
  if (/^[a-z]+%(?:25)?3d/i.test(whole)) return readEntryLink("", `#${decode(whole, false)}`);
  let last: (typeof KEYS)[number] | null = null;
  const raw: EntryLink = {};
  const inHash = hash.slice(1).split("&").some(key);
  for (const part of [...search.slice(1).split("&"), ...(inHash ? hash.slice(1).split("&") : [])]) {
    const k = key(part);
    if (k) raw[(last = k)] = part.slice(k.length + 1);
    else if (last && part) raw[last] += `&${part}`;
  }
  if (last && !inHash && hash) raw[last] += hash;
  for (const k of KEYS) if (raw[k]) out[k] = decode(raw[k]);
  return out;
}

const NUMBER = String.raw`\d{1,3}(?:[ \u00a0\u202f'’]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d+)*`;
const SIGN = String.raw`(?:[$€£¥]|\b(?:CAD|USD|BRL|EUR|GBP|AUD|MXN)\b)`;
const WITH_SIGN = new RegExp(`${SIGN}\\s*(${NUMBER})|(${NUMBER})\\s*${SIGN}`, "i");
const WITH_CENTS = new RegExp(String.raw`(?<![\d.,])((?:\d{1,3}(?:[ \u00a0\u202f'’.,]\d{3})+|\d+)[.,]\d{2})(?![\d.,]*\d)`);

/** The amount in a text: the number beside a currency, else one with cents. A lone number only `alone`. */
function amountIn(text: string, alone: boolean): number {
  const money = WITH_SIGN.exec(text);
  const found = money?.[1] ?? money?.[2] ?? WITH_CENTS.exec(text)?.[1] ?? (alone ? new RegExp(NUMBER).exec(text)?.[0] : undefined);
  return round2(parseAmount(found?.replace(/[^\d.,]/g, "") ?? ""));
}

/** Letters and digits only, words apart: "T.H. #12" → "t h 12" */
const words = (s: string) => normalize(s).replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * A shop the way it's called here. What a card machine sends is in capitals, with a branch number, maybe a
 * city: one you've been to is recognised by how it starts; a new one is tidied up.
 */
export function shopName(raw: string, known: readonly string[]): string {
  const name = raw.replace(/\s+/g, " ").replace(/^(?:sq|tst|sp|pp|paypal|ls)\s?\*\s?/i, "").trim();
  const said = words(name);
  if (!said) return "";
  let best = "";
  for (const k of known) {
    const w = words(k);
    if (w === said) return k;
    if (w.length >= 4 && w.length > words(best).length && `${said} `.startsWith(`${w} `)) best = k;
  }
  if (best) return best;
  const tidy = name.replace(/\s*(?:#\s*\w*\d\w*|\bno\.?\s*\d+|\s\d{3,})\b.*$/i, "").trim() || name;
  if (tidy !== tidy.toUpperCase() || tidy.length <= 4) return tidy;
  return tidy.toLowerCase().replace(/(^|[\s\-/&.])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
}

/** The shop in a bank's message: one you've been to, else what comes after "at" */
function shopIn(text: string, known: readonly string[]): string {
  const said = ` ${words(text)} `;
  const been = known.filter((k) => words(k).length >= 4 && said.includes(` ${words(k)} `)).sort((a, b) => b.length - a.length)[0];
  if (been) return been;
  const at = /(?:^|\s)(?:at|em|chez)\s+(.+?)(?=\s+(?:on|with|for|using|was|em|no dia|com|avec|le|pour)\s|[.,;:!]\s|[.,;:!]?$)/i.exec(text)?.[1];
  // "at 10:42" is a time
  return at && /^\p{L}/u.test(at) ? shopName(at, known) : "";
}

/** The payment method a card's name stands for, when there's no doubt: the same name, or the most words shared */
export function matchPayment(card: string, methods: readonly string[]): string {
  const said = words(card);
  if (!said) return "";
  const same = methods.find((m) => words(m) === said);
  if (same) return same;
  const parts = new Set(said.split(" ").filter((w) => w.length > 2));
  const scored = methods
    .map((m) => ({ m, n: words(m).split(" ").filter((w) => parts.has(w)).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  return scored.length && scored[0].n !== scored[1]?.n ? scored[0].m : "";
}

/** What the ticket opens with, or null for a plain new entry. */
export function entryPrefill(link: EntryLink, ds: Pick<Dataset, "transactions" | "settings">, address: string): EntryPrefill | null {
  const known = knownMerchants(ds.transactions);
  const text = link.text ?? "";
  const amount = (link.amount ? amountIn(link.amount, true) : 0) || (text ? amountIn(text, false) : 0);
  const merchant = shopName(link.merchant ?? "", known) || (text ? shopIn(text, known) : "");
  const payment = matchPayment(link.card ?? "", ds.settings.paymentMethods);
  const day = (link.date ?? "").slice(0, 10);
  const moneyIn = !!link.in && link.in !== "0";
  if (!amount && !merchant && !payment && !day && !moneyIn) return null;
  return { amount: amount ? String(amount) : "", merchant, payment, date: isValidISODate(day) ? day : todayISO(), moneyIn, link: address };
}
