"use client";

import { Gift, ShoppingBag, type LucideIcon } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { BRAND, MARK } from "@/lib/brand";
import { useI18n } from "@/lib/i18n";
import { clamp, cn } from "@/lib/utils";
import { slideOver } from "./slide-over";

export type EntryKind = "expense" | "in";

/** The second face of a coin that isn't about money in (that one is mint) */
export const LILAC = "#aab4ff";

export interface CoinSide<T extends string> {
  value: T;
  label: string;
  icon: LucideIcon;
  color: string;
}

/** An expense or money in: gold, or mint. */
export function EntrySwitch({ value, onChange }: { value: EntryKind; onChange: (v: EntryKind) => void }) {
  const { t } = useI18n();
  return (
    <CoinSwitch
      label={t("in.tab.label")}
      value={value}
      onChange={onChange}
      sides={[
        { value: "expense", label: t("in.tab.expense"), icon: ShoppingBag, color: BRAND.gold },
        { value: "in", label: t("in.tab.in"), icon: Gift, color: "#7ff5e0" },
      ]}
    />
  );
}

/**
 * Which of two things is being entered, at the top of its form: Gelbien's coin between the two sides.
 * Picking the other one tosses it, and it lands on its other face, as what's under it slides over to that side
 * (slideOver; what else changes the side calls it too). It follows `value` however that changes:
 * tapped here, or turned by the page itself (after saving, from a link).
 */
export function CoinSwitch<T extends string>({ sides, value, onChange, label }: { sides: [CoinSide<T>, CoinSide<T>]; value: T; onChange: (v: T) => void; label: string }) {
  const reduce = useReducedMotion();
  const coin = useRef<HTMLSpanElement>(null);
  const [first, second] = sides;
  // always turning the same way: a turn and a half each time, which shows the other face
  const [angle, setAngle] = useState(value === second.value ? 180 : 0);
  // the side it's turned to: a new value turns it, wherever that came from
  const [turnedTo, setTurnedTo] = useState(value);
  if (turnedTo !== value) {
    setTurnedTo(value);
    setAngle((a) => a + (reduce ? 180 : 540));
  }
  // …and tosses it up as it turns: only for a new value (not when it first shows, or when the page comes back)
  const tossedFor = useRef(value);
  useEffect(() => {
    if (tossedFor.current === value) return;
    tossedFor.current = value;
    const el = coin.current;
    if (reduce || !el) return;
    // at the top of a form there's little over it: no higher than the window's edge, which would cut it
    const over = el.getBoundingClientRect().top - Math.max(0, el.closest('[role="dialog"]')?.getBoundingClientRect().top ?? 0);
    const up = clamp(over - 6, 0, 20);
    el.animate([{ transform: "translateY(0)" }, { transform: `translateY(${-up}px) scale(1.12)`, offset: 0.42 }, { transform: "translateY(2px)", offset: 0.86 }, { transform: "translateY(0)" }], {
      duration: 620,
      easing: "cubic-bezier(0.33, 0, 0.3, 1)",
    });
  }, [value, reduce]);

  const pick = (v: T) => {
    if (v !== value) slideOver(() => onChange(v), v === second.value ? 1 : -1, coin.current);
  };

  const side = ({ value: v, label, color }: CoinSide<T>) => (
    <button
      type="button"
      role="radio"
      aria-checked={v === value}
      onClick={() => pick(v)}
      className={cn(
        "relative h-full min-w-0 rounded-full text-center text-[15px] font-medium outline-none transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-gold/60 max-[379px]:text-sm max-[339px]:text-[11.5px] sm:text-base",
        // its word in the middle of what's seen of it: the coin is over its inner end
        v === first.value ? "pl-2.5 pr-8 max-[339px]:pl-1.5" : "pl-8 pr-2.5 max-[339px]:pr-1.5",
        v === value ? "text-ink" : "text-ink-3 hover:text-ink-2",
      )}
    >
      {/* the coin's light on the side it's turned to */}
      <span
        aria-hidden
        className={cn("absolute inset-0 transition-opacity duration-300", v === first.value ? "rounded-l-full" : "rounded-r-full", v !== value && "opacity-0")}
        style={{ background: `linear-gradient(${v === first.value ? 270 : 90}deg, color-mix(in srgb, ${color} 24%, transparent), transparent 82%)` }}
      />
      <span className="relative block truncate">{label}</span>
    </button>
  );

  return (
    // two halves of the same track with the coin in the middle: balanced however long the words are
    <div role="radiogroup" aria-label={label} className="relative mx-auto grid h-[58px] w-full max-w-[300px] grid-cols-2 items-center">
      <span aria-hidden className="absolute inset-x-0 h-11 rounded-full bg-white/[0.035] shadow-[inset_0_0_0_1px_#ffffff14]" />
      <span className="contents *:h-11">
        {side(first)}
        {side(second)}
      </span>
      {/* the coin itself can be tapped too; the two sides already say it to a keyboard or screen reader */}
      <span ref={coin} aria-hidden onClick={() => pick(value === second.value ? first.value : second.value)} className="absolute left-[calc(50%-29px)] top-0 z-10 block h-[58px] w-[58px] cursor-pointer [perspective:480px]">
        <span className="block h-full w-full transition-transform duration-[620ms] ease-[cubic-bezier(0.3,0.1,0.2,1)] [transform-style:preserve-3d] motion-reduce:transition-none" style={{ transform: `rotateY(${angle}deg)` }}>
          <Face color={first.color} icon={first.icon} up={value === first.value} />
          <Face color={second.color} icon={second.icon} up={value === second.value} back />
        </span>
      </span>
    </div>
  );
}

function Face({ color, icon: Icon, up, back }: { color: string; icon: LucideIcon; /** the side that's showing once it has landed */ up: boolean; back?: boolean }) {
  return (
    <span
      className={cn(
        "absolute inset-0 grid place-items-center [backface-visibility:hidden]",
        // Once it has landed only the right side is there, so a browser that draws both sides of a flat
        // element can't show the wrong one.
        !up && "opacity-0 transition-opacity delay-[560ms] duration-0 motion-reduce:delay-0",
      )}
      style={back ? { transform: "rotateY(180deg)" } : undefined}
    >
      <svg viewBox="11 11 42 42" className="col-start-1 row-start-1 h-full w-full">
        <polygon points={MARK.coin} fill={color} stroke={color} strokeWidth="2" strokeLinejoin="round" />
        <polygon points={MARK.rim} fill="none" stroke={BRAND.ink} strokeOpacity="0.3" strokeWidth="1" />
      </svg>
      <Icon className="col-start-1 row-start-1 h-[22px] w-[22px]" style={{ color: BRAND.ink }} strokeWidth={2.2} />
    </span>
  );
}
