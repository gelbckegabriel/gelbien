"use client";

import { CalendarClock, ClipboardCheck, Gauge, Gift, PiggyBank, Receipt } from "lucide-react";
import type { BillCharge } from "@/lib/bills";
import type { Cover, MonthSummary } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { useUi } from "@/lib/ui-store";
import { clamp, cn, round2, sum } from "@/lib/utils";
import { Button } from "../ui/button";
import { RiseSection, Section } from "../ui/card";
import { FactIcon } from "../ui/fact-line";
import { AnimatedNumber, Badge, fitFont } from "../ui/misc";
import { Ink, tightStripes } from "./ink";

export interface MonthHeadProps {
  s: MonthSummary;
  /** the limits and the commitments, with what extra money added to them (`fromExtra` of it) */
  planned: number;
  fromExtra: number;
  /** of what was spent, what extra money paid for (paidByExtra) */
  paid: number;
  net: number;
  /** spending the plan doesn't cover: categories without a limit */
  unplanned: number;
  /** bills this month with nothing logged yet */
  committed: BillCharge[];
  /** money in this month, what of it covers overspending and what's saved (coverOverspending) */
  extra: number;
  cover: Cover;
  /** what it was said to go to, by category: in `planned` already */
  given: Record<string, number>;
  /** spending on plan by day, cumulative (expectedPace) */
  paceByDay: number[];
  /** to where the plan is made */
  onPlan: () => void;
}

interface Fact {
  key: string;
  icon: React.ReactNode;
  label: string;
  note?: string;
  value: string;
  tone?: string;
}

/**
 * How the month is going against the plan. The card is the bar: filled by what's spent, striped by the bills
 * still to pay, with a line where today is at the planned pace. What's free to spend is written on it, and
 * what's behind that under it (spent, bills, pace, extra money, and what was saved once the month is over). What extra money
 * paid for is mint, and never "over the plan": the plan is the usual one plus that.
 */
export function MonthHead({ s, planned, fromExtra, paid, net, unplanned, committed, extra, cover, given, paceByDay, onPlan }: MonthHeadProps) {
  const { t, f } = useI18n();
  const openReview = useUi((st) => st.openReview);
  const spent = s.total;
  const gifts = Object.entries(given);
  const some = (names: string[]) => `${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2}` : ""}`;
  const overs = some([...cover.covered.keys()]);
  const bills = round2(sum(committed, (c) => c.sub.amount));
  // what's free once the bills still to pay are set aside
  const left = round2(planned - spent - bills);
  // without a plan's "· 15/57": this is just to say which ones
  const names = [...new Set(committed.map((c) => c.sub.name.replace(/ · \d+\/\d+$/, "")))];
  // bills on their day and the rest spread evenly, same as the dashboard's pace chart
  const expected = s.isCurrent && planned > 0 ? (paceByDay[s.elapsed - 1] ?? null) : null;
  const pace = expected === null ? 0 : round2(expected - spent);
  const month = f.monthName(s.month);
  // a month that hasn't started has nothing to compare yet (unless something was already logged in it)
  const compare = planned > 0 && (!s.isFuture || spent > 0 || bills > 0);
  const saved = round2(net + extra - spent);
  const subtitle = s.isCurrent ? t("budget.vs.soFar", { month, day: s.elapsed, days: s.days }) : s.isPast ? t("budget.vs.closed", { month }) : t("budget.vs.notStarted", { month });

  const headline = !(planned > 0)
    ? { value: spent, label: t("budget.vs.spent") }
    : !compare
      ? { value: planned, label: t("budget.vs.plannedFor", { month }) }
      : // the same words the dashboard uses for this amount
        { value: Math.abs(left), label: t(left < 0 ? "budget.vs.overBy" : s.isPast ? "budget.vs.leftOver" : "dash.hero.free") };
  const status = !compare
    ? null
    : left < 0
      ? { tone: "bad" as const, text: t("budget.vs.over") }
      : s.isPast
        ? { tone: "good" as const, text: t("budget.vs.under") }
        : expected !== null
          ? pace >= 0
            ? { tone: "good" as const, text: t("budget.vs.onPace") }
            : { tone: "warn" as const, text: t("budget.vs.fast") }
          : null;

  // of everything the card stands for: the plan, or what's used when that's more
  const all = Math.max(planned, spent + bills, 0.01);
  const at = (amount: number) => clamp((amount / all) * 100, 0, 100);
  const mark = expected === null ? null : at(expected);

  const facts: Fact[] = [];
  if (compare)
    facts.push({
      key: "spent",
      icon: (
        <FactIcon tone="good">
          <Receipt />
        </FactIcon>
      ),
      label: t("budget.vs.spent"),
      // how much of it didn't come out of the income says more than its share of the plan, which the card is
      note: `${paid > 0 ? t("budget.vs.fromExtra", { amount: f.amount(paid) }) : t("budget.vs.ofPlan", { pct: f.pct(spent / planned) })}${unplanned > 0 ? ` · ${t("budget.vs.noLimit", { amount: f.amount(unplanned) })}` : ""}`,
      value: f.amount(spent),
    });
  if (bills > 0)
    facts.push({
      key: "bills",
      // striped like its part of the card
      icon: (
        <FactIcon tone="gold" style={{ background: tightStripes("var(--color-gold)") }}>
          <CalendarClock className="text-gold-bright" />
        </FactIcon>
      ),
      label: t("budget.vs.bills"),
      note: some(names),
      value: f.amount(bills),
    });
  if (expected !== null)
    facts.push({
      key: "pace",
      icon: (
        <FactIcon>
          <Gauge />
        </FactIcon>
      ),
      label: t("budget.vs.pace"),
      note: t("budget.vs.paceNote", { expected: f.amount(expected) }),
      value: t(pace >= 0 ? "budget.vs.paceUnder" : "budget.vs.paceOver", { amount: f.amount(Math.abs(pace)) }),
      tone: pace >= 0 ? "text-good" : "text-warn",
    });
  if (extra > 0)
    facts.push({
      key: "extra",
      icon: (
        <FactIcon tone="extra">
          <Gift />
        </FactIcon>
      ),
      label: t("dash.extra"),
      // what it was for (how much is on each of them), and what the rest of it did
      note: [
        gifts.length > 0 && t("budget.vs.extraFor", { names: some(gifts.map(([name]) => name)) }),
        cover.used > 0 && (gifts.length || cover.saved > 0 ? t("budget.vs.extraCovers", { amount: f.amount(cover.used), names: overs }) : t("budget.vs.extraAllCovers", { names: overs })),
        cover.saved > 0 && (gifts.length || cover.used > 0 ? t("in.goes.savedPart", { amount: f.amount(cover.saved) }) : t("budget.vs.extraAllSaved")),
      ]
        .filter(Boolean)
        .join(" · "),
      value: `+${f.amount(extra)}`,
      tone: "text-extra",
    });
  if (s.isPast && net + extra > 0)
    facts.push({
      key: "saved",
      icon: (
        <FactIcon tone="gold">
          <PiggyBank />
        </FactIcon>
      ),
      label: t("in.split.saved"),
      note: planned > 0 ? t("budget.vs.savedNote", { planned: f.amount(round2(net + fromExtra - planned)) }) : undefined,
      value: f.amount(saved),
      tone: saved < 0 ? "text-bad" : "text-gold-bright",
    });

  return (
    <Section title={t("budget.vs.title")} note={subtitle} keepNote>
      <RiseSection className="relative isolate overflow-hidden rounded-[1.375rem] bg-surface @container">
        <div className="relative overflow-hidden">
          {compare && <Ink color="var(--color-good)" billColor="var(--color-gold)" limit={planned} spent={spent} extra={paid} bills={bills} line={4} />}
          <div className="relative px-5 pb-5 pt-5 @[44rem]:px-6">
            {mark !== null && (
              <span title={t("budget.vs.todayMarker")} className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-linear-to-b from-transparent via-ink/60 to-ink" style={{ left: `${mark}%` }}>
                {/* beside the line, on the side with room */}
                <span className={cn("absolute bottom-4 whitespace-nowrap text-xs text-ink-2", mark > 82 ? "right-2.5" : mark > 68 ? "right-2.5 @[44rem]:left-2.5 @[44rem]:right-auto" : "left-2.5")}>
                  {t("budget.vs.today")}
                </span>
              </span>
            )}
            {status && (
              // readable over any of the colours
              <Badge tone={status.tone} className="absolute bg-[#111114cc] right-3.5 top-4 @[44rem]:right-6 @[44rem]:top-5">
                {status.text}
              </Badge>
            )}
            <div className="relative max-w-[72%] @container @[44rem]:max-w-[60%]">
              <p className="text-sm font-medium text-ink-2">{headline.label}</p>
              <AnimatedNumber
                smallCents
                value={headline.value}
                format={f.amount}
                style={{ fontSize: fitFont(f.amount(headline.value), "3rem") }}
                className={cn("mt-0.5 block whitespace-nowrap font-semibold leading-[1.1] tracking-tight", compare && left < 0 ? "text-bad" : "text-ink")}
              />
              {compare && (
                <p className="mt-1 text-[13px] text-ink-2">
                  {t("budget.vs.ofPlanned", { amount: f.amount(round2(planned - fromExtra)) })}
                  {fromExtra > 0 && <span className="whitespace-nowrap text-extra"> {t("budget.vs.plusExtra", { amount: f.amount(fromExtra) })}</span>}
                </p>
              )}
              {!(planned > 0) && (
                <div className="mt-2 space-y-3">
                  <p className="text-[13px] text-ink-3">{t("budget.vs.noPlan", { month })}</p>
                  <Button size="sm" variant="primary" onClick={onPlan}>
                    {t("budget.side.make")}
                  </Button>
                </div>
              )}
            </div>
          </div>

          {facts.length > 0 && (
            // the colour goes on under them, fainter; nothing of the stripes or the line, so they stay easy to read
            <ul
              className="relative mb-1 grid border-t border-white/10 px-5 [&>li+li]:border-t [&>li+li]:border-white/10 @[44rem]:auto-cols-fr @[44rem]:grid-flow-col @[44rem]:px-0 @[44rem]:[&>li+li]:border-l @[44rem]:[&>li+li]:border-t-0"
              style={{ background: compare ? `linear-gradient(90deg, #111114c2 ${at(Math.min(spent, planned))}%, var(--color-surface) 0)` : "var(--color-surface)" }}
            >
              {facts.map((x) => (
                // phones: a line each; wider: side by side, the amount under its name
                <li
                  key={x.key}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 py-2.5 @[44rem]:grid-cols-[auto_minmax(0,1fr)] @[44rem]:content-start @[44rem]:items-start @[44rem]:px-4 @[44rem]:py-3.5 @[44rem]:first:pl-6"
                >
                  <span className="row-span-2 @[44rem]:row-span-3 @[44rem]:pt-0.5">{x.icon}</span>
                  <span className="text-[13px] leading-snug text-ink @[44rem]:text-ink-2">{x.label}</span>
                  <span
                    className={cn(
                      "tabular row-span-2 whitespace-nowrap text-sm font-medium @[44rem]:order-none @[44rem]:row-span-1 @[44rem]:text-[15px] @[60rem]:text-[17px] @[44rem]:font-semibold @[44rem]:leading-snug @[44rem]:tracking-tight @[44rem]:col-start-2",
                      x.tone ?? "text-ink",
                    )}
                  >
                    {x.value}
                  </span>
                  {x.note && <span className="col-start-2 text-xs leading-snug text-ink-2">{x.note}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
        {/* the card's edge, over the colours */}
        <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[1.375rem] border border-line" />
        {s.isPast && s.count > 0 && (
          <div className="relative px-5 py-3 @[44rem]:px-6">
            <button onClick={() => openReview(s.month)} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-gold hover:underline">
              <ClipboardCheck className="h-4 w-4" /> {t("review.openFull")}
            </button>
          </div>
        )}
      </RiseSection>
    </Section>
  );
}
