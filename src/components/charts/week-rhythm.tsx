"use client";

import { motion } from "motion/react";
import { useMemo } from "react";
import { weekRhythm } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import type { Dataset } from "@/lib/types";
import { useOver } from "@/lib/use-pointed";
import { cn, lastDayOf, todayISO } from "@/lib/utils";
import { CardBody, PointCard } from "./chart-card";
import { BAD, ChartArea, ChartCard, DataTable, Legend } from "./kit";

/** what isn't superfluous, and the priciest day's (in the app's gold) */
const REST = "#4b4a55";
const REST_TOP = "#9c7a30";

/**
 * An average Sunday to Saturday over the last six months, up to the month shown: which day costs most, and
 * when the superfluous happens. Bills and fixed costs are left out, so they don't pin a weekday.
 */
export function WeekRhythm({ ds, month, className }: { ds: Dataset; month: string; className?: string }) {
  const { t, f } = useI18n();
  const w = useMemo(() => {
    const last = lastDayOf(month);
    const today = todayISO();
    return weekRhythm(ds, last < today ? last : today);
  }, [ds, month]);
  const { box, on, over } = useOver<number>();
  const shown = on && w ? w.days.find((d) => d.dow === on.key) : null;
  const max = w ? Math.max(...w.days.map((d) => d.avg), 0.01) : 1;
  const peak = w?.superPeak != null ? w.days[w.superPeak] : null;
  const low = w?.superLow != null ? w.days[w.superLow] : null;
  // "six times a Wednesday", only when it says something
  const times = peak && low && low.superfluous > 0 ? Math.round(peak.superfluous / low.superfluous) : 0;

  return (
    <ChartCard
      viewKey="dash.week"
      className={className}
      title={t("dash.week.title")}
      subtitle={w ? t("dash.week.subtitle", { n: w.weeks }) : t("dash.week.subtitleEmpty")}
      legend={
        w && (
          <Legend
            items={[
              { label: t("priority.superfluous"), color: BAD },
              { label: t("dash.week.rest"), color: REST },
            ]}
          />
        )
      }
      table={
        w && (
          <DataTable
            head={["", t("dash.week.col.avg"), t("priority.superfluous")]}
            rows={w.days.map((d) => [f.weekdayLong(d.dow), f.money(d.avg), f.money(d.superfluous)])}
          />
        )
      }
    >
      {!w ? (
        <p className="text-sm text-ink-3">{t("dash.week.empty")}</p>
      ) : (
        <>
          <p className="-mt-1 mb-2 flex flex-wrap items-baseline gap-x-2.5">
            <span className="text-[26px] font-semibold leading-tight tracking-tight text-ink">{f.weekdayLong(w.priciest)}</span>
            <span className="text-[13px] text-ink-2">{t("dash.week.priciest", { amount: f.amount(w.days[w.priciest].avg) })}</span>
          </p>
          <ChartArea min="min-h-44">
            <div
              ref={box}
              role="img"
              aria-label={w.days.map((d) => `${f.weekdayLong(d.dow)} ${f.money(d.avg)}`).join(", ")}
              className="flex h-full items-stretch gap-2"
            >
              {w.days.map((d, i) => {
                const top = d.dow === w.priciest;
                return (
                  <div key={d.dow} className="flex min-w-0 flex-1 flex-col items-center" {...over(d.dow)}>
                    <span className={cn("tabular h-5 text-[11px] font-semibold", top ? "text-gold-bright" : "text-transparent")}>{f.amount(d.avg)}</span>
                    {/* the column grows up from the line: superfluous on top of the rest */}
                    <motion.div
                      className="flex w-full max-w-9 flex-1 origin-bottom flex-col justify-end"
                      initial={{ transform: "scaleY(0)" }}
                      animate={{ transform: "scaleY(1)" }}
                      transition={{ type: "spring", stiffness: 120, damping: 22, delay: i * 0.04 }}
                    >
                      {d.superfluous > 0 && <div data-top className="rounded-t-[4px]" style={{ height: `${(d.superfluous / max) * 100}%`, background: BAD }} />}
                      {d.rest > 0 && (
                        <div
                          data-top={d.superfluous > 0 ? undefined : ""}
                          className={cn(d.superfluous > 0 ? "mt-[2px] rounded-b-[3px]" : "rounded-t-[4px] rounded-b-[3px]")}
                          style={{ height: `${(d.rest / max) * 100}%`, background: top ? REST_TOP : REST }}
                        />
                      )}
                    </motion.div>
                    <span className={cn("mt-1.5 border-t border-line pt-1.5 text-center text-[11px] w-full", top ? "font-semibold text-gold-bright" : "text-ink-3")}>
                      {f.weekday(d.dow)}
                    </span>
                  </div>
                );
              })}
              {shown && on && (
                <PointCard box={box} at={on}>
                  <CardBody
                    title={f.weekdayLong(shown.dow)}
                    what={t("dash.week.col.avg")}
                    total={f.amount(shown.avg)}
                    parts={[
                      ...(shown.superfluous > 0 ? [{ name: t("priority.superfluous"), amount: shown.superfluous, color: BAD }] : []),
                      ...(shown.rest > 0 ? [{ name: t("dash.week.rest"), amount: shown.rest, color: shown.dow === w.priciest ? REST_TOP : REST }] : []),
                    ]}
                    of={shown.avg}
                    written={f.amount}
                  />
                </PointCard>
              )}
            </div>
          </ChartArea>
          {peak && (
            <p className="mt-3 border-t border-line pt-3 text-[13px] leading-snug text-ink-2">
              {t(times >= 2 ? "dash.week.peakTimes" : "dash.week.peak", {
                day: f.weekdayLong(peak.dow),
                amount: f.amount(peak.superfluous),
                n: times,
                low: low ? f.weekdayLong(low.dow) : "",
              })}
            </p>
          )}
        </>
      )}
    </ChartCard>
  );
}
