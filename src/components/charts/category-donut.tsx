"use client";

import { useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { foldCategories, subcategorySpend, type MonthSummary } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import type { Dataset } from "@/lib/types";
import { useLetGo } from "@/lib/use-pointed";
import { cn, round2, sum } from "@/lib/utils";
import { SHADES } from "../category-peek";
import { AnimatedNumber, fitFont } from "../ui/misc";
import { ChartTip, topParts, type CardPart } from "./chart-card";
import { ChartCard, DataTable, FOLLOWS, INK } from "./kit";

/** `compact`, on phones: the ring beside its names, instead of over them */
export function CategoryDonut({ ds, summary, compact, className }: { ds: Dataset; summary: MonthSummary; compact?: boolean; className?: string }) {
  const { t, f } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  const ring = useLetGo<HTMLDivElement>();
  const data = foldCategories(summary.byCategory, compact ? 5 : 6).map((d) => ({ ...d, label: d.name === "__other__" ? t("common.rest") : d.name }));
  const total = sum(data, (b) => b.value);
  /** what a slice is made of: its subcategories, or the categories too small for a slice of their own */
  const partsOf = ({ name, value, color }: (typeof data)[number]): CardPart[] => {
    if (name === "__other__") {
      const drawn = new Set(data.map((d) => d.name));
      return topParts(summary.byCategory.filter((c) => !drawn.has(c.name)).map((c) => ({ name: c.name, amount: c.spent, color: c.color })), t("common.rest"));
    }
    const subs = subcategorySpend(ds, summary.month, name).map((s) => ({ name: s.name || t("budget.peek.noSub"), amount: s.amount, color }));
    const plans = round2(value - sum(subs, (s) => s.amount));
    const all = topParts([...subs, ...(plans > 0 ? [{ name: t("plans.c.title"), amount: plans, color }] : [])], t("common.rest"));
    // one that's all there is says nothing its title doesn't
    return all.length > 1 ? all.map((p, i) => (p.color === color ? { ...p, color: `${color}${SHADES[Math.min(i, SHADES.length - 1)]}` } : p)) : [];
  };

  return (
    <ChartCard viewKey="dash.donut"
      className={className}
      title={t("dash.cat.title")}
      subtitle={compact ? undefined : t("dash.cat.subtitle")}
      table={
        <DataTable
          head={[t("exp.col.category"), t("exp.col.amount"), "%"]}
          rows={summary.byCategory.filter((c) => c.spent > 0).map((c) => [c.name, f.money(c.spent), f.pct(c.share)])}
        />
      }
    >
      <div className="@container flex flex-1 flex-col justify-center">
      <div className={cn("flex items-center", compact ? "gap-4 @max-[19rem]:gap-3" : "flex-col gap-5 @md:flex-row")}>
        <div ref={ring} onMouseLeave={() => setHover(null)} className={cn("relative shrink-0", compact ? "h-[7.75rem] w-[7.75rem] @max-[19rem]:h-[6.25rem] @max-[19rem]:w-[6.25rem]" : "h-52 w-52")}>
          <ResponsiveContainer>
            <PieChart {...FOLLOWS}>
              <Pie isAnimationActive={false}
                data={data}
                dataKey="value"
                nameKey="label"
                innerRadius={compact ? "76%" : "68%"}
                outerRadius="100%"
                paddingAngle={data.length > 1 ? 2 : 0}
                cornerRadius={compact ? 2 : 4}
                stroke={INK.surface}
                strokeWidth={2}
                animationDuration={900}
                onMouseEnter={(_, i) => setHover(i)}
                onMouseLeave={() => setHover(null)}
              >
                {data.map((d, i) => (
                  <Cell key={d.name} fill={d.color} fillOpacity={hover === null || hover === i ? 1 : 0.35} style={{ transition: "fill-opacity 200ms" }} />
                ))}
              </Pie>
              <Tooltip
                content={({ active, payload, coordinate }) => {
                  if (!active || !payload?.length) return null;
                  const d = data.find((x) => x.label === payload[0].name);
                  return d ? <ChartTip at={coordinate} title={d.label} total={f.amount(d.value)} parts={partsOf(d)} of={d.value} written={f.amount} note={t("chart.shareMonth", { pct: f.pct(d.value / total), month: f.monthLong(summary.month) })} /> : null;
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className={cn("pointer-events-none absolute flex flex-col items-center justify-center text-center", compact ? "inset-[15%] @container" : "inset-0")}>
            <span className={cn("text-ink-3", compact ? "text-[10px] leading-4" : "text-[11px]")}>{t("common.total")}</span>
            <AnimatedNumber smallCents value={total} format={f.amount} style={compact ? { fontSize: fitFont(f.amount(total), "17px", 0.88) } : undefined} className={cn("whitespace-nowrap font-semibold text-ink", compact ? "leading-tight tracking-tight" : "text-xl")} />
          </div>
        </div>
        <ul className="w-full min-w-0 space-y-1">
          {data.map((d, i) => (
            <li
              key={d.name}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              className={cn("flex items-center rounded-lg text-[13px] transition-colors", compact ? "gap-2 py-1" : "gap-2.5 px-2 py-1.5", hover === i && "bg-white/[0.04]")}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: d.color }} />
              <span className={cn("min-w-0 flex-1 text-ink-2", compact ? "line-clamp-2 leading-tight [overflow-wrap:anywhere]" : "truncate")}>{d.label}</span>
              <span className="tabular text-ink">{f.amount(d.value)}</span>
              {!compact && <span className="tabular w-10 text-right text-xs text-ink-3">{f.pct(d.value / total)}</span>}
            </li>
          ))}
        </ul>
      </div>
      </div>
    </ChartCard>
  );
}
