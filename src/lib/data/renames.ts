/**
 * A save with new names in it can be applied twice: its answer got lost, so it's sent again (outbox.ts), or it's laid over a
 * sheet that has it already. Going through its renames again would be wrong when a new name is also an old one: with
 * "Rent → Home" and "Home → Garden" in one save, the second time around what was Rent becomes Garden too, for good.
 * So the renames only go with a list that isn't the saved one yet. Both write paths ask here: the reducer and sheets.ts.
 */
import type { Category, Settings } from "../types";

const asSaved = (categories: Category[]) => JSON.stringify([...categories].sort((a, b) => a.order - b.order).map((c) => [c.name, c.color, c.icon, c.archived, c.subcategories]));

/** The categories are already as this save leaves them */
export const hasCategories = (now: Category[], saved: Category[]): boolean => asSaved(now) === asSaved(saved);

/** The same for the payment methods */
export const hasPayments = (now: Settings, saved: Settings): boolean =>
  JSON.stringify([now.paymentMethods, now.paymentStyles]) === JSON.stringify([saved.paymentMethods, saved.paymentStyles]);
