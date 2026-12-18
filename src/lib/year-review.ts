/**
 * The year in a few numbers, for the dashboard in December and January: what was spent, the place visited
 * most, the biggest and calmest months, how net worth moved and the money that came in on top.
 */
import { categoryLookup } from "./finance";
import { OTHER_COLOR } from "./defaults";
import { netWorthSeries } from "./goals";
import type { Dataset, MoneyInKind } from "./types";
import { daysInMonth, monthOf, normalize, round2, sum, todayISO } from "./utils";

export interface YearReview {
  year: number;
  /** the year isn't over yet: everything counts up to today */
  partial: boolean;
  spent: number;
  /** the categories it went to, biggest first (the top three; `rest` is everything else) */
  top: { name: string; color: string; spent: number; share: number }[];
  rest: number;
  /** the merchant with the most purchases (bills and fixed costs aside) */
  visited: { name: string; visits: number; everyDays: number } | null;
  /** each month that has started, January first */
  months: { month: string; spent: number }[];
  biggest: { month: string; spent: number } | null;
  /** the lightest month that's over, with any spending (null with fewer than two such months) */
  calmest: { month: string; spent: number } | null;
  /** net worth from the year's first check-in (or January) to now */
  worth: { from: string; change: number; points: number[] } | null;
  moneyIn: { total: number; kinds: { kind: MoneyInKind; amount: number }[] } | null;
}

/**
 * The year `year` (up to `today` while it's going). Null before there are three months with spending in it:
 * too little to sum up a year.
 */
export function yearReview(ds: Dataset, year: number, today = todayISO()): YearReview | null {
  const y = String(year);
  const last = `${y}-12-31` < today ? `${y}-12-31` : today;
  if (last < `${y}-01-01`) return null;
  const txs = ds.transactions.filter((t) => t.date.startsWith(`${y}-`) && t.date <= last);
  const months = Array.from({ length: Number(monthOf(last).slice(5, 7)) }, (_, i) => {
    const month = `${y}-${String(i + 1).padStart(2, "0")}`;
    return { month, spent: round2(sum(txs.filter((t) => t.date.startsWith(month)), (t) => t.amount)) };
  });
  const active = months.filter((m) => m.spent > 0);
  if (active.length < 3) return null;
  const spent = round2(sum(txs, (t) => t.amount));

  const lookup = categoryLookup(ds.categories);
  const byCat = new Map<string, number>();
  for (const t of txs) byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
  const cats = [...byCat.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const top = cats.slice(0, 3).map(([name, v]) => ({ name, color: lookup(name)?.color ?? OTHER_COLOR, spent: round2(v), share: spent > 0 ? v / spent : 0 }));

  const visits = new Map<string, { name: string; n: number }>();
  for (const t of txs) {
    const key = normalize(t.merchant);
    if (!key || t.amount <= 0 || t.billId || t.recurring || t.type === "fixed") continue;
    const v = visits.get(key) ?? { name: t.merchant.trim(), n: 0 };
    v.n += 1;
    visits.set(key, v);
  }
  const most = [...visits.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))[0];
  const firstDay = txs.reduce((m, t) => (t.date < m ? t.date : m), last);
  const daysSpan = Math.round((Date.parse(last) - Date.parse(firstDay)) / 86_400_000) + 1;

  const ended = active.filter((m) => `${m.month}-${String(daysInMonth(m.month)).padStart(2, "0")}` <= last);
  const biggest = [...active].sort((a, b) => b.spent - a.spent)[0] ?? null;
  const calmest = ended.length >= 2 ? [...ended].sort((a, b) => a.spent - b.spent)[0] : null;

  const series = netWorthSeries(ds, monthOf(last), 12).filter((p) => p.month.startsWith(`${y}-`));
  const worth = series.length >= 2 ? { from: series[0].month, change: round2(series[series.length - 1].total - series[0].total), points: series.map((p) => p.total) } : null;

  const ins = (ds.moneyIn ?? []).filter((m) => m.date.startsWith(`${y}-`) && m.date <= last);
  const kinds = new Map<MoneyInKind, number>();
  for (const m of ins) kinds.set(m.kind, (kinds.get(m.kind) ?? 0) + m.amount);

  return {
    year,
    partial: last < `${y}-12-31`,
    spent,
    top,
    rest: round2(spent - sum(top, (c) => c.spent)),
    visited: most && most.n >= 2 ? { name: most.name, visits: most.n, everyDays: Math.max(1, Math.round(daysSpan / most.n)) } : null,
    months,
    biggest,
    calmest: calmest && biggest && calmest.month !== biggest.month ? calmest : null,
    worth,
    moneyIn: ins.length
      ? {
          total: round2(sum(ins, (m) => m.amount)),
          kinds: [...kinds.entries()].sort((a, b) => b[1] - a[1]).map(([kind, amount]) => ({ kind, amount: round2(amount) })),
        }
      : null,
  };
}

/** The year the dashboard sums up when showing `month`: December's own, or the one January just closed. Null otherwise. */
export function reviewYearFor(month: string): number | null {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? y : m === 1 ? y - 1 : null;
}
