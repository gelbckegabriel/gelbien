import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Join class names; later Tailwind utilities win over conflicting earlier ones (e.g. `hidden` over a base `inline-flex`). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function uid(prefix = "t"): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`;
}

// ---------- dates: always text, "YYYY-MM-DD" for a day and "YYYY-MM" for a month, so they compare and sort as they are ----------

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const DAY_MS = 86_400_000;

/** Two digits: 7 → "07" */
export const pad = (n: number) => String(n).padStart(2, "0");

/** Local-time YYYY-MM-DD for "today" (never UTC — a 9pm expense in Calgary is still today). */
export function todayISO(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function currentMonth(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
}

/** "2026-12-25" → "2026-12" */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** "2026-12-25" → 25 */
export function dayOf(date: string): number {
  return Number(date.slice(8, 10));
}

/** "2026-12", 2 → "2027-02" */
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

/** "2026-01-01", -1 → "2025-12-31" */
export function addDays(date: string, delta: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return todayISO(new Date(y, m - 1, d + delta));
}

/** Days from one date to another (negative when the second comes first) */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** Months from one to another, by the calendar. Takes months or dates. */
export function monthsBetween(from: string, to: string): number {
  const index = (s: string) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7));
  return index(to) - index(from);
}

/** `count` months in a row, the last one being `endMonth` */
export function monthRange(endMonth: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addMonths(endMonth, i - count + 1));
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

/** "2026-02" → "2026-02-28" */
export function lastDayOf(month: string): string {
  return `${month}-${pad(daysInMonth(month))}`;
}

/** A day there is: Date.parse would take 30 February for 2 March */
export function isValidISODate(s: string): boolean {
  return ISO_DATE.test(s) && dateFromText(s) === s;
}

/**
 * A day written by hand, as in a spreadsheet: "2026-12-31", "31/12/2026", "31.12.2026". The day comes first, unless it can't
 * ("12/31/2026"). "" when it isn't a day there is.
 */
export function dateFromText(text: string): string {
  const s = text.trim();
  const [, y, m, d] = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(s) ?? [];
  const [, a, b, year] = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s) ?? [];
  const [month, day] = y ? [Number(m), Number(d)] : Number(b) > 12 ? [Number(a), Number(b)] : [Number(b), Number(a)];
  const inMonth = `${y ?? year}-${pad(month)}`;
  return ISO_MONTH.test(inMonth) && day >= 1 && day <= daysInMonth(inMonth) ? `${inMonth}-${pad(day)}` : "";
}

/** The day of a timestamp where the user is: saved in UTC, an evening in Calgary is already tomorrow. "" without one. */
export function localDay(stamp: string): string {
  const at = stamp.length > 10 ? new Date(stamp) : null;
  return at && !Number.isNaN(at.getTime()) ? todayISO(at) : dateFromText(stamp);
}

/** Excel / Google Sheets serial date → YYYY-MM-DD (epoch 1899-12-30). */
export function serialToISO(serial: number): string {
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

// ---------- numbers ----------

/** One to three digits, then groups of three behind the same sign: "1.500", "1,234,567" */
const THOUSANDS = /^-?[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*$/;

/**
 * An amount of money typed by a person: "12,50", "$1,234.50", "1.234,50", 12. Money has two decimals at most, so three
 * digits after a sign are thousands, whichever it is: "1.500" is fifteen hundred. (A rate isn't money: see parseRate.)
 */
export function parseAmount(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v !== "string") return 0;
  let s = v.trim().replace(/[^\d,.\-]/g, "");
  const comma = s.lastIndexOf(",");
  const dot = s.lastIndexOf(".");
  // with both, the last one is the decimal separator
  if (comma > -1 && dot > -1) s = comma > dot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else s = THOUSANDS.test(s) ? s.replace(/[.,]/g, "") : s.replace(/,/g, ".");
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

/** A rate or a percentage typed by a person: its sign is always the decimal one, "4,125" is a little over four */
export function parseRate(v: unknown): number {
  return typeof v === "string" ? Number.parseFloat(v.replace(/[^\d,.\-]/g, "").replace(/,/g, ".")) || 0 : parseAmount(v);
}

/** An amount as a field is filled in with it. To the cent: a third decimal (from a sheet edited by hand) would be read back as thousands. */
export const amountText = (n: number): string => String(round2(n));

/** To the cent */
export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function sum<T>(items: T[], pick: (t: T) => number): number {
  let total = 0;
  for (const item of items) total += pick(item);
  return total;
}

/** Adds `n` to what `totals` has for `key` (nothing yet: starts from 0). */
export function addTo<K>(totals: Map<K, number>, key: K, n: number): void {
  totals.set(key, (totals.get(key) ?? 0) + n);
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** A currency's code ("cad" → "CAD"); "" for anything else, "R$" included. Formatting an amount with one that isn't throws. */
export const currencyCode = (v: unknown): string => (typeof v === "string" && /^[a-z]{3}$/i.test(v.trim()) ? v.trim().toUpperCase() : "");

// ---------- text and order ----------

/** Without accents or capitals, to compare names. A missing value is "": a field added later can be absent from data cached by an older version. */
export function normalize(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Order for sort(): dates and codes from first to last. (Names people read go by localeCompare.) */
export function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Order for sort(): the oldest first */
export function byDate(a: { date: string }, b: { date: string }): number {
  return compare(a.date, b.date);
}

/** Order for sort(): newest first, and within a day the one added last on top */
export function newestFirst(a: { date: string; createdAt: string }, b: { date: string; createdAt: string }): number {
  return compare(b.date, a.date) || compare(b.createdAt, a.createdAt);
}
