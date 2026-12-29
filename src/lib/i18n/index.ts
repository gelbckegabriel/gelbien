"use client";

import { useMemo } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Locale } from "../types";
import en, { type MessageKey, type Messages } from "./en";
import fr from "./fr";
import { currencyCode } from "../utils";
import pt from "./pt";

export const LOCALES: Record<Locale, { label: string; intl: string }> = {
  pt: { label: "Português", intl: "pt-BR" },
  en: { label: "English", intl: "en-CA" },
  fr: { label: "Français", intl: "fr-CA" },
};

const DICTS: Record<Locale, Messages> = { en, pt, fr };

export const CURRENCIES = ["CAD", "USD", "BRL", "EUR", "GBP", "AUD", "MXN"];

interface PrefsState {
  locale: Locale;
  currency: string;
  setLocale: (l: Locale) => void;
  setCurrency: (c: string) => void;
}

function guessLocale(): Locale {
  if (typeof navigator === "undefined") return "en";
  const lang = navigator.language.toLowerCase();
  if (lang.startsWith("pt")) return "pt";
  if (lang.startsWith("fr")) return "fr";
  return "en";
}

export const usePrefs = create<PrefsState>()(
  persist(
    (set) => ({
      locale: guessLocale(),
      currency: "CAD",
      setLocale: (locale) => set({ locale }),
      setCurrency: (currency) => set({ currency }),
    }),
    { name: "gelbien.prefs" },
  ),
);

export type TFn = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** What dates go in the texts as. (Not `name`: that's what the user calls something, and theirs to write.) */
const DATES = new Set(["month", "date", "day", "low", "from", "to", "was"]);
const firstWord = (s: string) => /^\p{L}+/u.exec(s)?.[0] ?? "";

/** The names of the months and the days, long and short, as they start a line */
const dateNames = new Map<Locale, Set<string>>();
function isDateName(locale: Locale, word: string): boolean {
  let names = dateNames.get(locale);
  if (!names) {
    const all = (["long", "short"] as const).flatMap((width) => [
      ...Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1).toLocaleDateString(LOCALES[locale].intl, { month: width })),
      ...Array.from({ length: 7 }, (_, i) => new Date(2026, 1, 1 + i).toLocaleDateString(LOCALES[locale].intl, { weekday: width })),
    ]);
    names = new Set(all.map((s) => capitalize(firstWord(s))));
    dateNames.set(locale, names);
  }
  return names.has(word);
}

/**
 * A text of the app, with its blanks filled in. Months and days come from the formatters as they start a line ("Dezembro"),
 * but Portuguese and French write them small inside a sentence: "Gasto em dezembro". French also runs "de" and "que"
 * into the ones that start with a vowel: "Bilan d'avril".
 */
export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>) {
  const template = DICTS[locale][key] ?? en[key] ?? key;
  if (!vars) return template;
  return template.replace(/(\b(?:de|que) )?\{(\w+)\}/g, (_, before: string = "", name: string, at: number) => {
    if (vars[name] === undefined) return `${before}{${name}}`;
    const value = String(vars[name]);
    const starts = !before && /(^|[.!?] )$/.test(template.slice(0, at));
    if (locale === "en" || starts || !DATES.has(name) || !isDateName(locale, firstWord(value))) return before + value;
    const small = value.charAt(0).toLocaleLowerCase() + value.slice(1);
    return (locale === "fr" && /^[aeiou]/.test(small) ? before.replace(/e $/, "'") : before) + small;
  });
}

const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

export function makeFormatters(locale: Locale, code: string) {
  const intl = LOCALES[locale].intl;
  // what this browser remembers may be from a sheet where something else was typed in its place
  const currency = currencyCode(code) || CURRENCIES[0];
  const money2 = new Intl.NumberFormat(intl, { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money0 = new Intl.NumberFormat(intl, { style: "currency", currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 });
  const compact = new Intl.NumberFormat(intl, { style: "currency", currency, currencyDisplay: "narrowSymbol", notation: "compact", maximumFractionDigits: 1 });
  const pctFmt = new Intl.NumberFormat(intl, { style: "percent", maximumFractionDigits: 0 });
  const pct1Fmt = new Intl.NumberFormat(intl, { style: "percent", maximumFractionDigits: 1 });
  const num = new Intl.NumberFormat(intl, { maximumFractionDigits: 1 });
  // rates as typed: 4.89% stays 4.89% (three places covers any lender's)
  const rateFmt = new Intl.NumberFormat(intl, { maximumFractionDigits: 3 });
  const monthLong = new Intl.DateTimeFormat(intl, { month: "long", year: "numeric" });
  const monthOnly = new Intl.DateTimeFormat(intl, { month: "long" });
  const monthShort = new Intl.DateTimeFormat(intl, { month: "short" });
  const dayFmt = new Intl.DateTimeFormat(intl, { weekday: "short", day: "numeric", month: "short" });
  const dayLong = new Intl.DateTimeFormat(intl, { weekday: "long", day: "numeric", month: "long" });
  const dateShort = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short" });
  const dateYear = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", year: "numeric" });
  // the space around a range's dash differs by language and browser (thin, which not every font has, or none)
  const evenSpaces = (s: string) => s.replace(/\s*–\s*/g, " – ");
  const weekdayShort = new Intl.DateTimeFormat(intl, { weekday: "short" });
  const weekdayLong = new Intl.DateTimeFormat(intl, { weekday: "long" });
  const rel = new Intl.RelativeTimeFormat(intl, { numeric: "auto" });

  const amount = (n: number) => (Math.round(n * 100) % 100 === 0 ? money0 : money2).format(n);

  const toDate = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  };

  return {
    intl,
    currency,
    /** "$", "R$", "€" — for inputs that show the symbol beside the number */
    currencySymbol: money0.formatToParts(0).find((p) => p.type === "currency")?.value ?? "$",
    /** $1,234.56 */
    money: (n: number) => money2.format(n),
    /** $4.50, $1,200 — to the cent, without the ".00" on whole amounts. Money is never rounded for display. */
    amount,
    /** +$12.00 / −$12.00 */
    moneySigned: (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + money2.format(Math.abs(n)),
    /** $245.60, $1.2K — exact under a thousand, abbreviated (visibly, with K/M) above: axes and tight cells */
    moneyCompact: (n: number) => (Math.abs(n) < 1000 ? amount(n) : compact.format(n)),
    pct: (x: number) => pctFmt.format(Number.isFinite(x) ? x : 0),
    pct1: (x: number) => pct1Fmt.format(Number.isFinite(x) ? x : 0),
    /** how much of the income an amount takes: 33%, and "<1%" for the little that would round to nothing. "" without an income. */
    share: (amount: number, income: number) => {
      if (!(income > 0)) return "";
      const x = Math.max(0, amount) / income;
      if (x > 0 && x < 0.01) return `<${pctFmt.format(0.01)}`;
      // a limit against an income that's still being typed
      return x > 9.99 ? `>${pctFmt.format(9.99)}` : pctFmt.format(x);
    },
    num: (n: number) => num.format(n),
    /** an interest or depreciation rate, without the % sign, never rounded to fewer places than typed (up to 3) */
    rate: (n: number) => rateFmt.format(n),
    monthLong: (month: string) => capitalize(monthLong.format(toDate(`${month}-01`))),
    monthName: (month: string) => capitalize(monthOnly.format(toDate(`${month}-01`))),
    monthShort: (month: string) => capitalize(monthShort.format(toDate(`${month}-01`)).replace(".", "")),
    /** Dec 2026 */
    monthYear: (month: string) => `${capitalize(monthShort.format(toDate(`${month}-01`)).replace(".", ""))} ${month.slice(0, 4)}`,
    day: (iso: string) => capitalize(dayFmt.format(toDate(iso))),
    dayLong: (iso: string) => capitalize(dayLong.format(toDate(iso))),
    dateShort: (iso: string) => dateShort.format(toDate(iso)),
    /** Dec 15, 2026 */
    date: (iso: string) => dateYear.format(toDate(iso)),
    /** Dec 3 – 15, 2026 */
    dateRange: (from: string, to: string) => capitalize(evenSpaces(dateYear.formatRange(toDate(from), toDate(to)))),
    /** December 2026, October – December 2026: months as "YYYY-MM" */
    monthRange: (from: string, to: string) => capitalize(evenSpaces(monthLong.formatRange(toDate(`${from}-01`), toDate(`${to}-01`)))),
    weekday: (index: number) => capitalize(weekdayShort.format(new Date(2026, 1, 1 + index))), // 2026-02-01 is a Sunday
    /** Friday, vendredi (0 = Sunday) */
    weekdayLong: (index: number) => capitalize(weekdayLong.format(new Date(2026, 1, 1 + index))),
    relative: (isoTimestamp: string) => {
      const diff = (Date.parse(isoTimestamp) - Date.now()) / 1000;
      const abs = Math.abs(diff);
      if (abs < 60) return rel.format(Math.round(diff), "second");
      if (abs < 3600) return rel.format(Math.round(diff / 60), "minute");
      if (abs < 86400) return rel.format(Math.round(diff / 3600), "hour");
      return rel.format(Math.round(diff / 86400), "day");
    },
  };
}

export type Formatters = ReturnType<typeof makeFormatters>;

export function useI18n() {
  const locale = usePrefs((s) => s.locale);
  const currency = usePrefs((s) => s.currency);
  return useMemo(() => {
    const t: TFn = (key, vars) => translate(locale, key, vars);
    return { locale, t, f: makeFormatters(locale, currency) };
  }, [locale, currency]);
}

export type { MessageKey };
