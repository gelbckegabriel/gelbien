import { paymentLook } from "@/lib/defaults";
import type { Category, PaymentStyle, Settings } from "@/lib/types";
import { uid } from "@/lib/utils";

export interface SubDraft {
  key: string;
  name: string;
  /** Name when loaded — a rename carries over to the expenses and recurring expenses that use it */
  original: string | null;
}

export interface Draft extends Omit<Category, "subcategories"> {
  key: string;
  /** Name when loaded — used to detect renames */
  original: string | null;
  subs: SubDraft[];
}

export interface PaymentDraft {
  key: string;
  original: string | null;
  name: string;
  /** The look the user picked; null keeps the built-in one, which follows the name (and its translation) */
  style: PaymentStyle | null;
}

export const toPaymentDrafts = (s: Settings): PaymentDraft[] =>
  s.paymentMethods.map((name) => ({ key: uid("p"), original: name, name, style: s.paymentStyles[name] ?? null }));

const sameLook = (a: PaymentStyle, b: PaymentStyle) => a.icon === b.icon && a.color === b.color;

/** The settings a list of payment drafts saves as, plus the renames to carry over to past expenses */
export function fromPaymentDrafts(list: PaymentDraft[]) {
  const kept = list.map((d) => ({ ...d, name: d.name.trim() })).filter((d) => d.name);
  return {
    paymentMethods: kept.map((d) => d.name),
    // only looks that differ from the built-in one for that name
    paymentStyles: Object.fromEntries(kept.filter((d) => d.style && !sameLook(d.style, paymentLook(d.name))).map((d) => [d.name, d.style!])),
    paymentRenames: kept.filter((d) => d.original && d.original !== d.name).map((d) => ({ from: d.original!, to: d.name })),
  };
}

export const toDraft = (cats: Category[]): Draft[] =>
  [...cats]
    .sort((a, b) => a.order - b.order)
    .map(({ subcategories, ...c }) => ({ ...c, subs: subcategories.map((name) => ({ key: uid("s"), name, original: name })), key: uid("c"), original: c.name }));

export const subNames = (c: Draft) => c.subs.map((s) => s.name.trim()).filter(Boolean);
