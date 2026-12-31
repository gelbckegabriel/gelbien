"use client";

import { useId } from "react";
import type { MonthForecast } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { usePointed } from "@/lib/use-pointed";
import { useSize } from "@/lib/use-size";
import { clamp, cn } from "@/lib/utils";
import { chanceUnder, hillOf, hillView, type Hill, type Ways } from "@/lib/ways";
import { CardBody, PointCard } from "./chart-card";
import { BAD, GOLD, GOOD, INK } from "./kit";

/** the hill's own ground, and how high it gets as the month ends */
const GROUND = 57;
const TALL = 39;
const BRIGHT = "#f3d894";

/** Wide enough to place some digits, without measuring them */
const wide = (text: string, size: number) => text.length * size * 0.535;

/** A chance is only about that: to the nearest 5%, and never a sure thing */
const about = (p: number, pct: (n: number) => string) => (p > 0.975 ? `>${pct(0.95)}` : p < 0.025 ? `<${pct(0.05)}` : `~${pct(Math.round(p * 20) / 20)}`);

/**
 * Where the month is heading: all the ways the days left could go, by how the last ones went (ways.ts), green where they
 * end under the plan and red where they'd go over it. It leans with a few big days, it's one-sided when most have
 * nothing, and it stops at what's spent for sure. It's low and wide at the start of the month, and taller and narrower as
 * there's less left to change (hillView).
 */
export function PaceHill({ fc, ways, hill, plan, last, className }: { fc: MonthForecast; ways: Ways; hill: Hill; plan: number | null; /** the month's last day */ last: string; className?: string }) {
  const { t, f } = useI18n();
  const id = useId().replace(/[^\w-]/g, "");
  const [box, { width }] = useSize<HTMLDivElement>();
  const { at, setAt, leave } = usePointed(box);
  const [foot, end] = [hill[0].at, hill[hill.length - 1].at];
  const { from: lo, to: hi, left, away } = hillView(hill, fc.whole && hillOf(fc.whole, fc.sample), plan);
  const edge = 5;
  const x = (n: number) => edge + ((n - lo) / Math.max(0.01, hi - lo)) * Math.max(1, width - 2 * edge);
  const tall = TALL * (0.62 + 0.38 * (1 - left));
  const y = (high: number) => GROUND - high * tall;
  // how high it is there, between two of its points
  const highAt = (n: number) => {
    const i = hill.findIndex((p) => p.at >= n);
    if (i <= 0) return i ? 0 : hill[0].high;
    const [p, q] = [hill[i - 1], hill[i]];
    return p.high + ((q.high - p.high) * (n - p.at)) / Math.max(0.01, q.at - p.at);
  };
  const line = hill.map((p, i) => `${i ? "L" : "M"}${x(p.at).toFixed(1)} ${y(p.high).toFixed(1)}`).join("");
  const area = `M${x(foot).toFixed(1)} ${GROUND}${line.replace("M", "L")}L${x(end).toFixed(1)} ${GROUND}Z`;
  // it starts at its height where nothing can end lower
  const edgeOf = hill[0].high > 0.05 ? `M${x(foot).toFixed(1)} ${GROUND}${line.replace("M", "L")}` : line;
  const cut = plan === null || away === "under" ? 0 : away === "over" ? width : clamp(x(plan), 0, width);
  const sides = plan === null ? [{ key: "all", from: 0, to: width, color: GOLD }] : [{ key: "under", from: 0, to: cut, color: GOOD }, { key: "over", from: cut, to: width, color: BAD }];

  const inside = (middle: number, text: string, size: number) => clamp(middle, wide(text, size) / 2, Math.max(wide(text, size) / 2, width - wide(text, size) / 2));
  const amount = f.amount(fc.end);
  const range = { low: f.amount(fc.low), high: f.amount(fc.high) };
  const likely = t("dash.pace.likely", range);
  const named = plan === null ? "" : `${t("dash.pace.plan")} ${f.amount(plan)}`;
  const planned = away === "under" ? `← ${named}` : away === "over" ? `${named} →` : named;

  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const n = lo + ((((e.clientX - r.left) / r.width) * width - edge) / Math.max(1, width - 2 * edge)) * (hi - lo);
    setAt(hill.reduce((near, p, i) => (Math.abs(p.at - n) < Math.abs(hill[near].at - n) ? i : near), 0));
  };
  const keys = (e: React.KeyboardEvent) => {
    const by = { ArrowRight: 3, ArrowLeft: -3 }[e.key];
    if (!by) return;
    e.preventDefault();
    setAt((i) => clamp((i ?? hill.findIndex((p) => p.at >= fc.end)) + by, 0, hill.length - 1));
  };
  const on = at === null ? null : hill[Math.min(at, hill.length - 1)];

  return (
    <div
      ref={box}
      role="img"
      tabIndex={0}
      aria-label={[t("dash.pace.hill", { amount, ...range }), plan !== null && t("dash.pace.hillPlan", { pct: about(chanceUnder(ways, plan), f.pct) })].filter(Boolean).join(". ")}
      onPointerMove={point}
      onPointerDown={point}
      {...leave}
      onKeyDown={keys}
      className={cn("relative touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gold/60", className)}
      // without a plan there's no line over it, and the amount is said beside it already
      style={{ height: plan === null ? 62 : 92 }}
    >
      {width > 0 && (
        <svg width={width} height={92} className="tabular absolute left-0 block" style={{ top: plan === null ? -14 : 0 }} aria-hidden>
          <defs>
            {sides.map((s) => (
              <clipPath key={s.key} id={`${id}-${s.key}`}>
                <rect x={s.from} y={0} width={Math.max(0, s.to - s.from)} height={GROUND + 1} />
              </clipPath>
            ))}
          </defs>
          <path d={`M0 ${GROUND + 0.5}H${width}`} stroke="#ffffff1f" />
          {sides.map((s) => (
            <g key={s.key} clipPath={`url(#${id}-${s.key})`}>
              <path d={area} fill={s.color} fillOpacity={s.color === BAD ? 0.34 : 0.26} />
              <path d={edgeOf} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
            </g>
          ))}
          {plan !== null && (
            <>
              {!away && <path d={`M${cut} 17V${GROUND + 4}`} stroke={INK.secondary} strokeWidth="1.6" strokeDasharray="3 3" />}
              <text x={inside(cut, planned, 12)} y={11} textAnchor="middle" fontSize="12" fill={INK.secondary}>
                {planned}
              </text>
            </>
          )}
          <path d={`M${x(fc.end)} ${y(highAt(fc.end)) + 6}V${GROUND}`} stroke={BRIGHT} strokeWidth="1.6" />
          <circle cx={x(fc.end)} cy={y(highAt(fc.end))} r="4.5" fill={BRIGHT} stroke={INK.surface} strokeWidth="2" />
          {plan !== null && (
            <text x={inside(x(fc.end), amount, 13.5)} y={GROUND + 16} textAnchor="middle" fontSize="13" fontWeight="600" fill={BRIGHT}>
              {amount}
            </text>
          )}
          <text x={inside(x(fc.end), likely, 12)} y={GROUND + (plan === null ? 17 : 32)} textAnchor="middle" fontSize="12" fill={INK.muted}>
            {likely}
          </text>
          {on && (
            <>
              <path d={`M${x(on.at)} ${y(on.high)}V${GROUND}`} stroke="#ffffff59" />
              <circle cx={x(on.at)} cy={y(on.high)} r="3.5" fill={INK.primary} stroke={INK.surface} strokeWidth="1.5" />
            </>
          )}
        </svg>
      )}
      {on && width > 0 && (
        <PointCard box={box} at={{ x: x(on.at), y: y(on.high) - (plan === null ? 14 : 0) }}>
          <CardBody title={f.day(last)} total={f.amount(Math.round(on.at))} rows={[{ label: t("dash.pace.odds"), value: about(chanceUnder(ways, on.at), f.pct) }]} note={t("dash.pace.oddsNote")} />
        </PointCard>
      )}
    </div>
  );
}
