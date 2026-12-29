"use client";

import { Layer, Rectangle, ResponsiveContainer, Sankey, Tooltip, type SankeyLinkProps, type SankeyNodeProps } from "recharts";
import { moneyFlow, type MonthSummary } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { sum } from "@/lib/utils";
import { ChartTip } from "./chart-card";
import { BAD, ChartArea, ChartCard, DataTable, EXTRA, FOLLOWS, GOLD, GOOD, INK } from "./kit";

/** A stream has both its ends; a place, only its name */
interface FlowPart {
  source?: FlowNode;
  target?: FlowNode;
  name?: string;
}

interface FlowNode {
  name: string;
  color: string;
  value?: number;
}

export function FlowSankey({ summary, className }: { summary: MonthSummary; className?: string }) {
  const { t, f } = useI18n();
  const flow = moneyFlow(summary, 7);

  if (!flow) {
    return (
      <ChartCard viewKey="dash.flow" className={className} title={t("dash.flow.title")} subtitle={t("dash.flow.subtitle")}>
        <p className="flex flex-1 items-center justify-center py-10 text-center text-sm text-ink-3">{t("dash.flow.noIncome")}</p>
      </ChartCard>
    );
  }

  const label = (n: string) => (n === "__other__" ? t("common.rest") : n);
  // where the money came from, then where it went
  const sources = [
    { key: "income" as const, name: t("dash.flow.income"), color: GOOD, value: flow.income },
    { key: "extra" as const, name: t("dash.extra"), color: EXTRA, value: flow.extra },
    { key: "refunds" as const, name: t("dash.flow.refunds"), color: INK.secondary, value: flow.refunds },
    { key: "deficit" as const, name: t("dash.flow.deficit"), color: BAD, value: flow.deficit },
  ].filter((s) => s.value > 0);
  const nodes: FlowNode[] = sources.map(({ name, color }) => ({ name, color }));
  const firstCat = nodes.length;
  for (const c of flow.categories) nodes.push({ name: label(c.name), color: c.color });
  if (flow.saved > 0) nodes.push({ name: t("dash.flow.saved"), color: GOLD });

  const links: { source: number; target: number; value: number }[] = [];
  const link = (source: number, target: number, value: number) => {
    if (value >= 0.005) links.push({ source, target, value });
  };
  sources.forEach((s, from) => {
    flow.categories.forEach((c, i) => link(from, firstCat + i, c.from[s.key]));
    if (s.key === "income" || s.key === "extra") link(from, nodes.length - 1, flow.savedFrom[s.key]);
  });

  const tableRows = [
    ...(flow.extra > 0 || flow.refunds > 0 ? sources.filter((s) => s.key !== "deficit").map((s) => [s.name, `+${f.money(s.value)}`]) : []),
    ...flow.categories.map((c) => [label(c.name), f.money(c.value)]),
    ...(flow.saved > 0 ? [[t("dash.flow.saved"), f.money(flow.saved)]] : []),
    ...(flow.deficit > 0 ? [[t("dash.flow.deficit"), f.money(flow.deficit)]] : []),
  ];

  return (
    <ChartCard viewKey="dash.flow"
      className={className}
      title={t("dash.flow.title")}
      subtitle={t("dash.flow.subtitle")}
      table={<DataTable head={["", t("exp.col.amount")]} rows={tableRows} />}
    >
      <ChartArea min="min-h-72">
        <ResponsiveContainer>
          <Sankey
            {...FOLLOWS}
            data={{ nodes, links }}
            nodePadding={14}
            nodeWidth={10}
            iterations={0}
            margin={{ top: 8, bottom: 8, left: 4, right: 4 }}
            link={(props: SankeyLinkProps) => (
              <path
                d={`M${props.sourceX},${props.sourceY}C${props.sourceControlX},${props.sourceY} ${props.targetControlX},${props.targetY} ${props.targetX},${props.targetY}`}
                fill="none"
                // extra money keeps its own colour all the way, so it can be followed
                stroke={(props.payload.source as unknown as FlowNode).color === EXTRA ? EXTRA : (props.payload.target as unknown as FlowNode).color}
                strokeOpacity={0.28}
                strokeWidth={Math.max(1, props.linkWidth)}
                className="transition-[stroke-opacity] duration-200 hover:[stroke-opacity:0.55]"
              />
            )}
            node={(props: SankeyNodeProps) => {
              const node = props.payload as unknown as FlowNode & { value: number; depth: number };
              const left = node.depth === 0;
              return (
                <Layer>
                  <Rectangle x={props.x} y={props.y} width={props.width} height={props.height} fill={node.color} radius={3} />
                  {props.height > 9 && (
                    <text
                      x={left ? props.x + props.width + 8 : props.x - 8}
                      y={props.y + props.height / 2}
                      textAnchor={left ? "start" : "end"}
                      dominantBaseline="middle"
                      fontSize={11}
                      fill={INK.secondary}
                    >
                      <tspan>{node.name}</tspan>
                      <tspan dx={5} fill={INK.primary} fontWeight={600}>
                        {f.amount(node.value)}
                      </tspan>
                    </text>
                  )}
                </Layer>
              );
            }}
          >
            <Tooltip
              content={({ active, payload, coordinate }) => {
                if (!active || !payload?.length) return null;
                // Recharts keeps the stream, or the place, one level down
                const given = payload[0].payload as { payload?: FlowPart } & FlowPart;
                const item = given.payload ?? given;
                const value = Number(payload[0].value);
                // a stream is a part of where it comes from; a place, of everything that came in
                const from = item.source ?? null;
                const whole = from ? (from.value ?? value) : sum(sources, (s) => s.value);
                return (
                  <ChartTip
                    at={coordinate}
                    title={item.target?.name ?? item.name ?? ""}
                    total={f.amount(value)}
                    note={value < whole && t("chart.share", { pct: f.pct(value / whole), name: from?.name ?? t("dash.flow.all") })}
                  />
                );
              }}
            />
          </Sankey>
        </ResponsiveContainer>
      </ChartArea>
    </ChartCard>
  );
}
