"use client";

import { BellRing, CalendarPlus, ChevronDown, Landmark, Plus } from "lucide-react";
import { useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { balanceHistory, checkInMonths, checkInStatus, latestBalances, netWorth, netWorthSeries, signedBalance, worthChange } from "@/lib/goals";
import { downloadFile } from "@/lib/files";
import { monthlyReminderIcs } from "@/lib/ics";
import { useI18n } from "@/lib/i18n";
import { installmentsOf } from "@/lib/plans";
import { isDebt, type Account, type Dataset } from "@/lib/types";
import { useMutate } from "@/lib/data/hooks";
import { inOrder } from "@/lib/reorder";
import { useView } from "@/lib/ui-store";
import { useMediaQuery } from "@/lib/use-media";
import { addMonths, cn, currentMonth, lastDayOf, monthOf, monthsBetween, round2, sum, todayISO } from "@/lib/utils";
import { ChartTip } from "../charts/chart-card";
import { axisProps, BAD, ChartArea, ChartCard, DataTable, FOLLOWS, GOLD, GOOD, INK } from "../charts/kit";
import { DayGrid } from "../entry/cells";
import { Panel } from "../entry/panel";
import { ACCOUNT_TYPE_ICON, CategoryIcon } from "../icons";
import { GuardedLink } from "../shell/unsaved";
import { Button } from "../ui/button";
import { Card, CardHeader } from "../ui/card";
import { DragList, LIFTED } from "../ui/drag-list";
import { Segmented } from "../ui/form";
import { AnimatedNumber, EmptyState } from "../ui/misc";

type Mark = "done" | "due" | "next" | "none";
/** how much room each month has: its name and a dot with a tick, its initial and a smaller one, or a small dot (a long range) */
type Size = "lg" | "md" | "dot";

/** Under each month of the chart: a tick when balances were typed that month, a gold dashed ring when this month's is due */
function MonthTick({ x = 0, y = 0, label, mark, size }: { x?: number; y?: number; label: string | null; mark: Mark; size: Size }) {
  const r = size === "lg" ? 9.5 : size === "md" ? 8 : 3.5;
  const dot = size === "dot";
  return (
    <g transform={`translate(${x},${y + 4})`}>
      <circle
        cy={r}
        r={r}
        fill={mark === "done" ? (dot ? GOOD : `${GOOD}1f`) : mark === "due" ? `${GOLD}17` : "none"}
        stroke={mark === "done" ? (dot ? "none" : `${GOOD}66`) : mark === "due" ? GOLD : mark === "next" ? INK.axis : "#ffffff24"}
        strokeWidth={mark === "due" ? 1.5 : 1}
        strokeDasharray={mark === "due" && !dot ? "2.5 2" : undefined}
      />
      {mark === "done" && !dot && <path d={`M${-r * 0.36} ${r} l${r * 0.26} ${r * 0.28} l${r * 0.48} ${-r * 0.56}`} fill="none" stroke={GOOD} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />}
      {label && (
        <text y={r * 2 + (dot ? 14 : 15)} textAnchor="middle" fontSize={size === "lg" ? 11 : 10.5} fill={mark === "due" ? GOLD : INK.muted} fontWeight={mark === "due" ? 500 : 400}>
          {label}
        </text>
      )}
    </g>
  );
}

/** How far back the chart goes, in months ("all": from the first check-in) */
const RANGES = ["6", "12", "24", "60", "all"] as const;
type Range = (typeof RANGES)[number];

export function NetWorthCard({ ds, className }: { ds: Dataset; className?: string }) {
  const { t, f } = useI18n();
  const [chartWidth, setChartWidth] = useState(0);
  const [range, setRange] = useView<Range>("goals.netWorth.range", "12", RANGES);
  // the months there's history for, this one included: only the ranges shorter than that are worth offering
  const firstCheck = ds.balances.reduce<string | null>((m, b) => (m === null || b.date < m ? b.date : m), null);
  const history = firstCheck ? monthsBetween(monthOf(firstCheck), currentMonth()) + 1 : 0;
  const ranges = RANGES.filter((r) => r === "all" || Number(r) < history);
  const months = range === "all" || !ranges.includes(range) ? history : Number(range);
  const series = netWorthSeries(ds, currentMonth(), Math.max(1, months));
  // month names need about 40px each; below that their initials and smaller dots; a long range gets small dots and a name every few months
  const per = series.length ? Math.max(0, chartWidth - 68) / series.length : 0;
  const size: Size = per >= 40 ? "lg" : per >= 22 ? "md" : "dot";
  const every = size === "dot" ? ([2, 3, 6, 12].find((n) => per * n >= 46) ?? 12) : 1;
  const labelOf = (m: string): string | null => {
    if (size === "lg") return f.monthShort(m);
    if (size === "md") return f.monthShort(m).slice(0, 1);
    const n = Number(m.slice(5, 7));
    if ((n - 1) % every) return null;
    return every >= 12 ? m.slice(0, 4) : n === 1 ? `${f.monthShort(m)} ’${m.slice(2, 4)}` : f.monthShort(m);
  };
  const now = netWorth(ds);
  const first = series[0];
  const growth = first && series.length > 1 ? worthChange(ds, lastDayOf(first.month), todayISO()) : null;
  const change = growth?.change ?? null;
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
      action={
        ranges.length > 1 && (
          <Segmented
            size="sm"
            value={ranges.includes(range) ? range : "all"}
            onChange={setRange}
            options={ranges.map((r) => ({ value: r, label: r === "all" ? t("common.all") : t(`nw.range.${r}`) }))}
          />
        )
      }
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
        {/* the line goes up by it too, and that isn't growth */}
        {!!growth?.brought && <p className="mt-0.5 text-[12.5px] text-ink-3">{t("nw.brought", { amount: f.amount(growth.brought) })}</p>}
      </div>
      {series.length === 0 ? (
        <p className="flex flex-1 items-center justify-center py-10 text-center text-sm text-ink-3">{t("nw.empty")}</p>
      ) : (
        <ChartArea min="min-h-60">
          <ResponsiveContainer onResize={(w) => setChartWidth(w)}>
            <AreaChart {...FOLLOWS} data={series} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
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
                height={size === "lg" ? 50 : size === "md" ? 44 : 34}
                tick={(p) => {
                  const m = String(p.payload?.value ?? "");
                  return <MonthTick x={Number(p.x)} y={Number(p.y)} label={labelOf(m)} mark={markOf(m)} size={size} />;
                }}
              />
              <YAxis {...axisProps} width={56} tickFormatter={(v: number) => f.moneyCompact(v)} />
              <ReferenceLine y={0} stroke={INK.axis} />
              <Tooltip
                cursor={{ stroke: "#ffffff30" }}
                content={({ active, payload, label, coordinate }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as { assets: number; debts: number; total: number };
                  const m = String(label);
                  const before = addMonths(m, -1);
                  const grew = worthChange(ds, lastDayOf(before), lastDayOf(m))?.change ?? 0;
                  const mark = markOf(m);
                  return (
                    <ChartTip
                      at={coordinate}
                      value={p.total}
                      title={f.monthLong(m)}
                      total={f.amount(p.total)}
                      parts={p.debts > 0 ? [{ name: t("nw.assets"), amount: p.assets, color: GOOD }, { name: t("nw.debts"), amount: p.debts, color: BAD }] : []}
                      of={p.assets + p.debts}
                      written={f.amount}
                      note={
                        (grew !== 0 || mark !== "done") && (
                          <>
                            {grew !== 0 && (
                              <p>
                                <span className={grew > 0 ? "text-good" : "text-bad"}>
                                  {grew > 0 ? "+" : ""}
                                  {f.amount(grew)}
                                </span>{" "}
                                {t("nw.since", { month: f.monthName(before) })}
                              </p>
                            )}
                            {/* why it didn't move, or may still */}
                            {mark !== "done" && (
                              <p>
                                {t("nw.mark.title")}: {markText[mark]}
                              </p>
                            )}
                          </>
                        )
                      }
                    />
                  );
                }}
              />
              <Area isAnimationActive={false} type="monotone" dataKey="total" stroke={GOLD} strokeWidth={2.25} fill="url(#nw-fill)" dot={series.length <= 24 ? { r: 3, fill: GOLD, stroke: INK.surface, strokeWidth: 2 } : false} activeDot={{ r: 5 }} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartArea>
      )}
    </ChartCard>
  );
}

/** An account's balances at its last check-ins, as a small line (what's owed, in red, for a debt) */
function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <span className="w-11 shrink-0 sm:w-16" />;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const n = values.length - 1;
  const pts = values.map((v, i) => `${((i / n) * 100).toFixed(2)},${(22 - ((v - lo) / (hi - lo || 1)) * 20).toFixed(2)}`).join(" ");
  return (
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-[22px] w-11 shrink-0 overflow-visible sm:h-6 sm:w-16" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** The day of the month to be reminded on: one of the 28 every month has */
function CheckInDay({ value, onChange }: { value: number; onChange: (day: number) => void }) {
  const { t } = useI18n();
  const phone = useMediaQuery("(max-width: 639px)");
  const [open, setOpen] = useState(false);
  return (
    <Panel
      phone={phone}
      open={open}
      onOpenChange={setOpen}
      title={t("ci.day")}
      align="end"
      className="w-[19rem]"
      trigger={
        <button
          type="button"
          aria-label={`${t("ci.day")}: ${value}`}
          className="group/day flex h-9 shrink-0 items-center gap-2 rounded-xl border border-line bg-surface-2/80 px-3 text-sm text-ink outline-none transition-colors hover:border-line-strong focus-visible:border-gold/60 focus-visible:ring-2 focus-visible:ring-gold/20 data-[state=open]:border-gold/60"
        >
          {t("ci.dayN", { day: value })}
          <ChevronDown aria-hidden className="h-4 w-4 text-ink-3 transition-transform duration-200 group-data-[state=open]/day:rotate-180" />
        </button>
      }
    >
      <DayGrid
        label={t("ci.day")}
        value={value}
        last={28}
        onPick={(day) => {
          setOpen(false);
          if (day !== value) onChange(day);
        }}
      />
    </Panel>
  );
}

export function AccountsCard({ ds, onAdd, onEdit, className }: { ds: Dataset; onAdd: () => void; onEdit: (id: string) => void; className?: string }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const latest = latestBalances(ds.balances);
  const status = checkInStatus(ds);
  const stale = new Set(status.stale.map((a) => a.id));
  // the order just dropped, shown until the data has it: from then on the data says (a save that's refused puts the old one back)
  const [dropped, setDropped] = useState<{ ids: string[]; over: Account[] } | null>(null);
  if (dropped && dropped.over !== ds.accounts) setDropped(null);
  const accounts = dropped?.over === ds.accounts ? inOrder(ds.accounts, dropped.ids, (a) => a.id) : ds.accounts;
  // closed ones stay under the rest
  const open = accounts.filter((a) => !a.archived).map((a) => ({ ...a, key: a.id }));
  const closed = accounts.filter((a) => a.archived);
  const reorder = (list: Account[]) => {
    const ids = [...list, ...closed].map((a) => a.id);
    setDropped({ ids, over: ds.accounts });
    mutate.mutate({ op: "orderAccounts", ids });
  };
  // installments still to pay count as debts in the net worth, without an account of their own
  const today = todayISO();
  const owing = ds.plans
    .filter((p) => p.kind === "installments" && p.status === "active" && p.countAsDebt)
    .map((p) => ({ name: p.name, owed: round2(sum(installmentsOf(p, ds.transactions), (x) => (x.date > today ? x.amount : 0))) }))
    .filter((p) => p.owed > 0);
  const owed = round2(sum(owing, (p) => p.owed));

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

  /** `grip`: its dots, or the room they take */
  const row = (a: Account, grip: React.ReactNode, held = false) => {
    const b = latest.get(a.id);
    const value = b ? signedBalance(a, b.balance) : null;
    const debt = isDebt(a.type);
    const history = balanceHistory(ds.balances, a.id);
    const d = a.archived ? null : history.change;
    return (
      <div className={cn("flex items-center rounded-xl transition-colors", held ? LIFTED : "hover:bg-white/[0.04]", a.archived && "opacity-50")}>
        {grip}
        <button
          onClick={() => onEdit(a.id)}
          className={cn("flex min-w-0 flex-1 items-center gap-2.5 rounded-xl py-2 pr-2 sm:gap-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-gold/60", grip ? "pl-0.5" : "pl-2")}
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
      </div>
    );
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
        // on phones the dots go into the card's own margin, to leave the names more room
        <div className={cn("-mx-2", open.length > 1 && "max-sm:-ml-3.5")}>
          <DragList items={open} onChange={reorder} nameOf={(a) => a.name} slotClassName="rounded-xl" itemClassName="pb-0.5">
            {(a, grip, held) => row(a, open.length > 1 && grip, held)}
          </DragList>
          {closed.map((a) => (
            <div key={a.id} className="pb-0.5">
              {row(a, open.length > 1 && <span className="w-8 shrink-0" />)}
            </div>
          ))}
        </div>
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
          <CheckInDay value={ds.settings.checkInDay} onChange={(checkInDay) => mutate.mutate({ op: "saveSettings", settings: { ...ds.settings, checkInDay } })} />
          <Button size="icon-sm" variant="ghost" onClick={addReminder} aria-label={t("ci.calendar")} title={t("ci.calendar")}>
            <CalendarPlus className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </Card>
  );
}
