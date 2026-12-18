"use client";

import { BellRing, CalendarPlus, Landmark, Plus } from "lucide-react";
import { useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { balanceHistory, checkInMonths, checkInStatus, latestBalances, netWorth, netWorthSeries, signedBalance } from "@/lib/goals";
import { downloadFile } from "@/lib/files";
import { monthlyReminderIcs } from "@/lib/ics";
import { useI18n } from "@/lib/i18n";
import { installmentsOf } from "@/lib/plans";
import { isDebt, type Dataset } from "@/lib/types";
import { useMutate } from "@/lib/data/hooks";
import { cn, currentMonth, round2, todayISO } from "@/lib/utils";
import { axisProps, BAD, ChartArea, ChartCard, DataTable, GOLD, GOOD, INK, TooltipBox } from "../charts/kit";
import { ACCOUNT_TYPE_ICON, CategoryIcon } from "../icons";
import { GuardedLink } from "../shell/unsaved";
import { Button } from "../ui/button";
import { Card, CardHeader } from "../ui/card";
import { Select } from "../ui/form";
import { AnimatedNumber, EmptyState } from "../ui/misc";

type Mark = "done" | "due" | "next" | "none";

/** Under each month of the chart: a tick when balances were typed that month, a gold dashed ring when this month's is due */
function MonthTick({ x = 0, y = 0, label, mark, small }: { x?: number; y?: number; label: string; mark: Mark; small: boolean }) {
  const r = small ? 8 : 9.5;
  return (
    <g transform={`translate(${x},${y + 4})`}>
      <circle
        cy={r}
        r={r}
        fill={mark === "done" ? `${GOOD}1f` : mark === "due" ? `${GOLD}17` : "none"}
        stroke={mark === "done" ? `${GOOD}66` : mark === "due" ? GOLD : mark === "next" ? INK.axis : "#ffffff12"}
        strokeWidth={mark === "due" ? 1.5 : 1}
        strokeDasharray={mark === "due" ? "2.5 2" : undefined}
      />
      {mark === "done" && <path d={`M${-r * 0.36} ${r} l${r * 0.26} ${r * 0.28} l${r * 0.48} ${-r * 0.56}`} fill="none" stroke={GOOD} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />}
      <text y={r * 2 + 15} textAnchor="middle" fontSize={small ? 10.5 : 11} fill={mark === "due" ? GOLD : INK.muted} fontWeight={mark === "due" ? 500 : 400}>
        {label}
      </text>
    </g>
  );
}

export function NetWorthCard({ ds, className }: { ds: Dataset; className?: string }) {
  const { t, f } = useI18n();
  // month names need about 40px each: below that, initials and smaller dots
  const [chartWidth, setChartWidth] = useState(0);
  const wide = chartWidth >= 480;
  const series = netWorthSeries(ds, currentMonth(), 12);
  const now = netWorth(ds);
  const first = series[0];
  const change = first && series.length > 1 ? round2(now.total - first.total) : null;
  const checked = checkInMonths(ds.balances);
  const status = checkInStatus(ds);
  const markOf = (m: string): Mark => (checked.has(m) ? "done" : m === currentMonth() ? (status.due ? "due" : "next") : "none");
  const markText = { done: t("nw.mark.done"), due: t("nw.mark.due"), next: t("nw.mark.next"), none: t("nw.mark.none") };

  return (
    <ChartCard
      viewKey="goals.netWorth"
      className={className}
      title={t("nw.title")}
      subtitle={t("nw.subtitle")}
      table={
        series.length ? (
          <DataTable
            head={["", t("nw.assets"), t("nw.debts"), t("nw.total"), t("nw.mark.title")]}
            rows={series.map((p) => [f.monthLong(p.month), f.amount(p.assets), f.amount(p.debts), f.amount(p.total), markText[markOf(p.month)]])}
          />
        ) : undefined
      }
    >
      <div className="mb-4">
        <AnimatedNumber smallCents value={now.total} format={f.amount} className={cn("block text-3xl font-semibold tracking-tight sm:text-[34px]", now.total < 0 ? "text-bad" : "text-ink")} />
        <p className="mt-1 text-[13px] text-ink-2">
          {change !== null && change !== 0 && (
            <>
              <span className={change > 0 ? "text-good" : "text-bad"}>
                {change > 0 ? "+" : ""}
                {f.amount(change)}
              </span>{" "}
              {t("nw.since", { month: f.monthLong(first.month) })}
              <span className="hidden text-ink-3 sm:inline"> · </span>
            </>
          )}
          <span className={cn("text-ink-3", change !== null && change !== 0 && "hidden sm:inline")}>
            {t("nw.assets")} {f.amount(now.assets)} · {t("nw.debts")} {f.amount(now.debts)}
          </span>
        </p>
      </div>
      {series.length === 0 ? (
        <p className="flex flex-1 items-center justify-center py-10 text-center text-sm text-ink-3">{t("nw.empty")}</p>
      ) : (
        <ChartArea min="min-h-60">
          <ResponsiveContainer onResize={(w) => setChartWidth(w)}>
            <AreaChart data={series} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="nw-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={GOLD} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={GOLD} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={INK.grid} />
              <XAxis
                dataKey="month"
                {...axisProps}
                interval={0}
                height={wide ? 50 : 44}
                tick={(p) => {
                  const m = String(p.payload?.value ?? "");
                  return <MonthTick x={Number(p.x)} y={Number(p.y)} label={wide ? f.monthShort(m) : f.monthShort(m).slice(0, 1)} mark={markOf(m)} small={!wide} />;
                }}
              />
              <YAxis {...axisProps} width={56} tickFormatter={(v: number) => f.moneyCompact(v)} />
              <ReferenceLine y={0} stroke={INK.axis} />
              <Tooltip
                cursor={{ stroke: "#ffffff30" }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as { assets: number; debts: number; total: number };
                  return (
                    <TooltipBox
                      title={f.monthLong(String(label))}
                      rows={[
                        { label: t("nw.total"), value: f.amount(p.total), color: GOLD },
                        { label: t("nw.assets"), value: f.amount(p.assets) },
                        { label: t("nw.debts"), value: f.amount(p.debts) },
                        { label: t("nw.mark.title"), value: markText[markOf(String(label))] },
                      ]}
                    />
                  );
                }}
              />
              <Area isAnimationActive={false} type="monotone" dataKey="total" stroke={GOLD} strokeWidth={2.25} fill="url(#nw-fill)" dot={{ r: 3, fill: GOLD, stroke: INK.surface, strokeWidth: 2 }} activeDot={{ r: 5 }} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartArea>
      )}
    </ChartCard>
  );
}

/** An account's balances at its last check-ins, as a small line (what's owed, in red, for a debt) */
function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <span className="w-[52px] shrink-0 sm:w-16" />;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const n = values.length - 1;
  const pts = values.map((v, i) => `${((i / n) * 100).toFixed(2)},${(22 - ((v - lo) / (hi - lo || 1)) * 20).toFixed(2)}`).join(" ");
  return (
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-[22px] w-[52px] shrink-0 overflow-visible sm:h-6 sm:w-16" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function AccountsCard({ ds, onAdd, onEdit, className }: { ds: Dataset; onAdd: () => void; onEdit: (id: string) => void; className?: string }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const latest = latestBalances(ds.balances);
  const status = checkInStatus(ds);
  const stale = new Set(status.stale.map((a) => a.id));
  const accounts = [...ds.accounts].sort((a, b) => Number(a.archived) - Number(b.archived));
  // installments still to pay count as debts in the net worth, without an account of their own
  const today = todayISO();
  const owing = ds.plans
    .filter((p) => p.kind === "installments" && p.status === "active" && p.countAsDebt)
    .map((p) => ({ name: p.name, owed: round2(installmentsOf(p, ds.transactions).reduce((a, x) => a + (x.date > today ? x.amount : 0), 0)) }))
    .filter((p) => p.owed > 0);
  const owed = round2(owing.reduce((a, p) => a + p.owed, 0));

  const addReminder = () => {
    const ics = monthlyReminderIcs({
      title: t("ci.calendarEvent"),
      description: t("ci.due.body"),
      url: `${window.location.origin}/goals?checkin=1`,
      firstDate: status.nextDate,
      day: ds.settings.checkInDay,
    });
    downloadFile("gelbien-checkin.ics", ics, "text/calendar;charset=utf-8");
  };

  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader
        title={t("acc.title")}
        subtitle={t("acc.subtitle")}
        action={
          <Button size="icon-sm" variant="outline" onClick={onAdd} aria-label={t("acc.add")} title={t("acc.add")}>
            <Plus className="h-4 w-4" />
          </Button>
        }
      />
      {accounts.length === 0 ? (
        <EmptyState icon={<Landmark className="h-6 w-6" />} title={t("acc.empty.title")} body={t("acc.empty.body")} />
      ) : (
        <ul className="-mx-2 space-y-0.5">
          {accounts.map((a) => {
            const b = latest.get(a.id);
            const value = b ? signedBalance(a, b.balance) : null;
            const debt = isDebt(a.type);
            const history = balanceHistory(ds.balances, a.id);
            const d = a.archived ? null : history.change;
            return (
              <li key={a.id}>
                <button
                  onClick={() => onEdit(a.id)}
                  className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-white/[0.04]", a.archived && "opacity-50")}
                >
                  <CategoryIcon icon={ACCOUNT_TYPE_ICON[a.type]} color={a.color} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-ink">{a.name}</span>
                    <span className="block truncate text-[11px] text-ink-3">
                      {a.institution || t(`acc.type.${a.type}`)}
                      {!a.archived && (
                        <span className={cn(stale.has(a.id) && "text-warn")} title={stale.has(a.id) ? t("acc.stale") : undefined}>
                          {" · "}
                          {b ? f.dateShort(b.date) : t("acc.noBalance")}
                        </span>
                      )}
                    </span>
                  </span>
                  {!a.archived && <Spark values={history.values} color={debt ? BAD : a.color} />}
                  <span className="shrink-0 text-right">
                    <span className={cn("tabular block text-[13px] font-medium", value !== null && value < 0 ? "text-bad" : "text-ink")}>{value === null ? "—" : f.amount(value)}</span>
                    {d !== null && d !== 0 && (
                      // a debt going up is bad news, an asset going down only worth a quiet note
                      <span className={cn("tabular block text-[11px]", debt ? (d > 0 ? "text-bad" : "text-good") : d > 0 ? "text-good" : "text-ink-3")} title={t("acc.change")}>
                        {d > 0 ? "+" : ""}
                        {f.amount(d)}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {owed > 0 && (
        <p className="mt-2 flex items-center gap-3 border-t border-line pt-3 text-[12px] text-ink-3">
          <span className="min-w-0 flex-1 truncate">{t("acc.installments", { names: owing.map((p) => p.name).join(", "), amount: f.amount(owed) })}</span>
          <GuardedLink href="/budget?side=month" className="shrink-0 text-gold hover:underline">
            {t("nav.budget")} →
          </GuardedLink>
        </p>
      )}

      {/* when the check-in comes round, and a reminder for the calendar */}
      <div className="mt-auto pt-4">
        <div className="flex items-center gap-2 border-t border-line pt-4">
        <BellRing className="h-4 w-4 shrink-0 text-gold" />
        <span className="min-w-0 flex-1 truncate text-xs text-ink-3">{t("ci.next", { date: f.dateShort(status.nextDate) })}</span>
        <div className="w-24 shrink-0">
          <Select
            aria-label={t("ci.day")}
            value={ds.settings.checkInDay}
            onChange={(e) => mutate.mutate({ op: "saveSettings", settings: { ...ds.settings, checkInDay: Number(e.target.value) } })}
            className="h-9 text-base sm:text-sm"
          >
            {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
              <option key={day} value={day}>
                {t("ci.dayN", { day })}
              </option>
            ))}
          </Select>
        </div>
          <Button size="icon-sm" variant="ghost" onClick={addReminder} aria-label={t("ci.calendar")} title={t("ci.calendar")}>
            <CalendarPlus className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </Card>
  );
}
