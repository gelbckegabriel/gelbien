/**
 * Where money that came in goes, when that's said (MoneyIn.goes): how much to each category, "" being what's to be saved.
 * Nothing said is automatic: it covers what went over its limit, and what's left is saved (coverOverspending).
 *
 * What a category is given raises its limit in that month, only then: it's more to spend there, not overspending.
 */
import type { MoneyGoes, MoneyIn } from "./types";
import { addTo, amountText, compare, parseAmount, round2, sum, uid } from "./utils";

export interface MoneyUse {
  /** by category */
  given: Record<string, number>;
  /** what covers overspending by itself */
  pool: number;
  /** to be saved whatever happens */
  kept: number;
}

/** Nothing was said about where it goes */
export const isAutomatic = (m: Pick<MoneyIn, "goes">) => m.goes.length === 0;

/** What one entry gives each category: never more than came in, whatever a sheet says */
function givenBy(m: Pick<MoneyIn, "amount" | "goes">): Map<string, number> {
  const out = new Map<string, number>();
  let left = m.amount;
  for (const g of m.goes) {
    const amount = Math.min(left, Math.max(0, g.amount));
    if (!g.category || amount <= 0) continue;
    addTo(out, g.category, amount);
    left -= amount;
  }
  return out;
}

/** Some money in that went to a category, and how much of it */
export interface ExtraSource {
  entry: MoneyIn;
  amount: number;
  /** nobody said so: it covers what went over */
  auto: boolean;
}

/**
 * Where each category's extra money came from, record by record: the ones said to go to it (`given`), then the automatic
 * ones that cover what it went over (`covered`, coverOverspending's, in its order). The first one written down is the first
 * one used, so a new one only covers what the others left, as its ticket says. Each category's add up to what it has.
 */
export function extraSources(entries: MoneyIn[], given: Record<string, number>, covered: ReadonlyMap<string, number>): Map<string, ExtraSource[]> {
  const out = new Map<string, ExtraSource[]>();
  const add = (name: string, source: ExtraSource) => out.set(name, [...(out.get(name) ?? []), source]);
  const inOrder = [...entries].sort((a, b) => compare(a.createdAt || a.date, b.createdAt || b.date) || compare(a.date, b.date) || compare(a.id, b.id));
  for (const entry of inOrder) for (const [name, amount] of givenBy(entry)) if (given[name] > 0) add(name, { entry, amount: round2(amount), auto: false });
  const automatic = inOrder.filter(isAutomatic).map((entry) => ({ entry, left: entry.amount }));
  for (const [name, amount] of covered) {
    let missing = amount;
    for (const a of automatic) {
      const take = round2(Math.min(a.left, missing));
      if (take <= 0) continue;
      add(name, { entry: a.entry, amount: take, auto: true });
      a.left = round2(a.left - take);
      missing = round2(missing - take);
    }
  }
  return out;
}

/** What some money in does, all together. An entry whose parts don't add up (a sheet changed by hand) saves what they leave, and never gives more than came in. */
export function moneyUse(entries: Pick<MoneyIn, "amount" | "goes">[]): MoneyUse {
  const given = new Map<string, number>();
  let pool = 0;
  let kept = 0;
  for (const m of entries) {
    if (isAutomatic(m)) {
      pool += m.amount;
      continue;
    }
    const parts = givenBy(m);
    for (const [name, amount] of parts) addTo(given, name, amount);
    kept += m.amount - sum([...parts.values()], (n) => n);
  }
  return { given: Object.fromEntries([...given].map(([name, n]) => [name, round2(n)])), pool: round2(pool), kept: round2(kept) };
}

// ---------- while it's typed ----------

export const AUTO = "auto";
export const SAVED = "saved";

/** One category and its amount as typed. The first one left empty takes what the others leave. */
export interface GoesLine {
  key: string;
  category: string;
  text: string;
}

export const newLine = (category: string, text = ""): GoesLine => ({ key: uid("g"), category, text });

/** Said to be automatic, all saved, or to some categories */
export interface GoesDraft {
  to: typeof AUTO | typeof SAVED | "categories";
  lines: GoesLine[];
}

export const NO_GOES: GoesDraft = { to: AUTO, lines: [] };

/** What each line comes to out of `total`, what's left to save, and how much they are past it */
export function shareOut(lines: Pick<GoesLine, "text">[], total: number): { amounts: number[]; saved: number; over: number } {
  const typed = lines.map((l) => (l.text.trim() ? round2(Math.max(0, parseAmount(l.text))) : 0));
  const left = round2(total - sum(typed, (n) => n));
  const rest = lines.findIndex((l) => !l.text.trim());
  const amounts = typed.map((n, i) => (i === rest ? Math.max(0, left) : n));
  return { amounts, saved: rest < 0 ? Math.max(0, left) : 0, over: Math.max(0, -left) };
}

/** As it's saved. A category said twice is one, and one with nothing isn't there. */
export function goesOf({ to, lines }: GoesDraft, total: number): MoneyGoes[] {
  if (to === AUTO) return [];
  const { amounts, saved } = shareOut(lines, total);
  const by = new Map<string, number>();
  if (to === "categories") lines.forEach((l, i) => l.category && amounts[i] > 0 && addTo(by, l.category, amounts[i]));
  if (!by.size) return to === SAVED ? [{ category: "", amount: total }] : [];
  return [...[...by].map(([category, amount]) => ({ category, amount: round2(amount) })), ...(saved > 0 ? [{ category: "", amount: saved }] : [])];
}

/** One that was saved, to be changed: when it all went to categories the first is left empty, so it follows the amount */
export function goesDraft({ goes, amount }: Pick<MoneyIn, "goes" | "amount">): GoesDraft {
  const to = goes.filter((g) => g.category);
  if (!to.length) return { to: goes.length ? SAVED : AUTO, lines: [] };
  const all = Math.abs(sum(to, (g) => g.amount) - amount) < 0.005;
  return { to: "categories", lines: to.map((g, i) => newLine(g.category, all && i === 0 ? "" : amountText(g.amount))) };
}

// ---------- in one cell of the sheet: "Leisure:100|saved:50" ----------

/** what's saved, apart from a category that may be called that */
const SAVED_WORD = "(saved)";
const hide = (name: string) => name.replace(/[%|]/g, (c) => encodeURIComponent(c));
const show = (name: string) => name.replace(/%7C/gi, "|").replace(/%25/g, "%");

export const goesToCell = (goes: MoneyGoes[]) => goes.map((g) => `${g.category ? hide(g.category) : SAVED_WORD}:${g.amount}`).join("|");

export function cellToGoes(cell: string): MoneyGoes[] {
  return cell.split("|").flatMap((part) => {
    const at = part.lastIndexOf(":");
    const amount = at < 0 ? 0 : parseAmount(part.slice(at + 1));
    const name = part.slice(0, at).trim();
    return amount > 0 && name ? [{ category: name === SAVED_WORD ? "" : show(name), amount: round2(amount) }] : [];
  });
}
