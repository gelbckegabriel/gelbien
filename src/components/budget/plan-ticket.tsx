"use client";

import { Copy, PiggyBank, Receipt, RotateCcw, Wand2 } from "lucide-react";
import { useRef } from "react";
import { useI18n } from "@/lib/i18n";
import type { Category, Dataset } from "@/lib/types";
import { addMonths, cn, parseAmount, round2 } from "@/lib/utils";
import { CategoryPeek } from "../category-peek";
import { LILAC } from "../entry-switch";
import { Button } from "../ui/button";
import { RiseSection } from "../ui/card";
import { PathAmount } from "../entry/path";
import { Collapse } from "../ui/collapse";
import { MoneyInput, Segmented, Switch } from "../ui/form";
import { AnimatedNumber } from "../ui/misc";
import { Ink } from "./ink";
import { PaydayField } from "./payday";

export type Scope = "month" | "default";

/** The plan as it's being typed */
export interface Draft {
  scope: Scope;
  gross: string;
  net: string;
  lines: Record<string, string>;
  /** on a plan for one month: the income goes on after it all the same (a new salary) */
  keepIncome?: boolean;
  /** when pay comes in (payday.ts): the same whatever the month */
  payday: string;
}

export interface PlanTicketProps {
  ds: Dataset;
  month: string;
  draft: Draft;
  setDraft: (change: (d: Draft) => Draft) => void;
  categories: Category[];
  spentBy: ReadonlyMap<string, number>;
  billsBy: ReadonlyMap<string, number>;
  committedBy: ReadonlyMap<string, number>;
  covered: ReadonlyMap<string, number>;
  /** what each category usually takes (suggestBudget) */
  usual: Record<string, number>;
  planned: number;
  /** installments and loans: in the plan without being typed */
  commitments: number;
  order: "spent" | "category";
  setOrder: (order: "spent" | "category") => void;
  custom: boolean;
  /** for every month means from this one on: the ones before have a plan to keep */
  goesOn: boolean;
  /** when a plan already made for later starts, which saving this one would replace */
  replaced: string | null;
  /** the income there is after this month, when it isn't the one typed for this month only; null when there's nothing to say */
  incomeAfter: number | null;
  dirty: boolean;
  onUseDefault: () => void;
  onSuggest: () => void;
  onCopy: () => void;
  onSave: () => void;
  onReset: () => void;
}

/**
 * The plan, on a ticket like the app's forms: a limit for each category, in the same bars as the month's side,
 * and on its stub the path the money takes: what comes in, what's planned, what's left to save.
 */
export function PlanTicket(p: PlanTicketProps) {
  const { t, f } = useI18n();
  const { ds, month, draft, setDraft, dirty } = p;
  // what each limit takes of it is said beside its name, as either is typed
  const net = parseAmount(draft.net);
  const income = useRef<HTMLDivElement>(null);
  const askIncome = () => {
    const field = income.current?.querySelector("input");
    field?.scrollIntoView({ block: "center", behavior: "smooth" });
    field?.focus({ preventScroll: true });
  };
  return (
    <RiseSection className="lg:flex" style={{ ["--entry-tint" as string]: LILAC }}>
      <div className="ticket-edge min-w-0 flex-1 rounded-t-[22px] bg-ticket px-3 pb-2 pt-4 sm:px-5 lg:rounded-l-[22px] lg:rounded-tr-none lg:pb-5">
        <div className="mb-3.5 flex flex-wrap items-center gap-x-2 gap-y-2.5 px-1">
          <Segmented
            size="sm"
            value={p.order}
            onChange={p.setOrder}
            className="max-sm:order-last max-sm:w-full"
            options={[
              { value: "spent" as const, label: t("budget.plan.order.spent") },
              { value: "category" as const, label: t("budget.plan.order.category") },
            ]}
          />
          {/* once for the whole list: what the percentages are of */}
          <p className="mr-auto flex min-h-[18px] items-center gap-[7px] text-[12.5px] leading-[18px] text-ink-3 max-sm:order-last max-sm:w-full sm:pl-1">
            {net > 0 ? (
              <>
                <span aria-hidden className="h-[9px] w-[9px] shrink-0 rounded-full border-2 border-[var(--entry-tint)]" />
                {t("budget.plan.share")}
              </>
            ) : (
              <button type="button" onClick={askIncome} className="rounded text-left text-gold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-gold/60">
                {t("budget.plan.shareAsk")}
              </button>
            )}
          </p>
          <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
            <Button size="sm" variant="outline" onClick={p.onSuggest} title={t("budget.suggest")} aria-label={t("budget.suggest")}>
              <Wand2 className="h-3.5 w-3.5" /> {t("budget.suggestShort")}
            </Button>
            <Button size="sm" variant="outline" onClick={p.onCopy}>
              <Copy className="h-3.5 w-3.5" /> {t("budget.copyPrev")}
            </Button>
          </div>
        </div>
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-2 xl:grid-cols-2">
          {p.categories.map((c, i) => {
            const value = draft.lines[c.name] ?? "";
            const limit = parseAmount(value);
            const spent = p.spentBy.get(c.name) ?? 0;
            const covered = p.covered.get(c.name) ?? 0;
            const usual = p.usual[c.name] ?? 0;
            return (
              <li key={c.name} className="relative isolate flex min-h-[58px] items-center gap-3 overflow-hidden rounded-2xl bg-[#1c1c22] py-1.5 pl-3 pr-2">
                {limit > 0 && (
                  <Ink color={c.color} limit={limit} spent={spent} bills={p.billsBy.get(c.name) ?? 0} covered={covered > 0 && covered >= round2(spent - limit)} delay={Math.min(i, 8) * 0.02} />
                )}
                <span aria-hidden className="pointer-events-none absolute inset-0 rounded-2xl border border-line" />
                <CategoryPeek ds={ds} month={month} category={c} limit={limit} committed={p.committedBy.get(c.name) ?? 0} covered={covered} income={net} size="sm" />
                <div className="relative min-w-0 flex-1">
                  {/* a line more than the name may take, so a long one doesn't push its share out */}
                  <p className="line-clamp-3 [overflow-wrap:anywhere] text-sm leading-snug text-ink">
                    {c.name}
                    {net > 0 && (
                      <>
                        {/* a wider space, not a margin: on a line of its own the share starts right under the name */}
                        <span className="tracking-[3px]"> </span>
                        {/* room for "<1%" to "99%", so nothing moves as the limit is typed */}
                        <span
                          title={t("budget.plan.rate", { pct: f.share(limit, net) })}
                          className={cn("tabular inline-block min-w-[2.6em] whitespace-nowrap text-[13px]", limit > 0 ? "text-[var(--entry-tint)]" : "text-ink-3")}
                        >
                          {f.share(limit, net)}
                        </span>
                      </>
                    )}
                  </p>
                  {usual > 0 && usual !== limit ? (
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, lines: { ...d.lines, [c.name]: String(usual) } }))}
                      title={t("budget.plan.useUsual", { amount: f.amount(usual), category: c.name })}
                      aria-label={t("budget.plan.useUsual", { amount: f.amount(usual), category: c.name })}
                      className="relative block max-w-full rounded text-left text-[12.5px] leading-snug text-ink-2 underline decoration-ink-3/60 decoration-dotted underline-offset-[3px] outline-none transition-colors after:absolute after:-inset-y-1.5 after:inset-x-0 hover:text-gold-bright focus-visible:ring-2 focus-visible:ring-gold/60"
                    >
                      {t("budget.plan.usually", { amount: f.amount(usual) })}
                    </button>
                  ) : (
                    <p className="line-clamp-2 [overflow-wrap:anywhere] text-[12.5px] leading-snug text-ink-3">
                      {usual > 0 ? t("budget.plan.usually", { amount: f.amount(usual) }) : t("budget.plan.never")}
                    </p>
                  )}
                </div>
                <div className="relative w-[6.75rem] shrink-0">
                  <MoneyInput
                    value={value}
                    onChange={(v) => setDraft((d) => ({ ...d, lines: { ...d.lines, [c.name]: v } }))}
                    prefix={f.currencySymbol}
                    placeholder="0"
                    className="h-10 bg-[#0f0f12]/85 text-right font-medium"
                    aria-label={c.name}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <div aria-hidden className="tear-h lg:hidden" />
      <div aria-hidden className="ticket-edge tear-v hidden lg:block" />
      <div className="flex flex-col rounded-b-[22px] bg-ticket px-5 pb-5 pt-2 lg:w-[268px] lg:shrink-0 lg:rounded-[0_22px_22px_0] lg:border-t-[3px] lg:border-t-[var(--entry-tint)] lg:pl-3 lg:pt-5">
        {/* stays in view beside a long list of categories */}
        <div className="lg:sticky lg:top-24">
          <PlanPath {...p} income={income} />
          <div className="mt-6 space-y-3">
            <Segmented
              value={draft.scope}
              onChange={(scope) => setDraft((d) => ({ ...d, scope }))}
              className="mx-auto max-w-xs"
              // "Dec": both have to fit side by side on the stub, in every language
              options={[
                { value: "default" as Scope, label: p.goesOn ? t("budget.scope.from", { month: f.monthShort(month) }) : t("budget.scope.default") },
                { value: "month" as Scope, label: t("budget.scope.month", { month: f.monthShort(month) }) },
              ]}
            />
            <p className="flex flex-wrap items-center justify-center gap-x-2 text-center text-xs text-ink-3">
              {p.replaced ? t("budget.replaces", { month: f.monthLong(p.replaced) }) : p.custom ? t("budget.hasOverride") : t("budget.usingDefault")}
              {p.custom && (
                <button type="button" onClick={p.onUseDefault} className="inline-flex items-center gap-1 text-gold hover:underline">
                  <RotateCcw className="h-3 w-3" /> {t("budget.resetDefault")}
                </button>
              )}
            </p>
            {/* smaller screens have it in the bar at the bottom, with what's left to save */}
            <div className="max-lg:hidden">
              <Button variant="primary" size="lg" onClick={p.onSave} disabled={!dirty} className="w-full">
                {t("budget.plan.save")}
              </Button>
              <button type="button" onClick={p.onReset} className={cn("mx-auto mt-2 block h-8 rounded-lg px-3 text-[13px] text-ink-3 transition-colors hover:text-ink", !dirty && "invisible")}>
                {t("common.reset")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </RiseSection>
  );
}

/** What comes in, what's planned, what's left: each said once */
function PlanPath({ draft, setDraft, planned, commitments, income, month, incomeAfter }: PlanTicketProps & { income: React.Ref<HTMLDivElement> }) {
  const { t, f } = useI18n();
  const net = parseAmount(draft.net);
  const gross = parseAmount(draft.gross);
  const left = round2(net - planned);
  const taxes = gross > 0 && net > 0 ? round2(gross - net) : 0;
  const points = [
    {
      key: "net",
      dot: <span className="h-[13px] w-[13px] rounded-full border-[2.5px] border-[var(--entry-tint)]" />,
      label: t("dash.kpi.income"),
      body: (
        <>
          {/* typed right where it's read, like the numbers under it */}
          <div ref={income} className="text-[22px] font-semibold leading-tight tracking-tight text-good">
            <PathAmount value={draft.net} onChange={(v) => setDraft((d) => ({ ...d, net: v }))} label={t("dash.kpi.income")} className="-ml-2.5 h-10 bg-good/[0.09] hover:bg-good/[0.15]" />
          </div>
          {/* where it comes from, ruled like a payslip: what's earned, what goes to taxes */}
          <dl className="mt-3 rounded-[13px] border border-white/[0.12] text-[12.5px] [&>div+div]:border-t [&>div+div]:border-white/[0.12]">
            <div className="flex min-h-11 items-center justify-between gap-2 py-1 pl-3 pr-1">
              <dt className="min-w-0 leading-snug text-ink-3">{t("budget.plan.beforeTaxes")}</dt>
              <dd className="shrink-0 text-sm font-semibold text-ink">
                <PathAmount value={draft.gross} onChange={(v) => setDraft((d) => ({ ...d, gross: v }))} label={t("budget.plan.beforeTaxes")} className="ml-0 sm:ml-0" />
              </dd>
            </div>
            <div className="flex min-h-11 items-center justify-between gap-2 py-1 pl-3 pr-3.5">
              <dt className="flex min-w-0 flex-wrap gap-x-1 leading-snug text-ink-3">
                {t("budget.plan.taxesRow")}
                {taxes > 0 && <span className="text-ink-3/70">{f.pct1(taxes / gross)}</span>}
              </dt>
              <dd className="tabular shrink-0 text-sm font-semibold text-ink-2">{taxes > 0 ? f.amount(taxes) : "—"}</dd>
            </div>
            <PaydayField value={draft.payday} net={net} onChange={(payday) => setDraft((d) => ({ ...d, payday }))} />
          </dl>
          {/* a new salary typed on a plan that's only for this month would be gone the next one, without a word */}
          <Collapse show={incomeAfter !== null}>
            {incomeAfter !== null && (
              <div className="pt-3 text-[12.5px] leading-snug">
                <Switch small checked={!!draft.keepIncome} onChange={(keepIncome) => setDraft((d) => ({ ...d, keepIncome }))} label={t("budget.income.keep")} />
                <p className="tabular mt-1.5 text-ink-3">
                  {draft.keepIncome
                    ? t("budget.income.goesOn", { month: f.monthShort(addMonths(month, 1)) })
                    : incomeAfter > 0
                      ? t("budget.income.after", { month: f.monthShort(addMonths(month, 1)), amount: f.amount(incomeAfter) })
                      : t("budget.income.afterNone", { month: f.monthShort(addMonths(month, 1)) })}
                </p>
              </div>
            )}
          </Collapse>
        </>
      ),
    },
    {
      key: "planned",
      dot: <Receipt className="h-[19px] w-[19px] text-[var(--entry-tint)]" />,
      label: t("budget.vs.planned"),
      body: (
        <>
          <AnimatedNumber smallCents value={planned} format={f.amount} className="block text-[22px] font-semibold leading-tight tracking-tight text-ink" />
          {commitments > 0 && <p className="mt-0.5 text-[12.5px] text-ink-3">{t("budget.plan.inclCommitments", { amount: f.amount(commitments) })}</p>}
        </>
      ),
    },
    {
      key: "left",
      dot: (
        <span className="grid h-6 w-6 place-items-center rounded-full bg-gold text-[#1b1406]">
          <PiggyBank className="h-[13px] w-[13px]" />
        </span>
      ),
      label: t(left < 0 && net > 0 ? "budget.plan.more" : "budget.plan.left"),
      body: (
        <>
          <AnimatedNumber
            smallCents
            value={net > 0 ? Math.abs(left) : 0}
            format={f.amount}
            className={cn("block text-[22px] font-semibold leading-tight tracking-tight", left < 0 && net > 0 ? "text-bad" : "text-gold-bright")}
          />
          {net > 0 && <p className="mt-0.5 text-[12.5px] text-ink-3">{left < 0 ? t("budget.plan.lower") : t("budget.plan.rate", { pct: f.pct(left / net) })}</p>}
        </>
      ),
    },
  ];
  return (
    <ol>
      {points.map((x, i) => (
        <li key={x.key} className="relative pb-5 pl-[42px] last:pb-0">
          {i < 2 && <span aria-hidden className="absolute bottom-0.5 left-3 top-7 w-0 border-l-2 border-dashed border-white/20" />}
          <span aria-hidden className="absolute left-0 top-0 grid h-[26px] w-[26px] place-items-center">
            {x.dot}
          </span>
          <div className="mb-1 flex min-h-[26px] items-center text-[13px] text-ink-3">{x.label}</div>
          {x.body}
        </li>
      ))}
    </ol>
  );
}
