import { builtInTranslation, paymentTranslations } from "./defaults";
import type { Category, Locale, Mutation, Settings } from "./types";
import { normalize } from "./utils";

/** A category, subcategory or payment method in the review of their names in another language */
export interface NameRow {
  id: string;
  kind: "category" | "sub" | "payment";
  /** the category it's in, as it's called now ("" for a payment method) */
  category: string;
  from: string;
  /** What it will be called. Blank leaves it as it is. */
  to: string;
  /** what it was translated to; null for one the user created that nothing translated (yet) */
  offered: string | null;
  /** who translated it: it's one of our names, or the AI did. The user's own start with nobody. */
  by: "app" | "ai" | null;
  /** changed by hand: a translation that comes in later leaves it alone */
  edited: boolean;
}

/** A category with what's in it, or the payment methods (no `self`) */
export interface NameGroup {
  id: string;
  self: NameRow | null;
  subs: NameRow[];
}

const PAYMENTS = "\u0001";
const rowId = (category: string, sub?: string) => `${category}\u0000${sub ?? ""}`;

export const nameAfter = (r: NameRow) => r.to.trim() || r.from;
export const isChanged = (r: NameRow) => nameAfter(r) !== r.from;
/** One of our names, called something else in the other language */
export const isOurs = (r: NameRow) => r.by === "app" && r.offered !== r.from;
/** The user created it, and it isn't the same word in both languages: worth asking about. (Payment methods of their own are brands: left alone.) */
export const isAsked = (r: NameRow) => r.by !== "app" && r.offered !== r.from;
/** Asked about, and still without a name */
export const isBlank = (r: NameRow) => isAsked(r) && !r.to.trim();

/** The user said its name is fine as it is */
export const isKept = (r: NameRow) => r.by !== "app" && r.to.trim() === r.from;
/** Stays called what it's called. One of ours is just emptied: its old name shows through. */
export const keepName = (r: NameRow): NameRow => ({ ...r, to: r.by === "app" ? "" : r.from, edited: true });
/** Back to what it was translated to, or to waiting for a name */
export const offerName = (r: NameRow): NameRow => ({ ...r, to: r.offered ?? "", edited: false });

/** Everything that has a name, with the translation of the built-in ones */
export function nameRows(categories: Category[], methods: string[], locale: Locale): NameRow[] {
  const row = (kind: NameRow["kind"], category: string, from: string, offered: string | null): NameRow => ({
    id: kind === "payment" ? `${PAYMENTS}${from}` : rowId(category, kind === "sub" ? from : undefined),
    kind,
    category,
    from,
    to: offered ?? "",
    offered,
    by: offered === null ? null : "app",
    edited: false,
  });
  const payments = new Map(paymentTranslations(methods, locale).map((p) => [p.from, p.to]));
  return settled([
    ...categories.flatMap((c) => {
      const tr = builtInTranslation(c.name, c.subcategories, locale);
      return [row("category", c.name, c.name, tr.name), ...c.subcategories.map((s, i) => row("sub", c.name, s, tr.subcategories[i]))];
    }),
    ...methods.map((m) => row("payment", "", m, payments.get(m) ?? m)),
  ]);
}

/** The names that mustn't be the same: the categories, the subcategories of each, the payment methods */
function scopes(rows: NameRow[]): NameRow[][] {
  const byScope = new Map<string, NameRow[]>();
  for (const r of rows) {
    const key = r.kind === "sub" ? rowId(r.category) : r.kind;
    byScope.set(key, [...(byScope.get(key) ?? []), r]);
  }
  return [...byScope.values()];
}

/** Groups of rows that would end up with the same name */
const sameNames = (rows: NameRow[]): NameRow[][] =>
  scopes(rows).flatMap((scope) => {
    const byName = new Map<string, NameRow[]>();
    for (const r of scope) {
      const key = normalize(nameAfter(r));
      byName.set(key, [...(byName.get(key) ?? []), r]);
    }
    return [...byName.values()].filter((g) => g.length > 1);
  });

/** Two that would become one: they'd be merged, so it can't be saved like that. */
export const clashes = (rows: NameRow[]): NameRow[] => sameNames(rows).flat();

/**
 * A translation that would take a name already there is dropped, and that one stays as it is ("Groceries" when there's a
 * "Mercado" too): saying yes right away always works. What was typed by hand is never touched (`clashes` says it).
 */
export function settled(rows: NameRow[]): NameRow[] {
  let list = rows;
  for (;;) {
    const drop = new Set(
      sameNames(list).flatMap((group) => {
        const free = group.filter((r) => isChanged(r) && !r.edited);
        // all of them were translated to it: the first one gets it
        return (free.length === group.length ? free.slice(1) : free).map((r) => r.id);
      }),
    );
    if (!drop.size) return list;
    list = list.map((r) => (drop.has(r.id) ? { ...r, to: "" } : r));
  }
}

/** What the AI is asked to translate, by category. A subcategory's goes with its category's name, which says what it's about. */
export function untranslated(rows: NameRow[]): { name: string; subcategories: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const r of rows) {
    if (r.by !== null || r.edited) continue;
    const subs = groups.get(r.category) ?? [];
    groups.set(r.category, r.kind === "sub" ? [...subs, r.from] : subs);
  }
  return [...groups].map(([name, subcategories]) => ({ name, subcategories }));
}

/** The AI's answer filled in. Over what was typed or kept meanwhile it's only remembered, to go back to. */
export function withAi(rows: NameRow[], answer: Map<string, { name: string; subcategories: Map<string, string> }>): NameRow[] {
  return settled(
    rows.map((r) => {
      if (r.by !== null) return r;
      const hit = answer.get(r.category);
      const to = r.kind === "category" ? hit?.name : hit?.subcategories.get(r.from);
      if (!to || (r.edited && to === r.from)) return r;
      return { ...r, to: r.edited ? r.to : to, offered: to, by: "ai" };
    }),
  );
}

/** By category, in their order, then the payment methods. What's called the same in both languages is left out. */
export function nameGroups(rows: NameRow[]): NameGroup[] {
  const groups: NameGroup[] = [];
  for (const r of rows) {
    if (r.kind === "category") groups.push({ id: r.id, self: r, subs: [] });
    else if (r.kind === "sub" && r.offered !== r.from) groups.at(-1)!.subs.push(r);
  }
  groups.push({ id: PAYMENTS, self: null, subs: rows.filter((r) => r.kind === "payment" && r.offered !== r.from) });
  return groups.filter((g) => g.subs.length > 0 || (g.self && g.self.offered !== g.self.from));
}

export const rowsOf = (g: NameGroup) => (g.self ? [g.self, ...g.subs] : g.subs);

/** The new names as a change to the categories as they are now; null when none of them changes */
export function categoryRenames(rows: NameRow[], current: Category[]): Extract<Mutation, { op: "saveCategories" }> | null {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const nameOf = (category: string, sub?: string) => {
    const row = byId.get(rowId(category, sub));
    return row ? nameAfter(row) : (sub ?? category);
  };
  const renames = current.map((c) => ({ from: c.name, to: nameOf(c.name) })).filter((r) => r.from !== r.to);
  const subRenames = current.flatMap((c) => c.subcategories.map((s) => ({ category: c.name, from: s, to: nameOf(c.name, s) }))).filter((r) => r.from !== r.to);
  if (!renames.length && !subRenames.length) return null;
  const categories = current.map((c) => ({ ...c, name: nameOf(c.name), subcategories: c.subcategories.map((s) => nameOf(c.name, s)) }));
  return { op: "saveCategories", categories, renames, subRenames, known: current.map(({ name, subcategories }) => ({ name, subcategories })) };
}

/** The same for the payment methods, in the settings as they are now */
export function paymentRenames(rows: NameRow[], current: Settings): Extract<Mutation, { op: "saveSettings" }> | null {
  const names = new Map(rows.filter((r) => r.kind === "payment").map((r) => [r.from, nameAfter(r)]));
  const nameOf = (m: string) => names.get(m) ?? m;
  const renames = current.paymentMethods.map((m) => ({ from: m, to: nameOf(m) })).filter((r) => r.from !== r.to);
  if (!renames.length) return null;
  const settings = {
    ...current,
    paymentMethods: current.paymentMethods.map(nameOf),
    paymentStyles: Object.fromEntries(Object.entries(current.paymentStyles).map(([name, style]) => [nameOf(name), style])),
  };
  return { op: "saveSettings", settings, paymentRenames: renames };
}
