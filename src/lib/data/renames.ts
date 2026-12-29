/**
 * A save with new names in it can be applied twice: its answer got lost, so it's sent again (outbox.ts), or it's laid over a
 * sheet that has it already. Going through its renames again would be wrong when a new name is also an old one: with
 * "Rent → Home" and "Home → Garden" in one save, the second time around what was Rent becomes Garden too, for good.
 * So the renames only go with a list that isn't the saved one yet. Both write paths ask here: the reducer and sheets.ts.
 */
import type { Category, Dataset, MoneyIn, Mutation, Settings } from "../types";

const asSaved = (categories: Category[]) => JSON.stringify([...categories].sort((a, b) => a.order - b.order).map((c) => [c.name, c.color, c.icon, c.archived, c.subcategories]));

/** The categories are already as this save leaves them */
export const hasCategories = (now: Category[], saved: Category[]): boolean => asSaved(now) === asSaved(saved);

/** The same for the payment methods */
export const hasPayments = (now: Settings, saved: Settings): boolean =>
  JSON.stringify([now.paymentMethods, now.paymentStyles]) === JSON.stringify([saved.paymentMethods, saved.paymentStyles]);

/*
 * And a name can be changed on one device while another hasn't heard yet: it was opened before, or has no signal. What it
 * saves meanwhile says the old one, which would be nobody's. So a category keeps the names it had, and its subcategories'
 * (`formerly`, `subsFormerly`), the settings the ones of the payment methods (`formerPayments`), and whatever still comes in
 * with one of them is read as what it's called now.
 */

type SaveCategories = Extract<Mutation, { op: "saveCategories" }>;
/** A save as it's made: its categories, and the renames that are still to do */
type SavedCategories = Required<Pick<SaveCategories, "categories" | "renames" | "subRenames">>;
type SaveSettings = Extract<Mutation, { op: "saveSettings" }>;

/** What a name that may be an old one is called now. One that's in use is always its own. */
export function namesNow(categories: Category[]) {
  const now = new Map(categories.map((c) => [c.name, c]));
  const old = new Map(categories.flatMap((c) => c.formerly.filter((name) => !now.has(name)).map((name) => [name, c.name] as const)));
  return {
    none: old.size === 0 && categories.every((c) => Object.keys(c.subsFormerly).length === 0),
    category: (name: string) => old.get(name) ?? name,
    /** `category`: as it's called now */
    sub: (category: string, name: string) => {
      const c = now.get(category);
      if (!c || !name || c.subcategories.includes(name) || !Object.hasOwn(c.subsFormerly, name)) return name;
      const to = c.subsFormerly[name];
      return c.subcategories.includes(to) ? to : name;
    },
  };
}

/** `list` with `f` done to each, or the very same list when that changed none */
function mapped<T>(list: T[], f: (x: T) => T): T[] {
  let same = true;
  const out = list.map((x) => {
    const y = f(x);
    if (y !== x) same = false;
    return y;
  });
  return same ? list : out;
}

/** The same for a payment method */
export const paymentNow =
  ({ paymentMethods, formerPayments }: Settings) =>
  (name: string): string => {
    if (paymentMethods.includes(name) || !Object.hasOwn(formerPayments, name)) return name;
    return paymentMethods.includes(formerPayments[name]) ? formerPayments[name] : name;
  };

/** Everything that names a category or a payment method, under the name it has now */
export function followRenames<T extends Omit<Dataset, "meta">>(ds: T): T {
  const now = namesNow(ds.categories);
  const payment = paymentNow(ds.settings);
  if (now.none && !Object.keys(ds.settings.formerPayments).length) return ds;
  const follow = <X extends { category: string; subcategory: string; payment: string }>(x: X): X => {
    const category = now.category(x.category);
    const next = { category, subcategory: now.sub(category, x.subcategory), payment: payment(x.payment) };
    return next.category === x.category && next.subcategory === x.subcategory && next.payment === x.payment ? x : { ...x, ...next };
  };
  const goes = (m: MoneyIn): MoneyIn => (m.goes.every((g) => now.category(g.category) === g.category) ? m : { ...m, goes: m.goes.map((g) => ({ ...g, category: now.category(g.category) })) });
  return {
    ...ds,
    transactions: mapped(ds.transactions, follow),
    subscriptions: mapped(ds.subscriptions, follow),
    plans: mapped(ds.plans, follow),
    budgets: limitsNow(ds.budgets, now.category, (b) => b.category, (b, category) => ({ ...b, category })),
    moneyIn: mapped(ds.moneyIn, goes),
  };
}

/** The limits, or their rows, under the names there are now. A month that has one under the new name already goes by that one: two would add up. */
export function limitsNow<T extends { month: string } | readonly unknown[]>(limits: T[], now: (category: string) => string, categoryOf: (x: T) => string, called: (x: T, category: string) => T): T[] {
  const monthOf = (x: T) => String("month" in x ? x.month : x[0]);
  const there = new Set(limits.map((x) => JSON.stringify([monthOf(x), categoryOf(x)])));
  return limits.flatMap((x) => {
    const category = now(categoryOf(x));
    if (category === categoryOf(x)) return [x];
    return there.has(JSON.stringify([monthOf(x), category])) ? [] : [called(x, category)];
  });
}

/**
 * The categories as this save leaves them, on top of what's changed since it was made (`known`: the names there were then).
 * It has all of them, so on its own it would undo a rename made on another device, and drop a category added there. Its own
 * changes win over the others'. Without `known` it's from an older version of the app, and taken as it is.
 */
function catchUp(m: SaveCategories, current: Category[]): SavedCategories {
  const { categories, renames, subRenames = [], known } = m;
  if (!known) return { categories, renames, subRenames };
  const now = namesNow(current);
  const were = new Map(known.map((k) => [k.name, k.subcategories]));
  /** a name there was, as it's called now */
  const later = (name: string) => (were.has(name) ? now.category(name) : name);

  const caught = categories.map((c): Category => {
    // the one it was, unless it's new
    const was = renames.find((r) => r.to === c.name)?.from ?? (were.has(c.name) ? c.name : null);
    if (was === null) return c;
    const is = later(was);
    const had = were.get(was) ?? [];
    const subs = c.subcategories.map((s) => (had.includes(s) && !subRenames.some((r) => r.category === was && r.to === s) ? now.sub(is, s) : s));
    // the ones added since, on another device
    const added = (current.find((x) => x.name === is)?.subcategories ?? []).filter((s) => !subs.includes(s) && !had.some((h) => now.sub(is, h) === s));
    return { ...c, name: c.name === was ? is : c.name, subcategories: [...new Set([...subs, ...added])] };
  });
  // two that go by the same name now, each renamed to it on a device of its own: they're one
  const byName = new Map<string, Category>();
  for (const c of caught) {
    const other = byName.get(c.name);
    byName.set(c.name, other ? { ...other, subcategories: [...new Set([...other.subcategories, ...c.subcategories])] } : c);
  }
  const wereNow = new Set(known.map((k) => later(k.name)));
  const added = current.filter((c) => !byName.has(c.name) && !wereNow.has(c.name));
  return {
    categories: [...byName.values(), ...added.map((c, i) => ({ ...c, order: categories.length + i }))],
    renames: renames.map((r) => ({ from: later(r.from), to: r.to })).filter((r) => r.from !== r.to),
    subRenames: subRenames.map((r) => ({ category: later(r.category), from: now.sub(later(r.category), r.from), to: r.to })).filter((r) => r.from !== r.to),
  };
}

/** `categories`, each with the names it had: the ones `current` says, and the ones these renames leave behind */
function withFormerNames(current: Category[], { categories, renames, subRenames }: SavedCategories): Category[] {
  const before = new Map(current.map((c) => [c.name, c]));
  const used = new Set(categories.map((c) => c.name));
  return categories.map((c) => {
    const from = renames.filter((r) => r.to === c.name).map((r) => r.from);
    // the one that had this name may be called something else by now: then its old names went with it
    const was = [...from.map((name) => before.get(name)), ...(renames.some((r) => r.from === c.name) ? [] : [before.get(c.name)])].filter((x) => x !== undefined);
    const formerly = [...new Set([...was.flatMap((x) => x.formerly), ...from])].filter((name) => !used.has(name)).slice(-20);

    const moved = new Map(was.flatMap((x) => subRenames.filter((r) => r.category === x.name).map((r) => [r.from, r.to] as const)));
    const old = [...was.flatMap((x) => Object.entries(x.subsFormerly)).map(([name, to]) => [name, moved.get(to) ?? to] as const), ...moved];
    const subsFormerly = Object.fromEntries(old.filter(([name, to]) => !c.subcategories.includes(name) && c.subcategories.includes(to)).slice(-100));
    return { ...c, formerly, subsFormerly };
  });
}

/** What saving these categories comes to with `current` there, for both write paths: the ones to save, and the renames to make in everything else */
export function savedCategories(m: SaveCategories, current: Category[]): SavedCategories {
  // sent again: its renames have been made. (Asked before catching up too: with two names swapped, each is still in use, but
  // it's the other's by now, and it would be brought up to date with what isn't its own.)
  const made = hasCategories(current, m.categories);
  const caught = made ? { categories: m.categories, renames: [], subRenames: [] } : catchUp(m, current);
  const { renames, subRenames } = hasCategories(current, caught.categories) ? { renames: [], subRenames: [] } : caught;
  const categories = withFormerNames(current, { ...caught, renames, subRenames });
  // numbered as their rows are
  return { categories: categories.sort((a, b) => a.order - b.order).map((c, order) => ({ ...c, order })), renames, subRenames };
}

/**
 * The same for the settings and the payment methods in them. Any change to the settings brings the whole list, so one made on
 * a device that hadn't heard of a new name would bring the old one back. What it had heard is in its own `formerPayments`: an
 * old name that's there was added again on purpose.
 */
export function savedSettings({ settings, paymentRenames = [] }: SaveSettings, current: Settings): { settings: Settings; renames: Map<string, string> } {
  const now = paymentNow(current);
  // (none in a change that has waited since before there were any)
  const heard = (settings.formerPayments as Settings["formerPayments"] | undefined) ?? {};
  const later = (name: string) => (Object.hasOwn(heard, name) ? name : now(name));
  const listed = (name: string) => (paymentRenames.some((r) => r.to === name) ? name : later(name));

  const paymentMethods = [...new Set(settings.paymentMethods.map(listed))];
  const caught = { ...settings, paymentMethods, paymentStyles: Object.fromEntries(Object.entries(settings.paymentStyles).map(([name, style]) => [listed(name), style])) };
  const renames = new Map(hasPayments(current, caught) ? [] : paymentRenames.map((r) => [later(r.from), r.to] as const).filter(([from, to]) => from !== to));
  const former = [...Object.entries(current.formerPayments).map(([name, to]) => [name, renames.get(to) ?? to] as const), ...renames];
  const formerPayments = Object.fromEntries(former.filter(([name, to]) => !paymentMethods.includes(name) && paymentMethods.includes(to)).slice(-100));
  return { settings: { ...caught, formerPayments }, renames };
}
