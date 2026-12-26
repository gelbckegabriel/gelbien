import type { Transaction } from "./types";
import { parseAmount, round2, sum, uid } from "./utils";

/** One category of a purchase split across several. Its prices add up to its amount. */
export interface SplitPart {
  key: string;
  /** Row this part was loaded from, reused when saving so an edit doesn't duplicate it */
  txId?: string;
  category: string;
  subcategory: string;
  /** what was bought, in words ("" when not said) */
  what: string;
  /** what its amount is made of, in the order it was typed: one amount, or many prices (a discount is below zero) */
  prices: number[];
}

/**
 * What the whole purchase cost, when that's known: the part `key` takes whatever the others leave of it, so
 * nothing has to be worked out by hand. Without it, the parts are what they are and the total is their sum.
 */
export interface SplitTotal {
  key: string;
  /** as typed */
  text: string;
}

export interface Split {
  parts: SplitPart[];
  total: SplitTotal | null;
}

export const newPart = (category = "", subcategory = "", prices: number[] = [], what = "", txId?: string): SplitPart => ({ key: uid("p"), txId, category, subcategory, what, prices });

const add = (prices: number[]) => round2(sum(prices, (n) => n));
export const partTotal = (p: SplitPart) => add(p.prices);
export const sumOfParts = (parts: SplitPart[]) => round2(sum(parts, partTotal));
/** What the parts other than the one that takes the rest add up to */
const sumOfOthers = (parts: SplitPart[], total: SplitTotal) => sumOfParts(parts.filter((p) => p.key !== total.key));

/** How much the other parts add up to past the total: 0 when they fit in it. */
export function overTotal(parts: SplitPart[], total: SplitTotal | null): number {
  if (!total) return 0;
  return Math.max(0, round2(sumOfOthers(parts, total) - parseAmount(total.text)));
}

/** The parts, with the one that takes the rest brought up to date. */
export function withRest(parts: SplitPart[], total: SplitTotal | null): SplitPart[] {
  if (!total) return parts;
  const rest = Math.max(0, round2(parseAmount(total.text) - sumOfOthers(parts, total)));
  return parts.map((p) => (p.key === total.key ? { ...p, prices: rest ? [rest] : [] } : p));
}

/** A part gone: if it took the rest, the first of the others that can does instead (one added up from prices can't). */
export function withoutPart(parts: SplitPart[], total: SplitTotal | null, key: string): Split {
  const left = parts.filter((p) => p.key !== key);
  const taker = total?.key === key ? left.find((p) => p.prices.length < 2)?.key : total?.key;
  const next = total && taker ? { ...total, key: taker } : null;
  return { parts: withRest(left, next), total: next };
}

/** `prices` with `n` put in at `at`. Nothing typed isn't a price. */
export const putPrice = (prices: number[], at: number, n: number): number[] => (n ? [...prices.slice(0, at), round2(n), ...prices.slice(at)] : prices);

/** A part with these prices. Typed into the one that took the rest, the total is what they all add up to from here on. */
export function withPrices({ parts, total }: Split, key: string, prices: number[]): Split {
  const next = total?.key === key ? null : total;
  return { parts: withRest(parts.map((p) => (p.key === key ? { ...p, prices } : p)), next), total: next };
}

/** A price being changed: where it is */
export interface PriceAt {
  part: string;
  at: number;
}

/**
 * A price from the till put in the part `to`: a new one after the others, or the one that was being changed,
 * in the place it had (or moved here, when it was in the wrong category). Changed to nothing, it's gone.
 */
export function placePrice(split: Split, to: string, n: number, changing: PriceAt | null): Split {
  // what the rest came to isn't a price anyone typed
  const own = (key: string) => (split.total?.key === key ? [] : (split.parts.find((p) => p.key === key)?.prices ?? []));
  let next = split;
  if (changing) {
    const others = own(changing.part).filter((_, i) => i !== changing.at);
    if (changing.part === to) return withPrices(next, to, putPrice(others, changing.at, n));
    if (!n) return split;
    next = withPrices(next, changing.part, others);
  }
  return n ? withPrices(next, to, [...own(to), round2(n)]) : next;
}

/** What a saved expense was added up from. Changed since (in the sheet, say), its prices say nothing about it anymore. */
export function pricesOf(tx: Pick<Transaction, "amount" | "prices">): number[] {
  const amount = round2(Math.abs(tx.amount));
  if (tx.prices.length > 1 && add(tx.prices) === amount) return tx.prices;
  return amount ? [amount] : [];
}

/** What's saved of them: one price is just the amount. */
export const keptPrices = (prices: number[]): number[] => (prices.length > 1 ? prices : []);

/** What's typed on the till after one more key: a digit, the decimal sign (`sep`), "-" for a discount, or "<" to take one back. */
export function typeKey(text: string, key: string, sep = "."): string {
  if (key === "<") return text.slice(0, -1).replace(/^-$/, "");
  if (key === "-") return text.startsWith("-") ? text.slice(1) : `-${text}`;
  const [, sign, digits] = /^(-?)(.*)$/.exec(text)!;
  if (key === sep) return digits.includes(sep) ? text : `${sign}${digits || "0"}${sep}`;
  const [whole, cents] = digits.split(sep);
  if (cents !== undefined ? cents.length >= 2 : whole.length >= 6) return text;
  return digits === "0" ? sign + key : text + key;
}

/** What was typed into a price, cut at every "+" (and at a "-" after a number: a discount): all but the last are done. */
export const cutPrices = (text: string): string[] => text.replace(/(\d)\s*-/g, "$1+-").split("+");
