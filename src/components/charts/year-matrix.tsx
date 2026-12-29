"use client";

import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { yearMatrix } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import type { Dataset } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { useOver } from "@/lib/use-pointed";
import { cn } from "@/lib/utils";
import { MoneyText } from "../ui/misc";
import { CardBody, PointCard } from "./chart-card";
import { ChartCard, DataTable, rampColor, rampInk } from "./kit";

// Where the table is wider than the card (phones, and windows that aren't wide) the categories stay pinned on the left
// while the months go under them.
const PIN = "sticky left-0 z-10";
// Once they have: the card's own colour behind the names, a shadow of it over the gap to their left, or the months would
// show through, and a soft one off the column.
const PIN_OVER =
  "bg-[#131316] shadow-[-8px_0_0_0_#131316] after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-3 after:bg-gradient-to-r after:from-black/40 after:to-transparent";

/**
 * The old "Resumo Anual" tab as a heatmap: categories × months, brighter = more spent. Wide screens
 * show the whole year; phones keep readable cells and swipe through the months instead, starting at
 * the one being looked at.
 */
export function YearMatrix({ ds, month }: { ds: Dataset; month: string }) {
  const { t, f } = useI18n();
  const setMonth = useUi((s) => s.setMonth);
  const year = Number(month.slice(0, 4));
  const m = yearMatrix(ds, year);
  const colorOf = new Map(ds.categories.map((c) => [c.name, c.color]));
  const { box, on, over } = useOver<string>();
  const [row, col] = on ? on.key.split("|").map(Number) : [-1, -1];
  const scroller = useRef<HTMLDivElement>(null);
  /** whether there's more of the table to either side */
  const [edge, setEdge] = useState({ start: true, end: true });
  const onScroll = () => {
    const el = scroller.current;
    if (el) setEdge({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
  };
  // the window can get narrower, or wider
  useEffect(() => {
    const watch = new ResizeObserver(onScroll);
    if (scroller.current) watch.observe(scroller.current);
    return () => watch.disconnect();
  }, [m.rows.length]);

  // the month being looked at, in the middle of what's visible (only matters when the table is wider than the card)
  useEffect(() => {
    const el = scroller.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const th = el.querySelector<HTMLElement>(`[data-month="${month}"]`);
    const pinned = el.querySelector<HTMLElement>("[data-pinned]")?.offsetWidth ?? 0;
    if (th) el.scrollLeft = th.offsetLeft - pinned - (el.clientWidth - pinned - th.offsetWidth) / 2;
  }, [month, m.rows.length]);

  return (
    <ChartCard viewKey="dash.year"
      title={t("dash.matrix.title")}
      subtitle={t("dash.matrix.subtitle", { year })}
      table={
        <DataTable
          head={["", ...m.months.map((mm) => f.monthShort(mm)), t("common.total")]}
          rows={[...m.rows.map((r) => [r.name, ...r.values.map((v) => (v ? f.amount(v) : "—")), f.amount(r.total)]), [t("common.total"), ...m.monthTotals.map((v) => f.amount(v)), f.amount(m.yearTotal)]]}
        />
      }
    >
      {m.rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-3">—</p>
      ) : (
        <div ref={box} className="relative">
          {on && (
            <PointCard box={box} at={on}>
              <CardBody title={m.rows[row].name} total={f.amount(m.rows[row].values[col])} note={t("chart.shareMonth", { pct: f.pct(m.rows[row].values[col] / (m.monthTotals[col] || 1)), month: f.monthLong(m.months[col]) })} />
            </PointCard>
          )}
          <div
            ref={scroller}
            onScroll={onScroll}
            // snapping to months, and never under the pinned names
            className="-mx-1 snap-x snap-proximity scroll-pl-[7rem] overflow-x-auto overscroll-x-contain px-1 pb-1 sm:snap-none"
          >
            <table className="w-max border-separate border-spacing-1 text-[11px] sm:w-full sm:min-w-[720px]">
              <thead>
                <tr>
                  <th data-pinned className={cn(PIN, !edge.start && PIN_OVER)} />
                  {m.months.map((mm) => (
                    <th key={mm} data-month={mm} className={cn("snap-start pb-1 text-center font-medium", mm === month ? "text-gold" : "text-ink-3")}>
                      <button onClick={() => setMonth(mm)} className="hover:text-ink">
                        {f.monthShort(mm)}
                      </button>
                    </th>
                  ))}
                  <th className="pb-1 pl-2 text-right font-medium text-ink-3">{t("common.total")}</th>
                </tr>
              </thead>
              <tbody>
                {m.rows.map((r, ri) => (
                  <tr key={r.name}>
                    <td className={cn("max-w-[6.5rem] truncate pr-2 text-[12px] text-ink-2 sm:max-w-40", PIN, !edge.start && PIN_OVER)}>
                      <span className="mr-2 inline-block h-2 w-2 rounded-full align-middle" style={{ background: colorOf.get(r.name) ?? "#6b6a72" }} />
                      {r.name}
                    </td>
                    {r.values.map((v, i) => (
                      <td key={i} className="p-0">
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: 0.015 * (ri * 12 + i) }}
                          {...(v ? over(`${ri}|${i}`) : {})}
                          className={cn("tabular grid h-9 w-12 place-items-center rounded-md sm:h-8 sm:w-auto", m.months[i] === month && "ring-1 ring-gold/60")}
                          style={{ background: rampColor(v, m.max), color: rampInk(v, m.max) }}
                        >
                          {v ? <MoneyText text={f.moneyCompact(v)} /> : ""}
                        </motion.div>
                      </td>
                    ))}
                    <td className="tabular pl-2 text-right text-[12px] font-medium text-ink">{f.amount(r.total)}</td>
                  </tr>
                ))}
                <tr>
                  <td className={cn("pr-2 pt-2 text-[12px] font-semibold text-ink", PIN, !edge.start && PIN_OVER)}>{t("common.total")}</td>
                  {m.monthTotals.map((v, i) => (
                    <td key={i} className="tabular pt-2 text-center text-[11px] font-semibold text-ink-2">
                      {v ? <MoneyText text={f.moneyCompact(v)} /> : "—"}
                    </td>
                  ))}
                  <td className="tabular pl-2 pt-2 text-right text-[12px] font-semibold text-gold-bright">{f.amount(m.yearTotal)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {/* more months this way */}
          <div
            aria-hidden
            className={cn("pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#131316] to-transparent transition-opacity", edge.end && "opacity-0")}
          />
        </div>
      )}
    </ChartCard>
  );
}
