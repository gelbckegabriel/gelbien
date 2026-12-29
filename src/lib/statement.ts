import { MONEY_IN_LOOK, REST_COLOR } from "./defaults";
import { MONEY_IN, pickedIn, type Picked, type Scope } from "./expense-list";
import type { Formatters, TFn } from "./i18n";
import type { Category, MoneyIn, Transaction } from "./types";
import { addDays, addMonths, compare, dayOf, daysBetween, lastDayOf, monthOf, monthsBetween, round2, sum } from "./utils";

/** The days an export covers, both included; an end left out is open (all time has neither). */
export type Period = Pick<Scope, "from" | "to">;

export interface Look {
  icon: string;
  color: string;
}

export interface StatementRow {
  date: string;
  title: string;
  merchant: string;
  payment: string;
  amount: string;
  /** money back */
  positive: boolean;
}

export interface StatementCategory {
  name: string;
  look: Look;
  amount: string;
  /** of the total, "44%" */
  share: string;
  /** beside the largest one, 0 to 1: how long its bar is */
  part: number;
  rows: StatementRow[];
}

/** Everything the image and the PDF say, worded and formatted: statement-draw.ts only places it. */
export interface Statement {
  title: string;
  period: string;
  /** whose expenses these are, and when this was made */
  byline: string;
  /** which filters were on, when some were */
  only: string | null;
  total: { label: string; amount: string; note: string };
  /** what went on each day, or month when there are many; `ends` names the first and last */
  strip: { values: number[]; ends: [string, string] };
  facts: { label: string; value: string }[];
  categories: StatementCategory[];
  /** the categories past the first few, together: for where not all of them fit */
  others: (shown: number) => { label: string; amount: string };
  moneyIn: { label: string; note: string; amount: string; rows: StatementRow[] } | null;
  /** beside a category's name when it goes on from the page before */
  continued: string;
  footer: string;
  pageOf: (n: number, total: number) => string;
}

/** past this many days the strip shows months instead */
const MOST_DAYS = 62;

// both ends counted
const dayCount = (from: string, to: string) => daysBetween(from, to) + 1;
const monthCount = (from: string, to: string) => monthsBetween(from, to) + 1;
const wholeMonths = (from: string, to: string) => from.endsWith("-01") && to === lastDayOf(monthOf(to));

/** "December 2026", "October – December 2026", "2026" for all of it, "Dec 3 – 15, 2026" */
export function periodName(from: string, to: string, f: Formatters): string {
  if (from.endsWith("-01-01") && to === `${from.slice(0, 4)}-12-31`) return from.slice(0, 4);
  return wholeMonths(from, to) ? f.monthRange(monthOf(from), monthOf(to)) : f.dateRange(from, to);
}

/**
 * Words a list of expenses for an export: what each part says, already formatted. When all there is to list is money in,
 * and that was picked, it's about that, by its kinds.
 */
export function buildStatement({
  rows,
  ins,
  period,
  picked,
  query,
  looks,
  name,
  today,
  t,
  f,
}: {
  /** in the order they're listed */
  rows: Transaction[];
  ins: MoneyIn[];
  period: Period;
  picked: Picked;
  query: string;
  looks: Map<string, Category>;
  name: string;
  today: string;
  t: TFn;
  f: Formatters;
}): Statement {
  const dates = [...rows, ...ins].map((x) => x.date).sort();
  // all time goes by whole months, from the first to the last there's something in
  const allTime = !period.from && !period.to;
  const first = dates[0] ?? today;
  const end = dates.at(-1) ?? today;
  const from = period.from ?? (allTime ? `${monthOf(first)}-01` : first);
  const to = period.to ?? (allTime ? lastDayOf(monthOf(end)) : end);
  const years = from.slice(0, 4) !== to.slice(0, 4);
  const came = rows.length === 0 && ins.length > 0 && picked.categories.includes(MONEY_IN);
  const entries: { date: string; amount: number }[] = came ? ins : rows;
  const total = round2(sum(entries, (x) => x.amount));
  const date = (d: string) => (years ? f.date(d) : f.dateShort(d));

  const kindOf = (m: MoneyIn) => t(`in.kind.${m.kind}`);
  const rowIn = (m: MoneyIn): StatementRow => {
    const title = m.description || m.from || kindOf(m);
    // under its kind's name, it doesn't say it again
    return { date: date(m.date), title, merchant: m.from === title ? "" : m.from, payment: came || kindOf(m) === title ? "" : kindOf(m), amount: f.moneySigned(m.amount), positive: true };
  };
  const rowOut = (tx: Transaction): StatementRow => {
    const title = tx.description || tx.merchant || tx.subcategory || tx.category;
    return { date: date(tx.date), title, merchant: tx.merchant === title ? "" : tx.merchant, payment: tx.payment, amount: tx.amount < 0 ? f.moneySigned(-tx.amount) : f.money(tx.amount), positive: tx.amount < 0 };
  };

  // ——— by category (or kind), the largest first ———
  const groups = new Map<string, { look: Look; amounts: number[]; rows: StatementRow[] }>();
  const add = (name: string, look: Look | undefined, amount: number, row: StatementRow) => {
    const group = groups.get(name) ?? { look: { icon: look?.icon ?? "Package", color: look?.color ?? REST_COLOR }, amounts: [], rows: [] };
    group.amounts.push(amount);
    group.rows.push(row);
    groups.set(name, group);
  };
  if (came) for (const m of ins) add(kindOf(m), MONEY_IN_LOOK[m.kind], m.amount, rowIn(m));
  else for (const tx of rows) add(tx.category, looks.get(tx.category), tx.amount, rowOut(tx));
  const sums = [...groups].map(([name, g]) => ({ name, look: g.look, rows: g.rows, spent: round2(sum(g.amounts, (x) => x)) })).sort((a, b) => b.spent - a.spent);
  const largest = Math.max(0, sums[0]?.spent ?? 0);
  const share = (spent: number) => (total <= 0 || spent <= 0 ? "" : spent / total < 0.01 ? `<${f.pct(0.01)}` : f.pct(spent / total));

  // ——— over time ———
  const byMonth = dayCount(from, to) > MOST_DAYS;
  const count = byMonth ? monthCount : dayCount;
  const values = new Array<number>(count(from, to)).fill(0);
  for (const x of entries) {
    const i = count(from, x.date) - 1;
    if (i in values) values[i] += x.amount;
  }
  const at = (i: number) => (byMonth ? addMonths(monthOf(from), i) : addDays(from, i));
  const monthName = (m: string) => `${f.monthShort(m)}${years ? ` ${m.slice(0, 4)}` : ""}`;
  const peak = values.indexOf(Math.max(...values));
  // an average over the days there have been: a month isn't over until its last one (or its last expense)
  const last = [today < to ? today : to, from, ...entries.map((x) => x.date)].sort(compare).at(-1)!;
  const units = count(from, last);
  // a month reads 1 to 31; anything else by its dates
  const oneMonth = wholeMonths(from, to) && monthOf(from) === monthOf(to);

  const only = [
    // "Eating out (Restaurant, Lunch out)"
    picked.categories
      .map((c) => {
        if (c === MONEY_IN) return t("in.row");
        const subs = pickedIn(picked, c).map((name) => name || t("budget.peek.noSub"));
        return subs.length > 0 ? `${c} (${subs.join(", ")})` : c;
      })
      .join(", "),
    picked.priorities.map((p) => t(`priority.${p}`)).join(", "),
    picked.payments.join(", "),
    query.trim() && `“${query.trim()}”`,
  ].filter(Boolean);
  const expenses = rows.length === 1 ? t("exp.countOne") : t("exp.count", { count: rows.length });
  const title = t(came ? "st.titleIn" : "st.title");
  const written = came ? f.moneySigned : f.money;

  return {
    title,
    period: periodName(from, to, f),
    byline: [title, name, `${t("st.issued")} ${f.date(today)}`].filter(Boolean).join(" · "),
    only: only.length > 0 ? t("st.only", { filters: only.join(" · ") }) : null,
    total: { label: t(came ? "st.totalIn" : "st.total"), amount: written(total), note: came ? t(ins.length === 1 ? "exp.inOne" : "exp.inCount", { count: ins.length }) : sums.length === 1 ? t("st.inCategory", { expenses }) : t("st.inCategories", { expenses, n: sums.length }) },
    strip: {
      values: values.map((v) => Math.max(0, round2(v))),
      ends: byMonth ? [monthName(monthOf(from)), monthName(monthOf(to))] : oneMonth ? ["1", String(dayOf(to))] : [date(from), date(to)],
    },
    facts: [
      { label: t(came ? "st.entries" : "st.expenses"), value: String(entries.length) },
      // money that comes in now and then has no "a day"
      ...(came && !byMonth ? [] : [{ label: t(byMonth ? "st.perMonth" : "st.perDay"), value: f.money(round2(total / Math.max(1, units))) }]),
      { label: t(byMonth ? "st.topMonth" : "st.topDay"), value: byMonth ? monthName(at(peak)) : f.dateShort(at(peak)) },
    ],
    categories: sums.map(({ spent, ...c }) => ({ ...c, amount: written(spent), share: share(spent), part: largest > 0 ? Math.max(0, spent / largest) : 0 })),
    others: (shown) => {
      const rest = sums.slice(shown);
      return { label: t("st.moreCategories", { n: rest.length }), amount: f.money(round2(sum(rest, (c) => c.spent))) };
    },
    moneyIn:
      ins.length === 0 || came
        ? null
        : {
            label: t("in.row"),
            note: t("st.apart"),
            amount: f.moneySigned(round2(sum(ins, (m) => m.amount))),
            rows: ins.map(rowIn),
          },
    continued: `(${t("st.continued")})`,
    footer: t("st.footer"),
    pageOf: (n, of) => t("st.page", { n, total: of }),
  };
}

export const MONEY_IN_STATEMENT_LOOK: Look = { icon: MONEY_IN_LOOK.gift.icon, color: "#199e70" };
