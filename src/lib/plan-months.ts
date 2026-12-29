/**
 * Which months a plan is for (the categories' limits, and the income they count on), as the `month` of its rows: one
 * month's own ("2026-12"), every month from one on ("2026-12+"), or the first plan there was, for all of them
 * ("default"). A month goes by its own, else by the last one that had started by then. So a plan that changes never
 * changes how a finished month did against the one it had.
 */
type Row = { month: string };

export const EVERY_MONTH = "default";
export const ONWARDS = /^\d{4}-(0[1-9]|1[0-2])\+$/;
export const onwards = (month: string) => `${month}+`;
const isOnwards = (key: string) => key.endsWith("+");

/** The rows a month goes by */
export function rowsFor<T extends Row>(rows: T[], month: string): T[] {
  const own = rows.filter((r) => r.month === month);
  if (own.length) return own;
  let key = "";
  for (const r of rows) if (isOnwards(r.month) && r.month <= onwards(month) && r.month > key) key = r.month;
  return rows.filter((r) => r.month === (key || EVERY_MONTH));
}

/**
 * Where a plan for every month is saved as it's made in `month`: from that month on, so the ones before keep theirs. With
 * nothing before to keep (`counts` says which rows are something), it's for every month there is.
 */
export function everyMonthFrom<T extends Row>(rows: T[], month: string, counts: (row: T) => boolean): string {
  const before = rows.some((r) => (r.month === EVERY_MONTH || (isOnwards(r.month) && r.month < onwards(month))) && counts(r));
  return before ? onwards(month) : EVERY_MONTH;
}

/** Whether saving a plan for `saved` takes the place of the rows of `key`: its own, and for one that goes on, the ones that were to start later */
export const replaces = (saved: string, key: string) => key === saved || (isOnwards(key) && (saved === EVERY_MONTH || (isOnwards(saved) && key > saved)));

/** The month a plan already made for later starts, which one for every month from `month` on would replace; null without any */
export function laterPlan(rows: Row[], month: string): string | null {
  const later = rows.map((r) => r.month).filter((key) => isOnwards(key) && key > onwards(month));
  return later.length ? later.reduce((a, b) => (a < b ? a : b)).slice(0, 7) : null;
}

/**
 * Limits of categories that are gone, taken out of the plans from `month` on, as what to save in order: the plan it goes
 * by, the ones to start later (saving an earlier one drops them) and the months to come with one of their own. The months
 * before keep them: they were part of what was planned then.
 */
export function limitsWithout<T extends Row & { category: string; amount: number }>(rows: T[], month: string, gone: string[]): { month: string; lines: T[] }[] {
  const isGone = (r: T) => r.amount > 0 && gone.includes(r.category);
  const out: { month: string; lines: T[] }[] = [];
  const put = (key: string, lines: T[]) => {
    const kept = lines.filter((r) => !gone.includes(r.category));
    out.push({ month: key, lines: (kept.length ? kept : lines.slice(0, 1).map((r) => ({ ...r, amount: 0 }))).map((r) => ({ ...r, month: key })) });
  };
  const goesOn = rows.filter((r) => r.month === EVERY_MONTH || isOnwards(r.month));
  const now = rowsFor(goesOn, month);
  if (now.some(isGone)) put(everyMonthFrom(rows, month, (r) => r.amount > 0), now);
  const later = [...new Set(goesOn.map((r) => r.month))].filter((key) => isOnwards(key) && key > onwards(month)).sort();
  for (const key of later) {
    const lines = goesOn.filter((r) => r.month === key);
    if (out.length || lines.some(isGone)) put(key, lines);
  }
  for (const key of new Set(rows.map((r) => r.month))) {
    const lines = rows.filter((r) => r.month === key);
    if (key !== EVERY_MONTH && !isOnwards(key) && key >= month && lines.some(isGone)) put(key, lines);
  }
  return out;
}

/** The limits worth a row. A plan that ends the one before it, with no limits at all, keeps one at 0: with no row of its own, that one would go on. */
export function limitsToKeep<T extends Row & { amount: number }>(month: string, lines: T[]): T[] {
  const set = lines.filter((l) => l.amount > 0);
  return set.length || !isOnwards(month) ? set : lines.slice(0, 1);
}
