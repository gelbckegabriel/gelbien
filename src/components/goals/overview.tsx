"use client";

import { BellRing, CalendarPlus, Hourglass, Landmark, PiggyBank, Plus, Target } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { checkInStatus, latestBalances, netWorth, netWorthSeries, savingsPlan, signedBalance } from "@/lib/goals";
import { downloadFile } from "@/lib/files";
import { monthlyReminderIcs } from "@/lib/ics";
import { useI18n } from "@/lib/i18n";
import type { Dataset } from "@/lib/types";
import { useMutate } from "@/lib/data/hooks";
import { cn, currentMonth, round2 } from "@/lib/utils";
import { AllocationBar } from "../allocation-bar";
import { axisProps, ChartArea, ChartCard, DataTable, GOLD, INK, TooltipBox } from "../charts/kit";
import { ACCOUNT_TYPE_ICON, CategoryIcon } from "../icons";
import { BarMark, PlanHeadline } from "../plan-summary";
import { GuardedLink } from "../shell/unsaved";
import { Button } from "../ui/button";
import { Card, CardHeader } from "../ui/card";
import { FactIcon, FactLine } from "../ui/fact-line";
import { Select } from "../ui/form";
import { AnimatedNumber, Badge, Delta, EmptyState } from "../ui/misc";

// more goals than this fold into one line
const GOAL_LINES = 4;

/**
 * What's left of the month's savings once the goals have had theirs, next to those savings (what the
 * budget plans to save, or without a budget what's been saved lately), then a line for each thing behind it.
 */
export function PlanCard({ ds }: { ds: Dataset }) {
  const { t, f } = useI18n();
  const { active, waiting, allocated, planned, actual, basis, free } = savingsPlan(ds);
  const short = free !== null && free < 0;
  const room = Math.max(0, basis ?? 0);
  const range = actual ? (actual.from === actual.to ? f.monthShort(actual.from) : `${f.monthShort(actual.from)} – ${f.monthShort(actual.to)}`) : "";
  const perMonth = (n: number) => t("budget.subs.perMonth", { amount: f.amount(n) });
  // saving less than planned: spending has run over the budget
  const shortfall = planned && actual ? round2(planned.saved - actual.saved) : 0;
  const listed = active.length > GOAL_LINES ? active.slice(0, GOAL_LINES - 1) : active;
  const folded = active.slice(listed.length);
  const lines = listed.length + (folded.length > 0 ? 1 : 0) + (waiting.length > 0 ? 1 : 0) + (actual ? 1 : 0);
  const savings = t(planned ? "budget.plan.savings" : "goals.plan.usual");

  return (
    <Card className="@container">
      <CardHeader
        title={t("goals.plan.title")}
        subtitle={f.monthLong(currentMonth())}
        action={free !== null && <Badge tone={short ? "bad" : "good"}>{t(short ? "goals.plan.tooMuch" : "goals.plan.fits")}</Badge>}
      />
      {basis === null || free === null ? (
        <>
          <PlanHeadline label={t("goals.plan.allocated")} value={allocated} />
          <p className="mt-1 text-[13px] text-ink-3">
            {t("goals.plan.noIncome")}{" "}
            <GuardedLink href="/budget?side=plan" className="text-gold hover:underline">
              {t("nav.budget")} →
            </GuardedLink>
          </p>
        </>
      ) : (
        <PlanHeadline label={t(short ? "goals.plan.shortBy" : "goals.plan.free")} value={Math.abs(free)} bad={short} side={{ label: savings, value: basis }} />
      )}

      {/* flow-root: the bar's extra touch area stays out of this box, so the mark is as tall as the bar you see */}
      <div className={cn("relative mt-4 flow-root", short && room > 0 && "mb-7")}>
        <AllocationBar
          label={t("goals.plan.barLabel")}
          segments={active.map((g) => ({ name: g.name, color: g.color, value: g.monthlyContribution }))}
          total={basis}
          rest={{ name: t("goals.plan.free") }}
        />
        {short && room > 0 && <BarMark at={(room / allocated) * 100} label={savings} className="pointer-events-none" />}
      </div>

      {/* three lines share one row where there's room, so none is left alone under the others */}
      <ul className={cn("mt-4 grid gap-x-10 *:border-t *:border-line", lines === 3 ? "@[50rem]:grid-cols-3" : "@[44rem]:grid-cols-2")}>
        {listed.map((g) => (
          <FactLine
            key={g.id}
            icon={<CategoryIcon icon={g.icon} color={g.color} size="sm" />}
            label={g.name}
            note={room > 0 ? t("goals.plan.share", { pct: f.pct(g.monthlyContribution / room) }) : undefined}
            value={f.amount(g.monthlyContribution)}
          />
        ))}
        {folded.length > 0 && (
          <FactLine
            icon={
              <FactIcon>
                <Target />
              </FactIcon>
            }
            label={t("goals.plan.others")}
            note={folded.map((g) => g.name).join(", ")}
            value={f.amount(round2(folded.reduce((a, g) => a + g.monthlyContribution, 0)))}
          />
        )}
        {/* goals that start later, wait for another one, or skip this month (their own cards say which) */}
        {waiting.length > 0 && (
          <FactLine
            icon={
              <FactIcon>
                <Hourglass />
              </FactIcon>
            }
            label={t("goals.plan.waiting")}
            note={`${waiting.slice(0, 2).map((w) => w.goal.name).join(", ")}${waiting.length > 2 ? ` +${waiting.length - 2}` : ""}`}
            value={f.amount(0)}
            valueClassName="text-ink-3"
          />
        )}
        {actual && (
          <FactLine
            icon={
              <FactIcon tone="gold">
                <PiggyBank />
              </FactIcon>
            }
            label={t("goals.plan.actual")}
            note={
              actual.missingIncome
                ? t("goals.plan.someMissing", { range })
                : shortfall > 0
                  ? t("goals.plan.belowPlan", { range, amount: f.amount(shortfall) })
                  : t("goals.plan.average", { range })
            }
            value={perMonth(actual.saved)}
            valueClassName={actual.saved < 0 ? "text-bad" : shortfall > 0 ? "text-warn" : "text-good"}
          />
        )}
      </ul>
    </Card>
  );
}

export function NetWorthCard({ ds, className }: { ds: Dataset; className?: string }) {
  const { t, f } = useI18n();
  const series = netWorthSeries(ds, currentMonth(), 12);
  const now = netWorth(ds);
  const prev = series.length > 1 ? series[series.length - 2].total : null;

  return (
    <ChartCard viewKey="goals.netWorth"
      className={className}
      title={t("nw.title")}
      subtitle={t("nw.subtitle")}
      table={
        series.length ? (
          <DataTable
            head={["", t("nw.assets"), t("nw.debts"), t("nw.total")]}
            rows={series.map((p) => [f.monthLong(p.month), f.amount(p.assets), f.amount(p.debts), f.amount(p.total)])}
          />
        ) : undefined
      }
    >
      <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <AnimatedNumber smallCents value={now.total} format={f.amount} className={cn("text-3xl font-semibold tracking-tight", now.total < 0 ? "text-bad" : "text-ink")} />
        {prev !== null && prev !== 0 && prev !== now.total && <Delta value={(now.total - prev) / Math.abs(prev)} goodWhenUp format={f.pct1} />}
        <span className="text-xs text-ink-3">
          {t("nw.assets")} {f.amount(now.assets)} · {t("nw.debts")} {f.amount(now.debts)}
        </span>
      </div>
      {series.length === 0 ? (
        <p className="flex flex-1 items-center justify-center py-10 text-center text-sm text-ink-3">{t("nw.empty")}</p>
      ) : (
        <ChartArea min="min-h-52">
          <ResponsiveContainer>
            <AreaChart data={series} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="nw-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={GOLD} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={GOLD} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={INK.grid} />
              <XAxis dataKey="month" {...axisProps} tickFormatter={(m: string) => f.monthShort(m)} interval="preserveStartEnd" minTickGap={16} />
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
                      ]}
                    />
                  );
                }}
              />
              <Area isAnimationActive={false} type="monotone" dataKey="total" stroke={GOLD} strokeWidth={2.25} fill="url(#nw-fill)" dot={{ r: 3, fill: GOLD, stroke: INK.surface, strokeWidth: 2 }} activeDot={{ r: 5 }} animationDuration={1000} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartArea>
      )}
    </ChartCard>
  );
}

export function AccountsCard({
  ds,
  onAdd,
  onEdit,
  onCheckIn,
  className,
}: {
  ds: Dataset;
  onAdd: () => void;
  onEdit: (id: string) => void;
  onCheckIn: () => void;
  className?: string;
}) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const latest = latestBalances(ds.balances);
  const status = checkInStatus(ds);
  const stale = new Set(status.stale.map((a) => a.id));
  const accounts = [...ds.accounts].sort((a, b) => Number(a.archived) - Number(b.archived));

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
                  <span className={cn("tabular shrink-0 text-[13px] font-medium", value !== null && value < 0 ? "text-bad" : "text-ink")}>
                    {value === null ? "—" : f.amount(value)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Check-in routine lives at the bottom of the card */}
      <div className="mt-auto space-y-3 border-t border-line pt-4">
        <div className="flex items-center gap-2">
          <BellRing className="h-4 w-4 shrink-0 text-gold" />
          <span className="flex-1 text-xs text-ink-3">{t("ci.next", { date: f.dateShort(status.nextDate) })}</span>
          <div className="w-28">
            <Select
              aria-label={t("ci.day")}
              value={ds.settings.checkInDay}
              onChange={(e) => mutate.mutate({ op: "saveSettings", settings: { ...ds.settings, checkInDay: Number(e.target.value) } })}
              className="h-9 text-base sm:text-sm"
            >
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {t("ci.dayN", { day: d })}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {ds.accounts.some((a) => !a.archived) && (
            <Button size="sm" variant={status.due ? "primary" : "secondary"} onClick={onCheckIn}>
              {t("ci.button")}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={addReminder}>
            <CalendarPlus className="h-4 w-4" /> {t("ci.calendar")}
          </Button>
        </div>
      </div>
    </Card>
  );
}

