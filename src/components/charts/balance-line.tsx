"use client";

import { useI18n } from "@/lib/i18n";
import { usePointed } from "@/lib/use-pointed";
import { useSize } from "@/lib/use-size";
import { cn, daysBetween } from "@/lib/utils";
import { CardBody, PointCard } from "./chart-card";

/**
 * An account's balances, a dot for each check-in, where the one being typed (the last) goes; or, `settled`, what was had
 * month by month. Between the lowest and the highest, not from zero: it's how it moves that's looked at. Pointing at it
 * says each one.
 */
export function BalanceLine({
  points,
  color,
  written,
  settled,
  titled,
  ariaLabel,
  className,
}: {
  points: { date: string; balance: number }[];
  color: string;
  /** a balance in words */
  written: (n: number) => string;
  /** the last one is saved like the others */
  settled?: boolean;
  /** what a point is called, when it isn't by its day */
  titled?: (date: string) => string;
  ariaLabel: string;
  className?: string;
}) {
  const { f } = useI18n();
  const [box, { width, height }] = useSize<HTMLDivElement>();
  const { at, setAt, leave } = usePointed(box);
  const end = points.length - 1;
  const days = Math.max(1, daysBetween(points[0].date, points[end].date));
  const values = points.map((p) => p.balance);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  // room for the dots, and something under the lowest: it isn't zero
  const top = 10;
  const foot = height * 0.2;
  const x = (i: number) => 5 + (daysBetween(points[0].date, points[i].date) / days) * Math.max(1, width - 13);
  const y = (v: number) => top + (1 - (hi === lo ? 0.5 : (v - lo) / (hi - lo))) * Math.max(1, height - top - foot);
  const spots = points.map((p, i) => `${x(i).toFixed(1)} ${y(p.balance).toFixed(1)}`);
  // many check-ins in a year: their dots would run into each other
  const crowded = width / points.length < 14;

  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * width;
    setAt(points.reduce((near, _, i) => (Math.abs(x(i) - px) < Math.abs(x(near) - px) ? i : near), 0));
  };
  const keys = (e: React.KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    setAt((i) => Math.max(0, Math.min(end, (i ?? end + 1) + by)));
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
          <path d={`M${spots.join("L")}L${x(end)} ${height}L${x(0)} ${height}Z`} fill={color} fillOpacity="0.13" />
          {end > (settled ? 0 : 1) && <path d={`M${spots.slice(0, settled ? end + 1 : end).join("L")}`} fill="none" stroke={color} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />}
          {/* on its way: not saved yet */}
          {!settled && <path d={`M${spots[end - 1]}L${spots[end]}`} fill="none" stroke={color} strokeWidth="2.25" strokeDasharray="4 5" />}
          {!crowded && points.slice(0, end).map((p, i) => <circle key={p.date} cx={x(i)} cy={y(p.balance)} r="3" fill={color} />)}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={2} y2={height} stroke="#ffffff40" />}
          <circle cx={x(end)} cy={y(points[end].balance)} r="5" fill={settled ? color : "#f3d894"} stroke="#141418" strokeWidth="2" />
        </svg>
      )}
      {at !== null && at <= end && width > 0 && (
        <PointCard box={box} at={{ x: x(at), y: y(points[at].balance) }}>
          <CardBody title={(titled ?? f.date)(points[at].date)} total={written(points[at].balance)} />
        </PointCard>
      )}
    </div>
  );
}
