"use client";

import { useI18n } from "@/lib/i18n";
import type { MonthReview } from "@/lib/review";
import { addMonths, clamp, cn } from "@/lib/utils";
import { AnimatedNumber, fitFont } from "../ui/misc";
import { Sweep } from "../ui/sweep";

/** How a month went, in words: what its amount is, and how far that is from the plan */
export function useVerdict() {
  const { t, f } = useI18n();
  return ({ verdict: { kind, better } }: Pick<MonthReview, "verdict">) => ({
    label: t(kind === "saved" ? "review.saved" : kind === "short" ? "review.short" : "review.spent"),
    good: better !== null && better >= 0,
    better:
      better === null
        ? null
        : Math.abs(better) < 1
          ? t("review.asPlanned")
          : t(kind !== "saved" ? (better > 0 ? "review.under" : "review.over") : better > 0 ? "review.better" : "review.worse", { amount: f.amount(Math.abs(better)) }),
  });
}

/**
 * How it went: the one amount the month comes down to, how far it is from the plan, and the month as a bar with its
 * numbers at its ends: what was spent of what came in, what was left of it, and where the plan was.
 */
export function ReviewHead({ r }: { r: MonthReview }) {
  const { t, f } = useI18n();
  const say = useVerdict()(r);
  const { kind, amount } = r.verdict;
  const known = r.received > 0;
  const all = Math.max(r.received, r.spent, r.planned, 0.01);
  const at = (n: number) => clamp((n / all) * 100, 0, 100);
  const short = kind === "short";
  const out = known ? Math.min(r.spent, r.received) : r.spent;
  const extra = Math.min(r.paidByExtra, Math.max(0, out));
  const plan = r.planned > 0 ? at(r.planned) : null;
  const mark = t("review.planMark", { amount: f.amount(r.planned) });

  const spent: End = {
    label: t("review.f.spent"),
    // without an income it's the headline already
    value: known ? f.amount(r.spent) : null,
    note: r.change === null ? null : t(r.change <= 0 ? "review.f.less" : "review.f.more", { pct: f.pct(Math.abs(r.change)), month: f.monthName(addMonths(r.month, -1)) }),
    tone: r.change !== null && r.change > 0 ? "text-warn" : "text-good",
  };
  const cameIn: End | null = known ? { label: t("review.f.in"), value: f.amount(r.received), note: r.extra > 0 ? t("review.f.extra", { amount: f.amount(r.extra) }) : null, tone: "text-extra" } : null;
  // the one that goes the furthest is at the bar's end
  const [left, right] = short && cameIn ? [cameIn, spent] : [spent, cameIn];

  return (
    <section>
      <div className="flex items-end justify-between gap-4">
        <div className="@container min-w-0 flex-1">
          <p className="text-sm text-ink-2">{say.label}</p>
          <AnimatedNumber
            value={amount}
            format={f.amount}
            smallCents
            style={{ fontSize: fitFont(f.amount(amount), "46px") }}
            className={cn("block font-semibold leading-[1.15] tracking-[-0.035em]", short ? "text-bad" : kind === "saved" ? "text-good" : "text-ink")}
          />
          {say.better && <p className={cn("tabular mt-0.5 text-[15px]", say.good ? "text-ink-2" : "text-warn")}>{say.better}</p>}
        </div>
        {r.netWorth && (
          <div className="tabular shrink-0 text-right">
            <p className="text-[13px] text-ink-3">{t("nw.total")}</p>
            <p className={cn("text-base font-semibold tracking-tight", r.netWorth.change >= 0 ? "text-good" : "text-bad")}>
              {r.netWorth.change >= 0 ? "+" : "−"}
              {f.amount(Math.abs(r.netWorth.change))}
            </p>
          </div>
        )}
      </div>

      <div className="tabular mt-5">
        {plan !== null && (
          // over its mark, never past either end: half of it is about a quarter of an em per letter
          <p className="relative mb-2 h-4 text-[12.5px] leading-4 text-ink-2">
            <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `clamp(${mark.length * 0.26}em, ${plan}%, calc(100% - ${mark.length * 0.26}em))` }}>
              {mark}
            </span>
          </p>
        )}
        <div className="relative h-3.5">
          <div role="img" aria-label={`${say.label} ${f.amount(amount)}${say.better ? `, ${say.better}` : ""}`} className="absolute inset-0 overflow-hidden rounded-full bg-white/[0.06]">
            <Sweep className="absolute inset-y-0 left-0" contentClassName="flex" style={{ width: `${at(Math.max(r.spent, r.received))}%` }}>
              {/* what went out of what came in (mint, what extra money paid for), what went out beyond it, and what stayed */}
              <span className="h-full" style={{ flex: out - extra, background: "color-mix(in srgb, var(--color-ink) 34%, transparent)" }} />
              {extra > 0 && <span className="h-full bg-extra" style={{ flex: extra }} />}
              {short && <span className="h-full bg-bad" style={{ flex: r.spent - r.received }} />}
              {known && r.received > r.spent && <span className="h-full bg-good" style={{ flex: r.received - r.spent }} />}
            </Sweep>
          </div>
          {plan !== null && <span aria-hidden className="absolute -inset-y-1 w-[3px] rounded-full bg-ink shadow-[0_0_0_2px_var(--color-surface)]" style={{ left: `calc(${plan}% - ${(plan / 100) * 3}px)` }} />}
        </div>
        <div className="mt-2.5 flex items-start justify-between gap-4">
          <BarEnd {...left} />
          {right && <BarEnd {...right} right />}
        </div>
      </div>
    </section>
  );
}

interface End {
  label: string;
  value: string | null;
  note: string | null;
  tone: string;
}

/** What's at one end of the bar */
function BarEnd({ label, value, note, tone, right }: End & { right?: boolean }) {
  if (!value && !note) return null;
  return (
    <p className={cn("min-w-0 text-[13px] leading-snug text-ink-3", right && "text-right")}>
      {value && (
        <>
          {label} <span className="ml-0.5 font-medium text-ink">{value}</span>
        </>
      )}
      {note && <span className={cn("block text-[12.5px]", tone)}>{note}</span>}
    </p>
  );
}
