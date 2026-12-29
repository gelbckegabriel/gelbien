"use client";

import { motion } from "motion/react";
import { OTHER_COLOR } from "@/lib/defaults";
import type { MonthSummary } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import type { Dataset } from "@/lib/types";
import { useOver } from "@/lib/use-pointed";
import { addTo, cn, pad, sum, todayISO } from "@/lib/utils";
import { CardBody, PointCard, topParts } from "./chart-card";
import { ChartCard, DataTable, GOLD_RAMP, INK, rampColor, rampInk } from "./kit";

export function CalendarHeatmap({ ds, summary, className }: { ds: Dataset; summary: MonthSummary; className?: string }) {
  const { t, f } = useI18n();
  const { box, on, over } = useOver<number>();
  const [y, m] = summary.month.split("-").map(Number);
  const firstDow = new Date(y, m - 1, 1).getDay(); // 0 = Sunday
  const max = Math.max(...summary.daily, 0);
  const today = todayISO();
  const cells: (number | null)[] = [...Array.from({ length: firstDow }, () => null), ...summary.daily.map((_, i) => i + 1)];
  const iso = (day: number) => `${summary.month}-${pad(day)}`;
  /** what a day's money went on */
  const partsOf = (day: number) => {
    const by = new Map<string, number>();
    for (const x of ds.transactions) if (x.date === iso(day)) addTo(by, x.category, x.amount);
    return topParts([...by].map(([name, amount]) => ({ name, amount, color: ds.categories.find((c) => c.name === name)?.color ?? OTHER_COLOR })), t("common.rest"));
  };
  const parts = on ? partsOf(on.key) : [];

  return (
    <ChartCard viewKey="dash.calendar"
      className={className}
      title={t("dash.cal.title")}
      subtitle={t("dash.cal.subtitle")}
      table={
        <DataTable
          head={[t("exp.col.date"), t("exp.col.amount")]}
          rows={summary.daily.map((v, i) => [f.day(iso(i + 1)), f.money(v)]).filter((_row, i) => summary.daily[i] !== 0)}
        />
      }
    >
      <div ref={box} className="relative grid grid-cols-7 gap-1.5">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="pb-1 text-center text-[10px] font-medium uppercase text-ink-3">
            {f.weekday(i).slice(0, 3)}
          </span>
        ))}
        {cells.map((day, i) =>
          day === null ? (
            <span key={`e${i}`} />
          ) : (
            <motion.button
              type="button"
              key={day}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.01 * i, type: "spring", stiffness: 400, damping: 26 }}
              {...over(day)}
              className={cn(
                "relative aspect-square rounded-lg text-[11px] font-medium outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-gold",
                iso(day) === today && "ring-1 ring-gold",
                iso(day) > today && "opacity-40",
              )}
              style={{
                background: rampColor(summary.daily[day - 1], max),
                color: summary.daily[day - 1] > 0 ? rampInk(summary.daily[day - 1], max) : INK.muted,
              }}
              aria-label={`${f.day(iso(day))}: ${f.money(summary.daily[day - 1])}`}
            >
              {day}
            </motion.button>
          ),
        )}
        {on && (
          <PointCard box={box} at={on}>
            <CardBody title={f.day(iso(on.key))} total={summary.daily[on.key - 1] === 0 ? t("exp.days.none") : f.amount(summary.daily[on.key - 1])} parts={parts} of={sum(parts, (p) => p.amount)} written={f.amount} />
          </PointCard>
        )}
      </div>
      {/* at the card's foot, level with the card beside it */}
      <div className="mt-auto flex items-center justify-end pt-4 text-xs">
        <span className="flex items-center gap-1 text-ink-3">
          {t("dash.cal.less")}
          {GOLD_RAMP.map((c) => (
            <span key={c} className="h-2.5 w-2.5 rounded-[3px]" style={{ background: c }} />
          ))}
          {t("dash.cal.more")}
        </span>
      </div>
    </ChartCard>
  );
}
