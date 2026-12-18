import { BRAND } from "./brand";
import type { Transaction } from "./types";
import { addDays, normalize, todayISO } from "./utils";

/** Black or white, whichever is easier to see on `color` (#rrggbb): light colours, like gold, take the black. */
export function inkOn(color: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.38 ? BRAND.ink : "#ffffff";
}

/**
 * A category's subcategories, the ones used most first (the rest in their own order): the form shows a few
 * and keeps the others one tap away.
 */
export function rankSubcategories(transactions: Transaction[], category: { name: string; subcategories: string[] }): string[] {
  const used = new Map<string, number>();
  for (const t of transactions) if (t.category === category.name && t.subcategory) used.set(t.subcategory, (used.get(t.subcategory) ?? 0) + 1);
  return category.subcategories
    .map((name, i) => ({ name, i, n: used.get(name) ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((s) => s.name);
}

/** The first `few`, with the picked one always among them (in the last place, if it wouldn't be). */
export function withPicked<T>(list: T[], few: number, picked: T | undefined): T[] {
  const shown = list.slice(0, few);
  if (picked === undefined || few < 1 || shown.includes(picked) || !list.includes(picked)) return shown;
  return [...shown.slice(0, few - 1), picked];
}

/** How many lines things of these widths take, wrapping in a box */
export function linesFor(widths: number[], box: number, gap: number): number {
  let lines = widths.length ? 1 : 0;
  let x = 0;
  for (const w of widths) {
    if (x > 0 && x + gap + w > box) {
      lines++;
      x = w;
    } else x += (x > 0 ? gap : 0) + w;
  }
  return lines;
}

/** As many as fit in `lines` lines, leaving room for the button that shows the rest when some don't. */
export function fitInLines(names: string[], picked: string, widthOf: (name: string) => number, more: number, box: number, gap: number, lines: number): string[] {
  for (let n = names.length; n > 0; n--) {
    const shown = withPicked(names, n, picked || undefined);
    const widths = shown.map((s) => Math.min(box, widthOf(s)));
    if (linesFor(n < names.length ? [...widths, more] : widths, box, gap) <= lines) return shown;
  }
  return [];
}

/**
 * Purchases a refund could be for, most recent first: what was bought up to a year back (not a bill, a loan
 * payment or another refund), matching `query` in what it was, the shop, its category or subcategory.
 */
export function refundCandidates(transactions: Transaction[], query = "", today = todayISO(), limit = 60): Transaction[] {
  const from = addDays(today, -365);
  const q = normalize(query);
  return transactions
    .filter((t) => t.amount > 0 && !t.billId && !t.recurring && t.date <= today && t.date >= from)
    .filter((t) => !q || [t.description, t.merchant, t.category, t.subcategory].some((s) => normalize(s).includes(q)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}
