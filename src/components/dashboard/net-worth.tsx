"use client";

import { useMemo } from "react";
import { asOf } from "@/lib/as-of";
import { worthChange } from "@/lib/goals";
import { useI18n } from "@/lib/i18n";
import type { Dataset } from "@/lib/types";
import { cn, currentMonth, lastDayOf, todayISO } from "@/lib/utils";
import { worthAhead, type WorthAhead } from "@/lib/worth-ahead";
import type { CardBodyProps } from "../charts/chart-card";
import { ChartCard, DataTable } from "../charts/kit";
import { WorthChart } from "../charts/worth-chart";
import { Explained } from "../explained";
import { GuardedLink } from "../shell/unsaved";
import { Card, CardHeader } from "../ui/card";
import { MoneyText } from "../ui/misc";

/** How many months are drawn, and how many of them are behind this one and ahead of it */
const SPANS = { 3: [1, 2], 6: [2, 4], 12: [5, 7] } as const;
export type Span = keyof typeof SPANS;

/** Net worth over the last months and the next ones, and what moves it: the Goals page has the rest of its past */
export function NetWorth({ ds: all, month, span, className }: { ds: Dataset; /** a month that's over is shown as it ended, and where it was heading then */ month: string; span: Span; className?: string }) {
  const { t, f } = useI18n();
  const over = month < currentMonth();
  const today = over ? lastDayOf(month) : todayISO();
  const ds = useMemo(() => (over ? asOf(all, today) : all), [all, over, today]);
  const [back, next] = SPANS[span];
  const worth = useMemo(() => worthAhead(ds, back, next, today), [ds, back, next, today]);
  const { past, ahead } = worth;
  const written = (n: number) => `${n < 0 ? "−" : ""}${f.amount(Math.abs(n))}`;
  const goals = (
    <GuardedLink href="/goals" className="mr-1.5 text-xs text-gold hover:underline">
      {t("nav.goals")} →
    </GuardedLink>
  );
  if (!past.length) {
    return (
      <Card className={className}>
        <CardHeader title={t("nw.title")} />
        <p className="text-sm text-ink-3">
          {over && all.balances.length > 0 ? (
            t("dash.nw.noneThen", { month: f.monthLong(month) })
          ) : (
            <>
              {t("dash.nw.empty")}{" "}
              <GuardedLink href="/goals" className="whitespace-nowrap text-gold hover:underline">
                {t("dash.nw.add")} →
              </GuardedLink>
            </>
          )}
        </p>
      </Card>
    );
  }
  const now = past[past.length - 1].total;
  const end = ahead.at(-1);
  // without the balances of accounts that were there already: the line goes up by them, and that isn't growth
  const grew = !end && past.length > 1 ? worthChange(ds, lastDayOf(past[0].month), today) : null;
  const looks = new Map(ds.categories.map((c) => [c.name, c.color]));

  return (
    <ChartCard
      viewKey="dash.netWorth"
      className={className}
      title={t("nw.title")}
      snug
      action={goals}
      table={
        <DataTable
          head={["", t("nw.total"), ...(end ? [t("dash.fc.range")] : [])]}
          rows={[
            ...past.map((p) => [f.monthLong(p.month), written(p.total), ...(end ? ["—"] : [])]),
            ...ahead.map((p) => [f.monthLong(p.month), written(p.total), p.low === p.high ? "—" : `${written(p.low)} – ${written(p.high)}`]),
          ]}
        />
      }
    >
      <p className="tabular -mt-2 flex flex-wrap items-baseline gap-x-2.5">
        <span className={cn("text-[28px] font-semibold leading-tight tracking-tight", now < 0 ? "text-bad" : "text-ink")}>
          <MoneyText text={written(now)} />
        </span>
        {end ? (
          <span className="text-sm text-ink-2">
            {over ? t("dash.nw.thenAbout", { month: f.monthYear(month) }) : t("dash.nw.nowAbout")} <b className={cn("font-semibold", end.total < now ? "text-bad" : "text-good")}>{written(end.total)}</b> <span className="whitespace-nowrap">{t("dash.nw.by", { month: f.monthYear(end.month) })}</span>
          </span>
        ) : (
          grew &&
          grew.change !== 0 && (
            <span className={cn("text-sm", grew.change > 0 ? "text-good" : "text-bad")}>
              {t("dash.goals.nwChange", { amount: `${grew.change > 0 ? "+" : "−"}${f.amount(Math.abs(grew.change))}`, month: f.monthShort(past[0].month) })}
            </span>
          )
        )}
      </p>
      {past.length + ahead.length > 1 && (
        <WorthChart
          past={past}
          ahead={ahead}
          marks={worth.ends.map((e) => ({ month: e.month, name: e.plan.name, monthly: e.monthly, color: looks.get(e.plan.category) ?? "#6b6a72" }))}
          ended={over}
          written={written}
          className="mt-3 h-56 sm:h-[17rem]"
        />
      )}
      {end ? (
        <Moves worth={worth} />
      ) : (
        <p className="mt-3 border-t border-line pt-3 text-[13px] text-ink-3">
          {t(worth.waits === "days" ? "dash.nw.noDays" : "dash.nw.noIncome")}{" "}
          {worth.waits !== "days" && (
            <GuardedLink href="/budget?side=plan" className="whitespace-nowrap text-gold hover:underline">
              {t("dash.split.setIncome")} →
            </GuardedLink>
          )}
        </p>
      )}
    </ChartCard>
  );
}

/** What moves it in a usual month, each saying where it comes from, and what they come to: a list on phones */
function Moves({ worth: { moves, saving, buys, losing, unlogged, since } }: { worth: WorthAhead }) {
  const { t, f } = useI18n();
  const signed = (n: number) => `${n < 0 ? "−" : "+"}${f.amount(Math.abs(n))}`;
  const all: { key: string; amount: number; label: string; card: Pick<CardBodyProps, "rows" | "note"> }[] = [
    {
      key: "saved",
      amount: moves.saved,
      label: t(moves.saved < 0 ? "dash.nw.overspent" : "dash.nw.saved"),
      card: {
        rows: [
          { label: t("dash.nw.pay"), value: signed(saving.income) },
          ...(saving.side > 0 ? [{ label: t("dash.nw.side"), value: signed(saving.side) }] : []),
          { label: t("dash.nw.everyday"), value: signed(-saving.everyday) },
          { label: t("dash.nw.committed"), value: signed(-saving.committed) },
        ],
        note: t("dash.nw.savedWhy"),
      },
    },
    {
      key: "owed",
      amount: moves.owed,
      label: t(moves.owed < 0 ? "dash.nw.owedMore" : "dash.nw.owed"),
      card: {
        rows: buys > 0 ? [{ label: t("dash.nw.paidDown"), value: signed(moves.owed + buys) }, { label: t("dash.nw.buys"), value: signed(-buys) }] : undefined,
        note: t("dash.nw.owedWhy"),
      },
    },
    {
      key: "lost",
      amount: moves.lost,
      label: losing.length === 1 ? t("dash.nw.loses", { name: losing[0].name }) : t("dash.nw.lose"),
      card: { rows: losing.map((a) => ({ key: a.id, label: a.name, value: t("dash.nw.aYear", { pct: f.pct1(a.depreciation / 100) }) })), note: t("dash.nw.losesWhy") },
    },
    {
      key: "unlogged",
      amount: moves.unlogged,
      label: t(moves.unlogged > 0 ? "dash.nw.grew" : "dash.nw.unlogged"),
      card: unlogged
        ? {
            rows: [
              { label: t("dash.nw.expected"), value: signed(unlogged.expected) },
              { label: t("dash.nw.moved"), value: signed(unlogged.moved) },
            ],
            note: t(moves.unlogged > 0 ? "dash.nw.grewWhy" : "dash.nw.unloggedWhy", { from: f.dateShort(unlogged.from), to: f.dateShort(unlogged.to) }),
          }
        : {},
    },
  ];
  const some = all.filter((m) => m.amount !== 0);
  if (!some.length) some.push(all[0]);
  // on its own, what's saved is all of it
  if (some.length === 1) some[0].label = t("dash.nw.each");
  const row = "flex w-full items-baseline justify-between gap-4 py-[5px] text-left text-[13px] @[40rem]:block @[40rem]:min-w-0 @[40rem]:flex-1 @[40rem]:py-0 @[40rem]:text-xs";
  const amount = "shrink-0 whitespace-nowrap @[40rem]:mt-0.5 @[40rem]:block @[40rem]:text-[14.5px]";
  return (
    <div className="mt-3 border-t border-line pt-2 @container">
      <div className="tabular @[40rem]:flex @[40rem]:gap-5 @[40rem]:pt-1.5">
        {some.map((m) => (
          <Explained key={m.key} label={`${m.label}: ${signed(m.amount)}`} card={{ title: m.label, total: signed(m.amount), ...m.card }} className={cn(row, "rounded-md")}>
            <span className="min-w-0 text-ink-2 @[40rem]:block @[40rem]:text-ink-3">{m.label}</span>
            <span className={cn(amount, "font-medium @[40rem]:font-semibold", m.amount < 0 ? "text-bad" : "text-good")}>{signed(m.amount)}</span>
          </Explained>
        ))}
        {some.length > 1 && (
          <p className={cn(row, "mt-1.5 border-t border-line pt-2.5 @[40rem]:mt-0 @[40rem]:border-0 @[40rem]:pt-0")}>
            <span className="text-ink @[40rem]:block @[40rem]:text-ink-3">{t("dash.nw.each")}</span>
            <span className={cn(amount, "font-semibold text-ink")}>{signed(moves.total)}</span>
          </p>
        )}
      </div>
      {since && <p className="mt-2.5 text-xs text-ink-3 @[40rem]:mt-3">{t("dash.nw.since", { date: f.date(since) })}</p>}
    </div>
  );
}
