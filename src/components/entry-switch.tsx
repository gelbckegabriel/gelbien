"use client";

import { Gift, ShoppingBag, type LucideIcon } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useRef, useState } from "react";
import { BRAND, MARK } from "@/lib/brand";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type EntryKind = "expense" | "in";

/**
 * What's being entered, at the top of the add sheet: Gelbien's coin between the two sides. Picking the
 * other one tosses it, and it lands on its other face: gold for an expense, mint for money in.
 */
export function EntrySwitch({ value, onChange }: { value: EntryKind; onChange: (v: EntryKind) => void }) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const coin = useRef<HTMLSpanElement>(null);
  // always turning the same way: a turn and a half each time, which shows the other face
  const [angle, setAngle] = useState(value === "in" ? 180 : 0);

  const pick = (v: EntryKind) => {
    if (v === value) return;
    setAngle((a) => a + (reduce ? 180 : 540));
    if (!reduce)
      coin.current?.animate([{ transform: "translateY(0)" }, { transform: "translateY(-20px) scale(1.12)", offset: 0.42 }, { transform: "translateY(2px)", offset: 0.86 }, { transform: "translateY(0)" }], {
        duration: 620,
        easing: "cubic-bezier(0.33, 0, 0.3, 1)",
      });
    onChange(v);
  };

  const side = (v: EntryKind) => {
    const active = v === value;
    const left = v === "expense";
    return (
      <button
        type="button"
        role="radio"
        aria-checked={active}
        onClick={() => pick(v)}
        className={cn("group relative flex h-[5.25rem] min-w-0 flex-1 flex-col justify-center rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-gold/60", left ? "items-end pl-2 pr-[3.1rem] text-right" : "items-start pl-[3.1rem] pr-2 text-left")}
      >
        <span className={cn("relative max-w-full truncate text-[15px] font-semibold transition-colors duration-300", active ? "text-ink" : "text-ink-3 group-hover:text-ink-2")}>{t(`in.tab.${v}`)}</span>
        <span className={cn("relative max-w-full truncate text-xs transition-colors duration-300", active ? (left ? "text-gold" : "text-extra") : "text-ink-3")}>{t(left ? "in.tab.expenseSub" : "in.tab.inSub")}</span>
      </button>
    );
  };

  return (
    <div role="radiogroup" aria-label={t("in.tab.label")} className="relative flex overflow-hidden rounded-2xl border border-line bg-surface-2/60">
      {/* the picked side is lit in its coin's colour, fading out past the coin */}
      <span aria-hidden className={cn("absolute inset-0 bg-linear-to-r from-gold/20 to-transparent to-65% transition-opacity duration-500", value === "in" && "opacity-0")} />
      <span aria-hidden className={cn("absolute inset-0 bg-linear-to-l from-extra/[0.17] to-transparent to-65% transition-opacity duration-500", value !== "in" && "opacity-0")} />
      {side("expense")}
      {side("in")}
      {/* the coin itself can be tapped too; the two sides already say it to a keyboard or screen reader */}
      <span
        ref={coin}
        aria-hidden
        onClick={() => pick(value === "in" ? "expense" : "in")}
        className="absolute left-1/2 top-1/2 -ml-8 -mt-8 block h-16 w-16 cursor-pointer [perspective:480px]"
      >
        <span className="block h-full w-full transition-transform duration-[620ms] ease-[cubic-bezier(0.3,0.1,0.2,1)] [transform-style:preserve-3d] motion-reduce:transition-none" style={{ transform: `rotateY(${angle}deg)` }}>
          <Face color={BRAND.gold} icon={ShoppingBag} />
          <Face color="#7ff5e0" icon={Gift} back />
        </span>
      </span>
    </div>
  );
}

function Face({ color, icon: Icon, back }: { color: string; icon: LucideIcon; back?: boolean }) {
  return (
    <span className="absolute inset-0 grid place-items-center [backface-visibility:hidden]" style={back ? { transform: "rotateY(180deg)" } : undefined}>
      <svg viewBox="11 11 42 42" className="col-start-1 row-start-1 h-full w-full">
        <polygon points={MARK.coin} fill={color} stroke={color} strokeWidth="2" strokeLinejoin="round" />
        <polygon points={MARK.rim} fill="none" stroke={BRAND.ink} strokeOpacity="0.3" strokeWidth="1" />
      </svg>
      <Icon className="col-start-1 row-start-1 h-6 w-6" style={{ color: BRAND.ink }} strokeWidth={2.2} />
    </span>
  );
}
