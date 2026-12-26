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

export function isValidISODate(s: string): boolean {
  return ISO_DATE.test(s) && !Number.isNaN(Date.parse(s));
}

/** Excel / Google Sheets serial date → YYYY-MM-DD (epoch 1899-12-30). */
export function serialToISO(serial: number): string {
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

// ---------- numbers ----------

/** Parse numbers typed by humans: "12,50", "$1,234.50", "1.234,50", 12 */
export function parseAmount(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v !== "string") return 0;
  let s = v.trim().replace(/[^\d,.\-]/g, "");
  if (!s) return 0;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    // whichever separator comes last is the decimal separator
    if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (lastComma > -1) {
    // "12,50" → decimal comma; "1,234" (3 digits after) → thousands
    const decimals = s.length - lastComma - 1;
    s = decimals === 3 && s.indexOf(",") === lastComma ? s.replace(",", "") : s.replace(/,/g, ".");
  }
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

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
