import type { MoneyIn, Priority, Transaction } from "./types";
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
  /** how needed it was; until it's picked, whatever is usual for its category (usualPriority) */
  priority?: Priority;
  /** what its amount is made of, in the order it was typed: one amount, or many prices (a discount is below zero). Several of the same are that price as many times (see runsOf). */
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

export const newPart = (category = "", subcategory = "", prices: number[] = [], what = "", txId?: string, priority?: Priority): SplitPart => ({ key: uid("p"), txId, category, subcategory, what, priority, prices });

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

/** A price that comes several times in a row, written "10.00 × 2": where it starts, and how many there are */
export interface Run {
  price: number;
  at: number;
  times: number;
}

/** The prices as they're written: the same one several times in a row is said once. */
export function runsOf(prices: number[]): Run[] {
  const runs: Run[] = [];
  prices.forEach((price, at) => {
    const last = runs.at(-1);
    if (last?.price === price) last.times += 1;
    else runs.push({ price, at, times: 1 });
  });
  return runs;
}

/** The run the price at `at` is in */
export const runAt = (prices: number[], at: number) => runsOf(prices).find((r) => at >= r.at && at < r.at + r.times);

/** `prices` with these put in at `at` */
export const putPrices = (prices: number[], at: number, some: number[]): number[] => (some.length ? [...prices.slice(0, at), ...some, ...prices.slice(at)] : prices);
/** `prices` without the ones being changed */
const without = (prices: number[], { at, times }: Pick<Run, "at" | "times">) => prices.filter((_, i) => i < at || i >= at + times);

/** A part with these prices. Typed into the one that took the rest, the total is what they all add up to from here on. */
export function withPrices({ parts, total }: Split, key: string, prices: number[]): Split {
  const next = total?.key === key ? null : total;
  return { parts: withRest(parts.map((p) => (p.key === key ? { ...p, prices } : p)), next), total: next };
}

/** A price being changed: where it is, and how many of it */
export interface PriceAt {
  part: string;
  at: number;
  times: number;
}

/**
 * What was typed on the till (`typedPrices`) put in the part `to`: after the others, or in the place of the one that
 * was being changed (or moved here, when it was in the wrong category). Changed to nothing, it's gone.
 */
export function placePrices(split: Split, to: string, typed: number[], changing: PriceAt | null): Split {
  // what the rest came to isn't a price anyone typed
  const own = (key: string) => (split.total?.key === key ? [] : (split.parts.find((p) => p.key === key)?.prices ?? []));
  let next = split;
  if (changing) {
    const others = without(own(changing.part), changing);
    if (changing.part === to) return withPrices(next, to, putPrices(others, changing.at, typed));
    if (!typed.length) return split;
    next = withPrices(next, changing.part, others);
  }
  return typed.length ? withPrices(next, to, [...own(to), ...typed]) : next;
}

/** Where the price at `at` is once what was typed took the place of `changing` in the same prices (null: went after them all) */
export const movedTo = (at: number, typed: number[], changing: Pick<Run, "at" | "times"> | null) => (changing && at > changing.at ? at + typed.length - changing.times : at);


/** What a saved expense was added up from. Changed since (in the sheet, say), its prices say nothing about it anymore. */
export function pricesOf(tx: Pick<Transaction | MoneyIn, "amount" | "prices">): number[] {
  const amount = round2(Math.abs(tx.amount));
  if (tx.prices.length > 1 && add(tx.prices) === amount) return tx.prices;
  return amount ? [amount] : [];
}

/** What's saved of them: one price is just the amount. */
export const keptPrices = (prices: number[]): number[] => (prices.length > 1 ? prices : []);

/** Between a price and how many of it there are */
export const TIMES = "×";
const MOST = 99;
// "2 × 3.50", the way a receipt can print it: how many comes first
const isCount = (text: string) => /^-?[1-9]\d?$/.test(text);

/** What a price as it was typed comes to: itself, or as many of it as "10.00×2" says. None when there's no price in it. */
export function typedPrices(text: string): number[] {
  const [first, second = ""] = text.split(TIMES);
  const n = parseAmount(second);
  const [price, times] = isCount(first.trim()) && (/[.,]/.test(second) || n > MOST) ? [Math.sign(parseAmount(first)) * n, Math.abs(parseAmount(first))] : [parseAmount(first), n];
  return price ? Array.from({ length: Math.min(MOST, Math.max(1, Math.trunc(times))) }, () => round2(price)) : [];
}

/**
 * What's typed on the till after one more key: a digit, the decimal sign (`sep`), "-" for a discount, "×" for several
 * of the same, or "<" to take one back.
 */
export function typeKey(text: string, key: string, sep = "."): string {
  if (key === "<") return text.slice(0, -1).replace(/^-$/, "");
  if (key === "-") return text.startsWith("-") ? text.slice(1) : `-${text}`;
  const [first, second] = text.split(TIMES);
  if (key === TIMES) return second === undefined && parseAmount(first) ? first.replace(/[.,]$/, "") + TIMES : text;
  if (second !== undefined) {
    // how many, two digits at most — or the price, after how many
    const price = isCount(first);
    if (!price && (key === sep || (second === "" && key === "0") || second.length >= 2)) return text;
    return first + TIMES + typeKey(second, key, sep);
  }
  const [, sign, digits] = /^(-?)(.*)$/.exec(text)!;
  if (key === sep) return digits.includes(sep) ? text : `${sign}${digits || "0"}${sep}`;
  const [whole, cents] = digits.split(sep);
  if (cents !== undefined ? cents.length >= 2 : whole.length >= 6) return text;
  return digits === "0" ? sign + key : text + key;
}

/** What was typed into a price on a keyboard, where "x" and "*" are "×" too, and cut at every "+" (and at a "-" after a number: a discount): all but the last are done. */
export const cutPrices = (text: string): string[] =>
  text
    .replace(/[x*×]/gi, TIMES)
    .replace(new RegExp(`[^\\d.,+\\-${TIMES}]`, "g"), "")
    .replace(/(\d)-/g, "$1+-")
    .split("+");
