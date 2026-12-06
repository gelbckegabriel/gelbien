"use client";

import { CalendarDays, CircleAlert, CircleCheck, Receipt, TrendingUp, Wallet } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { MonthForecast, MonthSummary } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { growX } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { Card } from "../ui/card";
import { AnimatedNumber, Badge, Delta, fitFont } from "../ui/misc";

/**
 * The budget as one capsule: spent (gold, red past the budget), the bills still due (hatched) and what's
 * free (the empty track), with a coin where the plan says spending should be by today.
 */
function BudgetBar({ s, bills, planToday }: { s: MonthSummary; bills: number; planToday: number | null }) {
  const { t, f } = useI18n();
  const budget = s.budgetTotal;
  const spent = Math.max(0, s.total);
  const due = Math.max(0, bills);
  // past the budget the bar stretches to fit, and a line marks where the budget ends
  const scale = Math.max(budget, spent + due);
  const within = Math.min(spent, budget) / scale;
  const over = Math.max(0, spent - budget) / scale;
  const cap = budget / scale;
  const plan = planToday === null ? null : Math.min(planToday, scale) / scale;
  const segments = [
    { key: "spent", width: within, className: "gold-bar" },
    { key: "over", width: over, className: "bg-bad" },
    { key: "due", width: due / scale, className: "gold-hatch" },
  ].filter((x) => x.width > 0);

  return (
    <div
      role="img"
      aria-label={t("dash.hero.barLabel", { spent: f.money(spent), bills: f.money(due), budget: f.money(budget) })}
      className={cn("relative", plan !== null ? "mt-11" : "mt-6")}
    >
      {plan !== null && (
        <>
          {/* the label slides with the coin but never past either end of the bar */}
          <span className="absolute -top-9 whitespace-nowrap text-[10.5px] text-ink-2" style={{ left: `${plan * 100}%`, transform: `translateX(-${plan * 100}%)` }}>
            {t("dash.hero.planToday")}
          </span>
          <motion.span
            className="gold-fill absolute -top-[22px] z-[2] h-3.5 w-3.5 rounded-full border-2 border-surface shadow-[0_0_0_1px_#d9b45f66]"
            style={{ left: `${plan * 100}%` }}
            initial={{ opacity: 0, transform: "translateX(-50%) scale(0.4)" }}
            animate={{ opacity: 1, transform: "translateX(-50%) scale(1)" }}
            transition={{ type: "spring", stiffness: 500, damping: 18, delay: 0.45 }}
          />
          <span className="absolute -top-1.5 z-[1] h-[34px] w-0.5 -translate-x-1/2 rounded-full bg-ink/80" style={{ left: `${plan * 100}%` }} />
        </>
      )}
      {cap < 1 && <span className="absolute -top-1 z-[1] h-[30px] w-0.5 -translate-x-1/2 rounded-full bg-bad" style={{ left: `${cap * 100}%` }} />}
      <div className="flex h-[22px] gap-[3px] rounded-full border border-white/[0.06] bg-[#0b0b0e] p-[3px]">
        {segments.map((x, i) => (
          <motion.div key={x.key} className={cn("min-w-1 origin-left rounded-full", x.className)} style={{ width: `${x.width * 100}%` }} {...growX(0.1 + i * 0.12)} />
        ))}
      </div>
      {/* quarters of the budget, the last one where it ends */}
      <div className="relative mx-[3px] mt-1.5 h-3 text-[10px] text-ink-3/70">
        {[0, 0.25, 0.5, 0.75, 1].map((k) => (
          <span key={k} className="absolute tabular" style={{ left: `${k * cap * 100}%`, transform: `translateX(-${k * 100}%)` }}>
            {k ? f.pct(k) : "0"}
          </span>
        ))}
      </div>
    </div>
  );
}

function Stat({ icon, label, children, tone }: { icon: React.ReactNode; label: string; children: React.ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {/* no room for the icons on a phone */}
      <span className={cn("hidden h-8 w-8 shrink-0 place-items-center rounded-[10px] border border-white/[0.07] bg-white/[0.04] sm:grid", tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : "text-gold")}>
        {icon}
      </span>
      <div className="min-w-0 flex-1 @container">
        <p className="text-[11.5px] leading-tight text-ink-3">{label}</p>
        <div className={cn("mt-0.5 font-semibold tracking-tight", tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : "text-ink")}>{children}</div>
      </div>
    </div>
  );
}

/** A figure in a stat: its cents drawn smaller, shrunk to its box rather than cut off */
function StatMoney({ value, format }: { value: number; format: (n: number) => string }) {
  return <AnimatedNumber smallCents value={value} format={format} style={{ fontSize: fitFont(format(value), "17px") }} className="block whitespace-nowrap" />;
}

export function Hero({
  s,
  prevTotal,
  name,
  bills = 0,
  forecast,
  planToday = null,
}: {
  s: MonthSummary;
  prevTotal: number;
  name?: string;
  /** still to pay this month */
  bills?: number;
  /** where this month is heading (the pace chart has the details) */
  forecast?: MonthForecast | null;
  /** where the planned pace is by today (current month only) */
  planToday?: number | null;
}) {
  const { t, f } = useI18n();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? t("dash.greeting.morning") : hour < 18 ? t("dash.greeting.afternoon") : t("dash.greeting.evening");
  const hasBudget = s.budgetTotal > 0;
  const used = hasBudget ? s.total / s.budgetTotal : 0;
  const change = prevTotal > 0 ? (s.total - prevTotal) / prevTotal : NaN;
  // bills still to pay this month are already spoken for
  const left = s.remaining - bills;
  const live = s.isCurrent && s.daysLeft > 0;
  const perDay = live ? Math.max(0, left) / s.daysLeft : 0;
  const heading = forecast && forecast.daysLeft > 0 ? forecast.end : null;

  // over budget already, heading over, on track — or, for a closed month, how it ended
  const status = !hasBudget
    ? null
    : s.total > s.budgetTotal
      ? { tone: "bad" as const, icon: <CircleAlert className="h-3.5 w-3.5" />, text: t("dash.overBy", { amount: f.money(s.total - s.budgetTotal) }) }
      : heading !== null
        ? heading > s.budgetTotal
          ? { tone: "warn" as const, icon: <TrendingUp className="h-3.5 w-3.5" />, text: t("dash.hero.headingOver", { amount: f.amount(heading) }) }
          : { tone: "good" as const, icon: <CircleCheck className="h-3.5 w-3.5" />, text: t("dash.hero.onTrack", { amount: f.amount(heading) }) }
        : s.isPast
          ? { tone: "good" as const, icon: <CircleCheck className="h-3.5 w-3.5" />, text: t("dash.hero.under", { amount: f.money(s.remaining) }) }
          : null;

  return (
    <Card className="p-6 sm:p-7">
      {/* a soft glow from a gradient, not a blur filter: blurred layers flicker as dark boxes on phones while the card repaints */}
      <div className="pointer-events-none absolute -right-24 -top-28 h-80 w-80 rounded-full bg-[radial-gradient(circle,#d9b45f2a,transparent_68%)]" />
      <div className="relative">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p className="text-sm text-ink-3">
            {greeting}
            {name ? `, ${name.split(" ")[0]}` : ""} ·{" "}
            <span className="text-ink-2">{t("dash.spentIn", { month: f.monthLong(s.month) })}</span>
          </p>
          {status && (
            <Badge tone={status.tone} className="gap-1.5 px-3 py-1 text-xs">
              {status.icon}
              {status.text}
            </Badge>
          )}
        </div>
        {/* its own size container: the amount shrinks to fit the card instead of running out of it */}
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 @container [--hero-size:48px] sm:[--hero-size:56px]">
          <AnimatedNumber
            smallCents
            value={s.total}
            format={f.money}
            style={{ fontSize: fitFont(f.money(s.total), "var(--hero-size)") }}
            className="block whitespace-nowrap font-semibold leading-tight tracking-tight text-ink"
          />
          {hasBudget ? (
            <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-ink-3">
              {t("dash.ofBudget", { budget: f.amount(s.budgetTotal) })}
              <Badge tone={used > 1 ? "bad" : used >= 0.85 ? "warn" : "gold"} className="px-2.5 text-xs">
                {f.pct(used)}
              </Badge>
            </span>
          ) : (
            <span className="inline-flex flex-wrap items-center gap-x-3 text-sm">
              <Link href="/budget" className="text-gold underline-offset-2 hover:underline">
                {t("dash.setBudget")} →
              </Link>
              {heading !== null && <span className="text-ink-3">{t("dash.fc.hero", { amount: f.amount(heading) })}</span>}
            </span>
          )}
          {Number.isFinite(change) && (
            <span className="inline-flex items-center gap-1.5 text-sm text-ink-3">
              <Delta value={change} goodWhenUp={false} format={f.pct} /> {t("dash.vsLast")}
            </span>
          )}
        </div>

        {hasBudget && (
          <>
            <BudgetBar s={s} bills={live ? bills : 0} planToday={live ? planToday : null} />
            {/* what's left to work with: only while the month is running (a closed month's result is in the tag) */}
            {live && (
              <div className="mt-4 grid grid-cols-3 gap-3">
                <Stat icon={<Wallet className="h-4 w-4" />} label={left >= 0 ? t("dash.hero.free") : t("dash.hero.over")} tone={left >= 0 ? "good" : "bad"}>
                  <StatMoney value={Math.abs(left)} format={f.money} />
                </Stat>
                <Stat icon={<CalendarDays className="h-4 w-4" />} label={t("dash.hero.perDay", { days: s.daysLeft })} tone={left > 0 ? undefined : "bad"}>
                  <StatMoney value={perDay} format={f.money} />
                </Stat>
                <Stat icon={<Receipt className="h-4 w-4" />} label={t("dash.hero.billsDue")}>
                  {bills > 0 ? <StatMoney value={bills} format={f.money} /> : <span className="text-[17px] text-ink-3">{t("common.none")}</span>}
                </Stat>
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
