import { parseAmount, round2, uid } from "./utils";

export interface SplitItem {
  key: string;
  name: string;
  amount: string;
}

/** One category of a purchase split across several. Its items add up to its amount. */
export interface SplitPart {
  key: string;
  /** Row this part was loaded from, reused when saving so an edit doesn't duplicate it */
  txId?: string;
  category: string;
  subcategory: string;
  items: SplitItem[];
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

export const newItem = (amount = "", name = ""): SplitItem => ({ key: uid("i"), name, amount });
export const newPart = (category = "", subcategory = "", items: SplitItem[] = [newItem()], txId?: string): SplitPart => ({
  key: uid("p"),
  txId,
  category,
  subcategory,
  items,
});

export const partTotal = (p: SplitPart) => round2(p.items.reduce((a, i) => a + parseAmount(i.amount), 0));
export const sumOfParts = (parts: SplitPart[]) => round2(parts.reduce((a, p) => a + partTotal(p), 0));

/** How much the other parts add up to past the total: 0 when they fit in it. */
export function overTotal(parts: SplitPart[], total: SplitTotal | null): number {
  if (!total) return 0;
  return Math.max(0, round2(sumOfParts(parts.filter((p) => p.key !== total.key)) - parseAmount(total.text)));
}

/** 86.4 → "86.40", as it's typed where the app is used (a comma in French and Portuguese) */
export type Write = (n: number) => string;
const plain: Write = (n) => n.toFixed(2);

/** The parts, with the one that takes the rest brought up to date. */
export function withRest(parts: SplitPart[], total: SplitTotal | null, write = plain): SplitPart[] {
  if (!total) return parts;
  const rest = Math.max(0, round2(parseAmount(total.text) - sumOfParts(parts.filter((p) => p.key !== total.key))));
  return parts.map((p) => (p.key === total.key ? { ...p, items: [{ ...p.items[0], amount: rest ? write(rest) : "" }] } : p));
}

/** A part gone: if it took the rest, the first of the others that can does instead (one with items of its own can't). */
export function withoutPart(parts: SplitPart[], total: SplitTotal | null, key: string, write = plain): { parts: SplitPart[]; total: SplitTotal | null } {
  const left = parts.filter((p) => p.key !== key);
  const taker = total?.key === key ? left.find((p) => p.items.length === 1)?.key : total?.key;
  const next = total && taker ? { ...total, key: taker } : null;
  return { parts: withRest(left, next, write), total: next };
}
