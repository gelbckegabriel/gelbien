"use client";

import { motion } from "motion/react";
import { growX } from "@/lib/motion";
import { cn } from "@/lib/utils";

const mix = (color: string, share: number) => `color-mix(in srgb, ${color} ${share}%, transparent)`;

/** Bills still to come, in a colour: faint enough to read over */
export const stripes = (color: string) => `repeating-linear-gradient(135deg, ${mix(color, 19)} 0 5px, ${mix(color, 7)} 5px 11px)`;
/** The same on something small (an icon, a day) */
export const tightStripes = (color: string) => `repeating-linear-gradient(135deg, ${mix(color, 28)} 0 3px, ${mix(color, 10)} 3px 6px)`;
const fill = (color: string) => `linear-gradient(90deg, ${mix(color, 12)}, ${mix(color, 34)})`;

/**
 * The inside of every bar on the Budget page, all read the same way: colour for what's spent, stripes for the
 * bills still to come, and past the limit red, or mint when the month's extra money paid for it. The box it's in
 * is the whole limit (or everything used, when that's more); it needs `relative overflow-hidden`.
 */
export function Ink({
  color,
  limit,
  spent,
  bills = 0,
  covered,
  billColor = color,
  line = 3,
  delay = 0,
}: {
  color: string;
  limit: number;
  spent: number;
  bills?: number;
  /** extra money paid for what went over */ covered?: boolean;
  billColor?: string;
  /** how thick the line under it is */ line?: number;
  delay?: number;
}) {
  const gone = Math.max(0, spent);
  const all = Math.max(limit, gone + bills, 0.01);
  const at = (amount: number) => Math.max(0, Math.min(100, (amount / all) * 100));
  const solid = at(Math.min(gone, limit));
  const edge = at(limit);
  const striped = Math.min(edge - solid, at(bills));
  const part = "pointer-events-none absolute inset-y-0 transition-[left,width] duration-500 ease-out";
  // the parts after it come in once the colour has reached them
  const after = { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.3, delay: delay + (solid > 0 ? 0.3 : 0) } };
  return (
    <span aria-hidden className="contents">
      {solid > 0 && <motion.span className={cn(part, "left-0 origin-left")} style={{ width: `${solid}%`, background: fill(color), borderBottom: `${line}px solid ${color}` }} {...growX(delay)} />}
      {bills > 0 && striped > 0.05 && (
        <motion.span className={part} style={{ left: `${solid}%`, width: `${striped}%`, background: stripes(billColor), borderBottom: `${line}px solid ${mix(billColor, 60)}` }} {...after} />
      )}
      {gone + bills > limit + 0.004 && (
        <motion.span
          {...after}
          className={part}
          style={{
            left: `${edge}%`,
            width: `${100 - edge}%`,
            background: covered ? stripes("var(--color-extra)") : mix("var(--color-bad)", 30),
            borderBottom: `${line}px solid var(--color-${covered ? "extra" : "bad"})`,
          }}
        />
      )}
    </span>
  );
}
