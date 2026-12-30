"use client";

import { CalendarDays, CircleAlert, CircleCheck, Gift, Receipt, TrendingUp, Wallet } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useId } from "react";
import { extraPlan, usualPlan, type MonthForecast, type MonthSummary } from "@/lib/finance";
import type { DayCoin } from "@/lib/day-coin";
import { useI18n } from "@/lib/i18n";
import type { ExtraSource } from "@/lib/money-goes";
import { SWEEP } from "@/lib/motion";
import { cn, round2, sum } from "@/lib/utils";
import { MonthExtra } from "../extra-chip";
import { Card } from "../ui/card";
import { AnimatedNumber, Badge, Delta, fitFont, MoneyText, moneyTextWidth } from "../ui/misc";
import { HeroCoin } from "./day-coin";
import { Sweep } from "../ui/sweep";

/**
 * The budget as one capsule: spent (gold, mint what extra money paid for, red past the budget), the bills still due
 * (hatched) and what's free (the empty track), with a coin where the plan says spending should be by today.
 */
function BudgetBar({ s, sources, bills, planToday }: { s: MonthSummary; sources: ReadonlyMap<string, ExtraSource[]>; bills: number; planToday: number | null }) {
  const { t, f } = useI18n();
  const budget = s.budgetTotal;
  const spent = Math.max(0, s.total);
  const due = Math.max(0, bills);
  // past the budget the bar stretches to fit, and a line marks where the budget ends
  const scale = Math.max(budget, spent + due);
  const within = Math.min(spent, budget) / scale;
  const extra = Math.min(within, s.paidByExtra / scale);
  const over = Math.max(0, spent - budget) / scale;
  const cap = budget / scale;
  const plan = planToday === null ? null : Math.min(planToday, scale) / scale;
  const segments = [
    { key: "spent", width: within - extra, className: "gold-bar" },
    { key: "extra", width: extra, className: "extra-bar" },
    { key: "over", width: over, className: "bg-bad" },
    { key: "due", width: due / scale, className: "gold-hatch" },
  ].filter((x) => x.width > 0);
  const used = sum(segments, (x) => x.width);

  return (
    <div className={cn("relative", plan !== null ? "mt-11" : "mt-6")}>
      {plan !== null && (
        <>
          {/* the label slides with the coin but never past either end of the bar */}
          <span aria-hidden className="absolute -top-9 whitespace-nowrap text-[10.5px] text-ink-2" style={{ left: `${plan * 100}%`, transform: `translateX(-${plan * 100}%)` }}>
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
      <div role="img" aria-label={[t("dash.hero.barLabel", { spent: f.money(spent), bills: f.money(due), budget: f.money(budget) }), extra > 0 && t("budget.vs.fromExtra", { amount: f.money(s.paidByExtra) })].filter(Boolean).join(", ")} className="h-[22px] rounded-full border border-white/[0.06] bg-[#0b0b0e] p-[3px]">
        {used > 0 && (
          <Sweep delay={0.1} className="h-full min-w-min rounded-full transition-[width] duration-500 ease-out" contentClassName="flex gap-[3px]" style={{ width: `${used * 100}%` }}>
            {/* another month: they make room for each other, a new one from nothing */}
            {segments.map((x) => (
              <span key={x.key} className={cn("min-w-1 rounded-full transition-[width] duration-500 ease-out starting:w-0!", x.className)} style={{ width: `${(x.width / used) * 100}%` }} />
            ))}
          </Sweep>
        )}
      </div>
      {extra > 0 && (
        // over its mint part, inside the capsule's edge (4px): where that money came from. The same as under the bar
        <MonthExtra
          sources={sources}
          planned={usualPlan(s)}
          paid={s.paidByExtra}
          mouseOnly
          className="absolute top-1 h-3.5 min-w-3 rounded-full transition-colors after:absolute after:-inset-x-0.5 after:-inset-y-2 after:content-[''] hover:bg-white/30"
          style={{ left: `calc(4px + (100% - 8px) * ${within - extra})`, width: `calc((100% - 8px) * ${extra})` }}
        />
      )}
      {/* quarters of the budget, the last one where it ends */}
      <div aria-hidden className="relative mx-[3px] mt-1.5 h-3 text-[10px] text-ink-3/70">
        {[0, 0.25, 0.5, 0.75, 1].map((k) => (
          <span key={k} className="absolute tabular" style={{ left: `${k * cap * 100}%`, transform: `translateX(-${k * 100}%)` }}>
            {k ? f.pct(k) : "0"}
          </span>
        ))}
      </div>
    </div>
  );
}

function Stat({ icon, label, children, tone, opens }: { icon: React.ReactNode; label: string; children: React.ReactNode; tone?: "good" | "bad" | "extra"; /** it says more when it's pointed at */ opens?: boolean }) {
  const colour = tone && TONE_TEXT[tone];
  return (
    <span className="flex min-w-0 items-center gap-2.5 text-left">
      {/* no room for the icons on a phone */}
      <span className={cn("hidden h-8 w-8 shrink-0 place-items-center rounded-[10px] border border-white/[0.07] bg-white/[0.04] sm:grid", colour ?? "text-gold")}>{icon}</span>
      <span className="block min-w-0 flex-1 @container">
        <span className={cn("block text-[11.5px] leading-tight text-ink-3", opens && OPENS)}>{label}</span>
        <span className={cn("mt-0.5 block font-semibold tracking-tight", colour ?? "text-ink")}>{children}</span>
      </span>
    </span>
  );
}
/** a name that says more when it's pointed at, or tapped */
const OPENS = "underline decoration-ink-3/60 decoration-dotted underline-offset-[3px]";

/** A figure in a stat: its cents drawn smaller, shrunk to its box rather than cut off */
function StatMoney({ value, format }: { value: number; format: (n: number) => string }) {
  return <AnimatedNumber smallCents value={value} format={format} style={{ fontSize: fitFont(format(value), "17px") }} className="block whitespace-nowrap" />;
}

const TONE_TEXT = { good: "text-good", warn: "text-warn", bad: "text-bad", extra: "text-extra" } as const;

/**
 * The bar's budget as a donut, for a phone and any month but this one, which has the day's coin in its place: spent
 * from the top (amber when heading over, red once over), then the bills still due, striped; the rest of the ring is what's free. Both are uncovered by one
 * sweep around the ring (the mask), like the bar.
 */
function BudgetDonut({ s, bills, used, tone }: { s: MonthSummary; bills: number; used: number; tone: keyof typeof TONE_TEXT | null }) {
  const { f } = useI18n();
  const reduce = useReducedMotion();
  // unique per donut, and plain: they go in url(#…)
  const id = useId().replace(/[^\w-]/g, "");
  const r = 40;
  const c = 2 * Math.PI * r;
  const gap = 3;
  const spent = Math.max(0, s.total);
  const due = Math.max(0, bills);
  const scale = Math.max(s.budgetTotal, spent + due);
  const spentLen = (spent / scale) * c;
  const dueLen = (due / scale) * c;
  // what extra money paid for, at the end of what's spent
  const extraLen = Math.min(spent, s.paidByExtra) / scale * c;
  const stroke = tone === "bad" ? "var(--color-bad)" : tone === "warn" ? "var(--color-warn)" : `url(#${id}-gold)`;
  return (
    <div className="relative h-[88px] w-[88px] shrink-0">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <defs>
          <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f3d894" />
            <stop offset="0.5" stopColor="#d9b45f" />
            <stop offset="1" stopColor="#b8933f" />
          </linearGradient>
          <pattern id={`${id}-hatch`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#d9b45f22" />
            <rect width="2.5" height="6" fill="#d9b45f88" />
          </pattern>
          {/* a little thicker than the ring, so its edges stay as they're drawn */}
          <mask id={`${id}-sweep`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
            <motion.circle
              cx="50"
              cy="50"
              r={r}
              fill="none"
              stroke="#fff"
              strokeWidth="14"
              strokeDasharray={c}
              initial={reduce ? false : { strokeDashoffset: c }}
              animate={{ strokeDashoffset: c - spentLen - dueLen }}
              transition={{ ...SWEEP, delay: 0.15 }}
            />
          </mask>
        </defs>
        <circle cx="50" cy="50" r={r} fill="none" stroke="#ffffff0f" strokeWidth="12" />
        <g mask={`url(#${id}-sweep)`} fill="none" strokeWidth="12" className="*:transition-[stroke-dasharray,stroke-dashoffset] *:duration-500 *:ease-out">
          {dueLen > gap * 2 && <circle cx="50" cy="50" r={r} stroke={`url(#${id}-hatch)`} strokeDasharray={`${dueLen - gap * 2} ${c}`} strokeDashoffset={-(spentLen + gap)} />}
          {spentLen > 0 && <circle cx="50" cy="50" r={r} stroke={stroke} strokeDasharray={`${spentLen} ${c}`} />}
          {extraLen > 0 && <circle cx="50" cy="50" r={r} stroke="var(--color-extra)" strokeDasharray={`${extraLen} ${c}`} strokeDashoffset={-(spentLen - extraLen)} />}
        </g>
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <AnimatedNumber value={used} format={f.pct} className={cn("text-lg font-semibold", tone === "bad" || tone === "warn" ? TONE_TEXT[tone] : "text-ink")} />
      </div>
    </div>
  );
}

/** A line of the donut's key: its swatch, what it is, how much */
function KeyRow({ swatch, label, value, tone, opens }: { /** it says more when it's tapped */ opens?: boolean;  swatch?: string; label: string; value: string; tone?: "good" | "bad" | "extra" }) {
  return (
    <span className="flex w-full items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2 text-ink-2">
        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-[3px]", swatch ?? "invisible")} />
        <span className={cn("truncate", opens && cn("pb-0.5", OPENS))}>{label}</span>
      </span>
      <span className={cn("shrink-0 whitespace-nowrap font-medium tabular", tone ? TONE_TEXT[tone] : "text-ink")}>
        <MoneyText text={value} />
      </span>
    </span>
  );
}

export function Hero({
  s,
  sources,
  prevTotal,
  name,
  coin = null,
  bills = 0,
  forecast,
  planToday = null,
}: {
  s: MonthSummary;
  /** the records the month's extra money came from, by category (extraSources) */
  sources: ReadonlyMap<string, ExtraSource[]>;
  prevTotal: number;
  name?: string;
  /** what there is to spend today (this month only): in the donut's place on phones, a tile on computers */
  coin?: DayCoin | null;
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

  // over budget already, heading over, on track — or, for a closed month, how it ended (`short`: on a phone)
  const status = !hasBudget
    ? null
    : s.total > s.budgetTotal
      ? { tone: "bad" as const, icon: <CircleAlert className="h-3.5 w-3.5" />, text: t("dash.overBy", { amount: f.money(s.total - s.budgetTotal) }), short: t("dash.hero.statusOver") }
      : heading !== null
        ? heading > s.budgetTotal
          ? { tone: "warn" as const, icon: <TrendingUp className="h-3.5 w-3.5" />, text: t("dash.hero.headingOver", { amount: f.amount(heading) }), short: t("dash.hero.statusHeadingOver") }
          : { tone: "good" as const, icon: <CircleCheck className="h-3.5 w-3.5" />, text: t("dash.hero.onTrack", { amount: f.amount(heading) }), short: t("dash.hero.statusOnTrack") }
        : s.isPast
          ? { tone: "good" as const, icon: <CircleCheck className="h-3.5 w-3.5" />, text: t("dash.hero.under", { amount: f.money(s.remaining) }), short: t("dash.hero.statusUnder") }
          : null;
  const free = live ? left : s.remaining;
  const extra = extraPlan(s);
  const explained = { sources, planned: usualPlan(s), paid: s.paidByExtra };
  const extraStat = extra > 0 && (
    <MonthExtra {...explained} className="block min-w-0 rounded-lg">
      <Stat opens icon={<Gift className="h-4 w-4" />} label={t("dash.extra")} tone="extra">
        <StatMoney value={extra} format={(n) => `+${f.money(n)}`} />
      </Stat>
    </MonthExtra>
  );

  return (
    <Card className="p-6 sm:p-7">
      {/* a soft glow from a gradient, not a blur filter: blurred layers flicker as dark boxes on phones while the card repaints */}
      <div className="pointer-events-none absolute -right-24 -top-28 h-80 w-80 rounded-full bg-[radial-gradient(circle,#d9b45f2a,transparent_68%)]" />
      {/* a phone gets a shorter card: what's spent, then a donut of the budget with its key, then the daily allowance */}
      {hasBudget && (
        <div className="relative sm:hidden">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-[15px] font-medium text-ink">
              {greeting}
              {name ? `, ${name.split(" ")[0]}` : ""}
            </p>
            {status && (
              <span className={cn("inline-flex shrink-0 items-center gap-1.5 text-xs font-medium", TONE_TEXT[status.tone])}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {status.short}
              </span>
            )}
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-3">
            <span className="gold-bar h-2 w-2 rounded-full" />
            {t("dash.spentIn", { month: f.monthName(s.month) })}
          </p>
          <div className="mt-0.5 flex items-center gap-2">
            <div className={cn("min-w-0 @container", coin ? "shrink grow-0 basis-[calc(100%-4.5rem)]" : "flex-1")} style={coin ? { flexBasis: `min(calc(100% - 4.5rem), ${round2(moneyTextWidth(f.money(s.total)) * 44 + 4)}px)` } : undefined}>
              <AnimatedNumber
                smallCents
                value={s.total}
                format={f.money}
                style={{ fontSize: fitFont(f.money(s.total), "44px") }}
                className="block whitespace-nowrap font-semibold leading-tight tracking-tight text-ink"
              />
            </div>
            {/* the donut's own, when the coin has its place */}
            {coin && (
              <Badge tone={used > 1 ? "bad" : used >= 0.85 ? "warn" : "gold"} className="mt-1 shrink-0 px-2.5 text-xs">
                {f.pct(used)}
              </Badge>
            )}
          </div>
          <div className="mt-4 flex items-center gap-4">
            {coin ? <HeroCoin coin={coin} days={s.daysLeft} /> : <BudgetDonut s={s} bills={live ? bills : 0} used={used} tone={status?.tone ?? null} />}
            <div className="grid min-w-0 flex-1 gap-2 text-[13px]">
              {live && <KeyRow swatch="gold-hatch" label={t("dash.hero.billsDueShort")} value={f.money(bills)} />}
              <KeyRow
                swatch={free >= 0 ? "border border-good/60" : "bg-bad"}
                label={free >= 0 ? t("dash.hero.freeShort") : t("dash.hero.overShort")}
                value={f.money(Math.abs(free))}
                tone={free >= 0 ? "good" : "bad"}
              />
              {extra > 0 && (
                <MonthExtra {...explained} className="block w-full rounded-md after:absolute after:-inset-x-2 after:-inset-y-1.5 after:content-['']">
                  <KeyRow opens swatch="bg-extra" label={t("dash.extra")} value={`+${f.money(extra)}`} tone="extra" />
                </MonthExtra>
              )}
              <KeyRow label={t("dash.hero.budget")} value={f.money(usualPlan(s))} />
            </div>
          </div>
          {live && left <= 0 && <p className="mt-4 border-t border-line pt-3.5 text-[13px] text-bad">{t("dash.hero.hold", { days: s.daysLeft })}</p>}
        </div>
      )}
      <div className={cn("relative", hasBudget && "hidden sm:block")}>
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
              {/* with what extra money added to the plan, as the percentage and the bar are: how much that is, under them */}
              {t(extra > 0 ? "dash.ofBudgetExtra" : "dash.ofBudget", { budget: f.amount(s.budgetTotal) })}
              <Badge tone={used > 1 ? "bad" : used >= 0.85 ? "warn" : "gold"} className="px-2.5 text-xs">
                {f.pct(used)}
              </Badge>
            </span>
          ) : (
            <span className="inline-flex flex-wrap items-center gap-x-3 text-sm">
              <Link href="/budget?side=plan" className="text-gold underline-offset-2 hover:underline">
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
            <BudgetBar s={s} sources={sources} bills={live ? bills : 0} planToday={live ? planToday : null} />
            {/* what's left to work with: only while the month is running (a closed month's result is in the tag) */}
            {live ? (
              <div className={cn("mt-4 grid items-end gap-3", extra > 0 ? "grid-cols-2 gap-y-4 md:grid-cols-4" : "grid-cols-3")}>
                <Stat icon={<Wallet className="h-4 w-4" />} label={left >= 0 ? t("dash.hero.free") : t("dash.hero.over")} tone={left >= 0 ? "good" : "bad"}>
                  <StatMoney value={Math.abs(left)} format={f.money} />
                </Stat>
                <Stat icon={<CalendarDays className="h-4 w-4" />} label={t("dash.hero.perDay", { days: s.daysLeft })} tone={left > 0 ? undefined : "bad"}>
                  <StatMoney value={perDay} format={f.money} />
                </Stat>
                <Stat icon={<Receipt className="h-4 w-4" />} label={t("dash.hero.billsDue")}>
                  {bills > 0 ? <StatMoney value={bills} format={f.money} /> : <span className="text-[17px] text-ink-3">{t("common.none")}</span>}
                </Stat>
                {extraStat}
              </div>
            ) : (
              extraStat && <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">{extraStat}</div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
