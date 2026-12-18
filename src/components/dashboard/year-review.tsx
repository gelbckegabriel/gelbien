"use client";

import { ChevronLeft } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { YearReview as Review } from "@/lib/year-review";
import { BAD, EXTRA, GOLD, GOOD } from "../charts/kit";
import { Card } from "../ui/card";
import { MoneyText } from "../ui/misc";

interface Stat {
  key: string;
  label: string;
  value: React.ReactNode;
  tone?: string;
  line: string;
  glyph: React.ReactNode;
}

/**
 * The year in a few numbers, shown in December (the year so far) and January (the year just over): tiles on
 * a ticket on computers; on phones a row of same-sized slides to swipe or step through, Hide always at the
 * top. `onHide` puts it away until next month.
 */
export function YearReview({ review: r, onHide, className }: { review: Review; onHide: () => void; className?: string }) {
  const { t, f } = useI18n();
  const reduce = useReducedMotion();
  const [at, setAt] = useState(0);
  const track = useRef<HTMLDivElement>(null);

  const stats = statsOf(r, t, f);
  const i = Math.min(at, stats.length - 1);
  // one slide and the gap after it
  const step = () => {
    const el = track.current;
    const first = el?.firstElementChild as HTMLElement | null;
    return first ? first.offsetWidth + 12 : 1;
  };
  // the one most in view is the one you're on, however it got there (a swipe, a button)
  const follow = () => {
    const el = track.current;
    if (el) setAt(Math.max(0, Math.min(stats.length - 1, Math.round(el.scrollLeft / step()))));
  };
  const go = (k: number) => {
    const n = Math.max(0, Math.min(stats.length - 1, k));
    setAt(n);
    track.current?.scrollTo({ left: n * step(), behavior: reduce ? "auto" : "smooth" });
  };
  const hide = (
    <button onClick={onHide} className="shrink-0 rounded-lg border border-line-strong px-3 py-1.5 text-xs text-ink-2 transition hover:bg-white/5 hover:text-ink">
      {t("dash.year.hide")}
    </button>
  );
  const title = (
    <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink">
      {t("dash.year.title", { year: r.year })}
      {r.partial && <span className="rounded-full bg-gold px-2 py-px text-[11px] font-semibold text-[#1a1408]">{t("dash.year.soFar")}</span>}
    </h2>
  );

  return (
    <Card className={cn("border-gold/25 bg-[radial-gradient(40rem_14rem_at_0%_0%,#d9b45f17,transparent_70%)]", className)}>
      {/* computers and tablets: every number on one ticket */}
      <div className="hidden sm:block">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title}
            <p className="mt-0.5 text-[13px] text-ink-3">{t(r.partial ? "dash.year.subtitleSoFar" : "dash.year.subtitle", { n: stats.length })}</p>
          </div>
          {hide}
        </div>
        <div className="grid rounded-2xl border border-line bg-surface-2" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
          {stats.map((s, k) => (
            <div key={s.key} className={cn("flex min-h-44 min-w-0 flex-col gap-1.5 p-4 lg:p-5", k > 0 && "border-l-2 border-dashed border-white/10")}>
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">{s.label}</span>
              <span className="truncate text-[22px] font-semibold leading-tight tracking-tight" style={{ color: s.tone }}>
                {s.value}
              </span>
              <span className="text-xs leading-snug text-ink-2">{s.line}</span>
              <div className="mt-auto pt-2">{s.glyph}</div>
            </div>
          ))}
        </div>
      </div>

      {/* phones: one number at a time, swiped or stepped through; Hide is always at the top */}
      <div className="sm:hidden">
        <div className="flex items-center gap-2">
          {title}
          {/* the bars under it say where you are; this says it out loud */}
          <span className="sr-only" aria-live="polite">
            {t("dash.year.counter", { n: i + 1, total: stats.length })}
          </span>
          <button
            onClick={onHide}
            aria-label={t("dash.year.hide")}
            title={t("dash.year.hide")}
            className="ml-auto shrink-0 rounded-lg border border-line-strong px-3 py-1.5 text-xs text-ink-2 transition active:scale-95"
          >
            {t("dash.year.hideShort")}
          </button>
        </div>
        {/* where you are: each one takes you to its number */}
        <div className="mt-2 flex gap-1">
          {stats.map((s, k) => (
            <button key={s.key} onClick={() => go(k)} aria-label={s.label} aria-current={k === i} className="flex-1 py-2">
              <span className={cn("block h-1 rounded-full transition-colors duration-300", k <= i ? "bg-gold" : "bg-white/10")} />
            </button>
          ))}
        </div>
        {/* every number the same size, the next one showing at the edge so it's clear there's more */}
        <div
          ref={track}
          onScroll={follow}
          onScrollEnd={follow}
          aria-roledescription="carousel"
          className="scrollbar-none -mx-5 mt-1 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain scroll-px-5 px-5"
        >
          {stats.map((s, k) => (
            <div
              key={s.key}
              role="group"
              aria-roledescription="slide"
              aria-label={t("dash.year.counter", { n: k + 1, total: stats.length })}
              className="flex h-[11.5rem] w-[calc(100%-2rem)] shrink-0 snap-start snap-always flex-col rounded-2xl border border-line bg-surface-2 p-4"
            >
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">{s.label}</span>
              <span className="mt-1 truncate text-[30px] font-semibold leading-tight tracking-tight" style={{ color: s.tone }}>
                {s.value}
              </span>
              <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-ink-2">{s.line}</span>
              <div className="mt-auto pt-2">{s.glyph}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => go(i - 1)}
            disabled={i === 0}
            aria-label={t("dash.year.back")}
            className="grid h-11 w-12 place-items-center rounded-xl border border-line-strong text-ink-2 transition active:scale-95 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => go(i < stats.length - 1 ? i + 1 : 0)}
            className="h-11 flex-1 rounded-xl bg-gradient-to-b from-gold-bright to-gold text-sm font-semibold text-[#1a1408] transition active:scale-[0.98]"
          >
            {i < stats.length - 1 ? t("dash.year.next") : t("dash.year.again")}
          </button>
        </div>
      </div>
    </Card>
  );
}

type T = ReturnType<typeof useI18n>["t"];
type F = ReturnType<typeof useI18n>["f"];

function statsOf(r: Review, t: T, f: F): Stat[] {
  const out: Stat[] = [];
  const top = r.top[0];
  out.push({
    key: "spent",
    label: t("dash.year.spent"),
    value: <MoneyText text={f.money(r.spent)} />,
    line: top ? t("dash.year.spentLine", { category: top.name, pct: f.pct(top.share) }) : "",
    glyph: (
      <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full" title={r.top.map((c) => `${c.name} ${f.pct(c.share)}`).join(" · ")}>
        {r.top.map((c) => (
          <span key={c.name} style={{ width: `${c.share * 100}%`, background: c.color }} />
        ))}
        {r.rest > 0 && <span className="bg-white/15" style={{ width: `${(r.rest / r.spent) * 100}%` }} />}
      </div>
    ),
  });
  if (r.visited) {
    const v = r.visited;
    out.push({
      key: "visited",
      label: t("dash.year.visited"),
      value: v.name,
      line: v.everyDays <= 1 ? t("dash.year.visitedDaily", { n: v.visits }) : t("dash.year.visitedLine", { n: v.visits, days: v.everyDays }),
      // a dot per visit (up to 120)
      glyph: (
        <div className="flex max-h-12 flex-wrap gap-[3px] overflow-hidden" aria-hidden>
          {Array.from({ length: Math.min(v.visits, 120) }, (_, k) => (
            <span key={k} className="h-[5px] w-[5px] rounded-full" style={{ background: GOLD }} />
          ))}
        </div>
      ),
    });
  }
  if (r.biggest) {
    const top = Math.max(...r.months.map((m) => m.spent), 1);
    out.push({
      key: "months",
      label: t("dash.year.biggest"),
      value: f.monthName(r.biggest.month),
      line: r.calmest
        ? t("dash.year.biggestLine", { amount: f.amount(r.biggest.spent), month: f.monthName(r.calmest.month), calm: f.amount(r.calmest.spent) })
        : f.amount(r.biggest.spent),
      glyph: (
        <div className="flex h-11 items-end gap-[3px]" aria-hidden>
          {r.months.map((m) => (
            <span
              key={m.month}
              className="max-w-3 flex-1 rounded-t-[2px]"
              style={{
                height: `${Math.max(4, (Math.max(0, m.spent) / top) * 100)}%`,
                background: m.month === r.biggest?.month ? GOLD : m.month === r.calmest?.month ? GOOD : "#4b4a55",
              }}
            />
          ))}
        </div>
      ),
    });
  }
  if (r.worth) {
    const w = r.worth;
    const lo = Math.min(...w.points);
    const hi = Math.max(...w.points);
    const pts = w.points.map((p, k) => `${(k / Math.max(1, w.points.length - 1)) * 100},${40 - ((p - lo) / (hi - lo || 1)) * 36}`).join(" ");
    const tone = w.change >= 0 ? GOOD : BAD;
    out.push({
      key: "worth",
      label: t("dash.year.worth"),
      value: <MoneyText text={f.moneySigned(w.change)} />,
      tone,
      line: w.from.endsWith("-01") ? t("dash.year.worthJan") : t("dash.year.worthSince", { month: f.monthName(w.from) }),
      glyph: (
        <svg viewBox="0 0 100 44" preserveAspectRatio="none" className="h-11 w-full overflow-visible" aria-hidden>
          <polyline points={pts} fill="none" stroke={tone} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      ),
    });
  }
  if (r.moneyIn) {
    const m = r.moneyIn;
    out.push({
      key: "in",
      label: t("dash.year.moneyIn"),
      value: <MoneyText text={f.amount(m.total)} />,
      tone: EXTRA,
      line: m.kinds.map((k) => t(`in.kind.${k.kind}`)).join(" · "),
      glyph: (
        <div className="flex flex-wrap gap-1.5" aria-hidden>
          {m.kinds.slice(0, 3).map((k) => (
            <span key={k.kind} className="rounded-full border border-extra/30 bg-extra-soft px-2 py-0.5 text-[11px] text-extra">
              {f.amount(k.amount)}
            </span>
          ))}
        </div>
      ),
    });
  }
  return out;
}
