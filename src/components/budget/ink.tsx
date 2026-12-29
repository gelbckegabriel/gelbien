"use client";

import { clamp } from "@/lib/utils";
import { Sweep } from "../ui/sweep";

const mix = (color: string, share: number) => `color-mix(in srgb, ${color} ${share}%, transparent)`;

/** Bills still to come, in a colour: faint enough to read over */
export const stripes = (color: string) => `repeating-linear-gradient(135deg, ${mix(color, 19)} 0 5px, ${mix(color, 7)} 5px 11px)`;
/** The same on something small (an icon, a day) */
export const tightStripes = (color: string) => `repeating-linear-gradient(135deg, ${mix(color, 28)} 0 3px, ${mix(color, 10)} 3px 6px)`;
/** what extra money paid for: spent, so never striped */
const MINT = `linear-gradient(90deg, ${mix("var(--color-extra)", 24)}, ${mix("var(--color-extra)", 38)})`;
const fill = (color: string) => `linear-gradient(90deg, ${mix(color, 12)}, ${mix(color, 34)})`;

/**
 * The inside of every bar on the Budget page, all read the same way: colour for what's spent, stripes for the
 * bills still to come, and past the limit red, or mint when the month's extra money paid for it. On the whole month's
 * (`extra`) what extra money paid for is mint too, at the end of what's spent. The box it's in
 * is the whole limit (or everything used, when that's more); it needs `relative overflow-hidden`.
 */
export function Ink({
  color,
  limit,
  spent,
  bills = 0,
  extra = 0,
  covered,
  billColor = color,
  line = 3,
  delay = 0,
}: {
  color: string;
  limit: number;
  spent: number;
  bills?: number;
  /** of what was spent, what extra money paid for */ extra?: number;
  /** extra money paid for what went over */ covered?: boolean;
  billColor?: string;
  /** how thick the line under it is */ line?: number;
  delay?: number;
}) {
  const gone = Math.max(0, spent);
  const all = Math.max(limit, gone + bills, 0.01);
  const at = (amount: number) => clamp((amount / all) * 100, 0, 100);
  const solid = at(Math.min(gone, limit));
  const own = at(Math.max(0, Math.min(gone, limit) - extra));
  const edge = at(limit);
  const striped = Math.min(edge - solid, at(bills));
  const past = gone + bills > limit + 0.004;
  // one sweep over all of it, as wide as what's used: the parts are placed inside that
  const reach = past ? 100 : solid + striped;
  if (!(reach > 0)) return null;
  const of = (share: number) => `${(share / reach) * 100}%`;
  const part = "absolute inset-y-0 transition-[left,width] duration-500 ease-out";
  // all of them are always there, if only with no width: one that's needed later grows out of the one before it
  return (
    <span aria-hidden className="contents">
      <Sweep delay={delay} className="pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-500 ease-out" contentClassName="relative" style={{ width: `${reach}%` }}>
        <span className={part} style={{ left: 0, width: of(own), background: fill(color), borderBottom: `${line}px solid ${color}` }} />
        <span className={part} style={{ left: of(own), width: of(solid - own), background: MINT, borderBottom: `${line}px solid var(--color-extra)` }} />
        <span className={part} style={{ left: of(solid), width: of(striped), background: stripes(billColor), borderBottom: `${line}px solid ${mix(billColor, 60)}` }} />
        <span
          className={part}
          style={{
            left: of(past ? edge : reach),
            width: of(past ? 100 - edge : 0),
            background: covered ? MINT : mix("var(--color-bad)", 30),
            borderBottom: `${line}px solid var(--color-${covered ? "extra" : "bad"})`,
          }}
        />
      </Sweep>
    </span>
  );
}
