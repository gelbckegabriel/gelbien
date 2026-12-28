"use client";

import { useI18n } from "@/lib/i18n";
import { stepsDown } from "@/lib/plot";
import { usePointed } from "@/lib/use-pointed";
import { useSize } from "@/lib/use-size";
import { cn, monthOf } from "@/lib/utils";
import { CardBody, ChartCard } from "./chart-card";

/**
 * What's left of a purchase in installments, a step down for each: the ones paid filled in, the ones to come dashed,
 * and today between them. Pointing at one says how much it is, and what's left after it.
 */
export function StepsChart({ parts, paid, color, ariaLabel, className }: { parts: { date: string; amount: number }[]; /** how many of them */ paid: number; color: string; ariaLabel: string; className?: string }) {
  const { t, f } = useI18n();
  const [box, { width, height }] = useSize<HTMLDivElement>();
  const { at, setAt, leave } = usePointed(box);
  const n = parts.length;
  const left = stepsDown(parts.map((p) => p.amount));
  const EDGE = 7;
  const x = (i: number) => EDGE + (i / n) * Math.max(1, width - 2 * EDGE);
  const y = (v: number) => EDGE + (1 - v / (left[0] || 1)) * Math.max(1, height - 2 * EDGE);
  // from `a` payments made to `b`: down, then along to the next one
  const steps = (a: number, b: number) => `M${x(a)} ${y(left[a])}${left.slice(a + 1, b + 1).map((v, i) => `V${y(v).toFixed(1)}H${x(a + i + 1).toFixed(1)}`).join("")}`;
  const under = (a: number, b: number) => `${steps(a, b)}V${y(0)}H${x(a)}Z`;

  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * width;
    setAt(Math.max(0, Math.min(n - 1, Math.floor(((px - EDGE) / (width - 2 * EDGE)) * n))));
  };
  const keys = (e: React.KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    setAt((i) => Math.max(0, Math.min(n - 1, i === null ? Math.min(paid, n - 1) : i + by)));
  };

  return (
    <div
      ref={box}
      role="img"
      tabIndex={0}
      aria-label={ariaLabel}
      onPointerMove={point}
      onPointerDown={point}
      {...leave}
      onKeyDown={keys}
      className={cn("relative touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gold/60", className)}
    >
      {width > 0 && height > 0 && (
        <svg width={width} height={height} className="absolute inset-0 block" aria-hidden>
          {paid < n && <path d={under(paid, n)} fill={color} fillOpacity="0.09" />}
          {paid > 0 && <path d={under(0, paid)} fill={color} fillOpacity="0.26" />}
          {at !== null && <rect x={x(at)} y={y(left[at])} width={x(at + 1) - x(at)} height={Math.max(0, y(0) - y(left[at]))} fill="#ffffff14" />}
          {paid < n && <path d={steps(paid, n)} fill="none" stroke={color} strokeOpacity="0.8" strokeWidth="2" strokeDasharray="4 5" strokeLinejoin="round" />}
          {paid > 0 && <path d={steps(0, paid)} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />}
          <circle cx={x(paid)} cy={y(left[paid])} r="5.5" fill="#f3d894" stroke="#141418" strokeWidth="2.5" />
        </svg>
      )}
      {at !== null && width > 0 && (
        <ChartCard box={box} at={{ x: (x(at) + x(at + 1)) / 2, y: y(left[at]) }} className="w-52">
          <CardBody
            title={f.monthLong(monthOf(parts[at].date))}
            total={f.amount(parts[at].amount)}
            note={
              <>
                <p>{t("plans.v.nth", { n: at + 1, count: n })}</p>
                <p>{t("plans.v.then", { amount: f.amount(left[at + 1]) })}</p>
              </>
            }
          />
        </ChartCard>
      )}
    </div>
  );
}
