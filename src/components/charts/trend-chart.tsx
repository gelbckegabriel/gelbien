"use client";

import { Bar, CartesianGrid, ComposedChart, Line, Rectangle, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { trend } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import type { Dataset } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { useMediaQuery } from "@/lib/use-media";
import { round2 } from "@/lib/utils";
import { ChartTip } from "./chart-card";
import { axisProps, BAD, ChartArea, ChartCard, DataTable, EXTRA, FOLLOWS, GOLD, GOOD, INK, Legend } from "./kit";

/** What came in and went out in each of the last `count` months */
export function TrendChart({ ds, month, count = 12, className }: { ds: Dataset; month: string; count?: number; className?: string }) {
  const { t, f } = useI18n();
  const setMonth = useUi((s) => s.setMonth);
  // Start at the first month with any spending, so months before you began tracking don't read as "saved everything".
  const all = trend(ds, month, count);
  const first = all.findIndex((d) => d.spent !== 0);
  // one-off money in stands on top of the planned income, in its own colour
  const data = (first > 0 ? all.slice(first) : all).map((d) => ({ ...d, net: round2(d.income - d.extra) }));
  const hasExtra = data.some((d) => d.extra > 0);
  const series = {
    net: { label: t("dash.trend.income"), color: GOOD },
    extra: { label: t("dash.extra"), color: EXTRA },
    spent: { label: t("dash.trend.spent"), color: BAD },
    saved: { label: t("dash.trend.saved"), color: GOLD },
  };
  const hasIncome = data.some((d) => d.income > 0);
  // twelve names would touch on a phone: their initials
  const initials = !useMediaQuery("(min-width: 640px)") && data.length > 7;
  const widest = count > 6 ? 26 : count > 3 ? 34 : 44;

  return (
    <ChartCard viewKey="dash.trend"
      className={className}
      title={t("dash.trend.title", { n: count })}
      subtitle={t("dash.trend.subtitle")}
      legend={
        <Legend
          items={[
            ...(hasIncome ? [series.net] : []),
            ...(hasExtra ? [series.extra] : []),
            series.spent,
            ...(hasIncome ? [{ ...series.saved, kind: "line" as const }] : []),
          ]}
        />
      }
      table={
        <DataTable
          head={["", t("dash.trend.income"), ...(hasExtra ? [t("dash.extra")] : []), t("dash.trend.spent"), t("dash.trend.saved")]}
          rows={data.map((d) => [f.monthLong(d.month), f.money(d.net), ...(hasExtra ? [f.money(d.extra)] : []), f.money(d.spent), f.money(d.saved)])}
        />
      }
    >
      <ChartArea min="min-h-56">
        <ResponsiveContainer>
          <ComposedChart
            {...FOLLOWS}
            data={data}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            barGap={2}
            barCategoryGap="22%"
            onClick={(e) => {
              const m = (e as { activeLabel?: string } | null)?.activeLabel;
              if (m) setMonth(m);
            }}
          >
            <CartesianGrid vertical={false} stroke={INK.grid} />
            <XAxis dataKey="month" {...axisProps} tickFormatter={(m: string) => (initials ? f.monthShort(m).slice(0, 1) : f.monthShort(m))} interval={0} minTickGap={4} />
            <YAxis {...axisProps} width={56} tickFormatter={(v: number) => f.moneyCompact(v)} />
            <ReferenceLine y={0} stroke={INK.axis} />
            <Tooltip
              cursor={{ fill: "#ffffff08" }}
              content={({ active, payload, label, coordinate }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as (typeof data)[number];
                const came = d.net + d.extra;
                return (
                  <ChartTip
                    at={coordinate}
                    value={Math.max(came, d.spent, d.saved)}
                    title={f.monthLong(String(label))}
                    what={came > 0 ? t("review.f.in") : t("dash.trend.spent")}
                    total={f.amount(came > 0 ? came : d.spent)}
                    parts={came > 0 ? [{ name: t("dash.trend.spent"), amount: d.spent, color: BAD }, ...(d.saved > 0 ? [{ name: t("dash.trend.saved"), amount: d.saved, color: GOLD }] : [])] : []}
                    of={Math.max(came, d.spent)}
                    written={f.amount}
                    note={
                      (d.extra > 0 || (came > 0 && d.saved < 0)) && (
                        <>
                          {came > 0 && d.saved < 0 && <p className="text-bad">{t("dash.trend.beyond", { amount: f.amount(-d.saved) })}</p>}
                          {d.extra > 0 && (
                            <p>
                              <span className="text-extra">+{f.amount(d.extra)}</span> {t("dash.extra").toLowerCase()}
                            </p>
                          )}
                        </>
                      )
                    }
                  />
                );
              }}
            />
            {hasIncome && (
              <Bar
                isAnimationActive={false}
                dataKey="net"
                stackId="in"
                fill={GOOD}
                fillOpacity={0.85}
                maxBarSize={widest}
                // only the top of the pile is rounded
                shape={(p) => <Rectangle {...p} radius={(p.payload as { extra: number }).extra > 0 ? 0 : [4, 4, 0, 0]} />}
              />
            )}
            {hasExtra && (
              <Bar
                isAnimationActive={false}
                dataKey="extra"
                stackId="in"
                fill={EXTRA}
                maxBarSize={widest}
                // a sliver of the card between the two, and never too thin to see
                shape={(p) => {
                  if (!((p.payload as { extra: number }).extra > 0)) return <g />;
                  const height = Math.max(3, Number(p.height) - 2);
                  return <Rectangle {...p} y={Number(p.y) + Number(p.height) - 2 - height} height={height} radius={[Math.min(4, height), Math.min(4, height), 0, 0]} />;
                }}
              />
            )}
            <Bar isAnimationActive={false} dataKey="spent" fill={BAD} fillOpacity={0.85} radius={[4, 4, 0, 0]} maxBarSize={widest} animationDuration={900} className="cursor-pointer" />
            {hasIncome && (
              <Line isAnimationActive={false} type="monotone" dataKey="saved" stroke={GOLD} strokeWidth={2} dot={{ r: 3, fill: GOLD, stroke: INK.surface, strokeWidth: 2 }} activeDot={{ r: 5 }} animationDuration={1100} />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </ChartArea>
    </ChartCard>
  );
}
