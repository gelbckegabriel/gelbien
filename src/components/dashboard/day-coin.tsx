"use client";

import { animate, useReducedMotion } from "motion/react";
import { useId, useLayoutEffect, useRef } from "react";
import { MARK } from "@/lib/brand";
import { clearOf, type DayCoin } from "@/lib/day-coin";
import { useI18n } from "@/lib/i18n";
import { EASE_OUT } from "@/lib/motion";
import { clamp, cn, round2 } from "@/lib/utils";
import type { CardBodyProps } from "../charts/chart-card";
import { Explained } from "../explained";
import { isTurning } from "../shell/page-turn";
import { isSliding } from "../slide-over";
import { Card } from "../ui/card";
import { moneyTextWidth } from "../ui/misc";

// on the mark's own grid (lib/brand.ts): the coin goes from 13 to 50
const TOP = 13;
const DEEP = 37.4;
/** over its edge: nothing gone yet */
const FULL = 8;
/** The surface of what's left: a slow wave */
const surface = (y: number) => `M8 ${y}C16 ${y - 1.5} 24 ${y - 1.5} 32 ${y}S48 ${y + 1.5} 56 ${y}`;
const under = (y: number) => `${surface(y)}V60H8Z`;
const over = (y: number) => `${surface(y)}V4H8Z`;
// where the amount is, and the words under it: the surface settles clear of them, or neither could be read
const AMOUNT = [{ from: 26.4, to: 37.4 }];
const AMOUNT_AND_WORDS = [
  { from: 24.8, to: 35.3 },
  { from: 35.3, to: 41.2 },
];

/** What the coin says when it's pointed at, or tapped */
function useCoinCard(coin: DayCoin, days: number): { label: string; card: CardBodyProps } {
  const { t, f } = useI18n();
  const bad = coin.left < 0;
  return {
    label: `${f.money(Math.abs(coin.left))} ${t(bad ? "dash.coin.over" : "dash.coin.left")}`,
    card: {
      title: t("dash.coin.title"),
      total: f.amount(coin.left),
      rows: [
        { label: t("dash.coin.full"), value: f.amount(coin.full) },
        { label: t("dash.coin.spent"), value: f.amount(coin.spent) },
      ],
      note: coin.full > 0 ? t("dash.coin.note") : t("dash.hero.hold", { days }),
    },
  };
}

/** Gelbien's coin, as full as what's left of the day, with that in its middle: it empties as the day's expenses are logged, and it's red once more than that was spent. */
function Coin({ coin, size, words }: { coin: DayCoin; size: number; /** says what the amount is, under it */ words?: boolean }) {
  const { t, f } = useI18n();
  const reduce = useReducedMotion();
  const id = useId().replace(/[^\w-]/g, "");
  const part = coin.full > 0 ? clamp(coin.left / coin.full, 0, 1) : 0;
  const level = part > 0.985 ? FULL : clearOf(TOP + (1 - part) * DEEP, words ? AMOUNT_AND_WORDS : AMOUNT);
  // red with nothing for today, too
  const bad = coin.left < 0 || coin.full <= 0;
  const gold = useRef<SVGPathElement>(null);
  const dark = useRef<SVGPathElement>(null);
  const at = useRef<number | null>(null);
  useLayoutEffect(() => {
    const draw = (y: number) => {
      at.current = y;
      gold.current?.setAttribute("d", under(y));
      dark.current?.setAttribute("d", over(y));
    };
    // full as the page arrives, it empties to where the day is; then from where it was with each expense
    const from = at.current ?? FULL;
    if (reduce || isSliding() || isTurning() || from === level) return draw(level);
    const arriving = at.current === null;
    draw(from);
    const pour = animate(from, level, { duration: 0.9, delay: arriving ? 0.3 : 0, ease: EASE_OUT, onUpdate: draw });
    return () => pour.stop();
  }, [level, reduce]);

  const amount = f.money(Math.abs(coin.left));
  const cents = /^(.*?)([.,]\d{2})(\D*)$/.exec(amount);
  const fontSize = round2(Math.min(10, 28.5 / moneyTextWidth(amount)));
  const said = t(coin.left < 0 ? "dash.coin.over" : "dash.coin.left");
  const text = (ink: string, soft: string) => (
    <>
      <text x="32" y={words ? 33.8 : 35.5} textAnchor="middle" fontSize={fontSize} fontWeight="600" letterSpacing="-0.35" fill={ink}>
        {cents ? cents[1] : amount}
        {cents && <tspan fontSize={round2(fontSize * 0.6)}>{cents[2]}</tspan>}
        {cents?.[3]}
      </text>
      {words && (
        <text x="32" y="39.3" textAnchor="middle" fontSize={round2(Math.min(3.6, 50 / said.length))} fontWeight="500" fill={soft}>
          {said}
        </text>
      )}
    </>
  );
  return (
    <svg viewBox="12.4 12.4 39.2 38.6" width={size} height={size} className="block shrink-0 overflow-visible tabular-nums" aria-hidden>
      <defs>
        <linearGradient id={`${id}-gold`} x1=".25" y1="0" x2=".75" y2="1">
          <stop offset="0" stopColor="#f0d38f" />
          <stop offset=".5" stopColor="#dcb863" />
          <stop offset="1" stopColor="#c39a48" />
        </linearGradient>
        <clipPath id={`${id}-in`}>
          <path ref={gold} d={under(level)} />
        </clipPath>
        <clipPath id={`${id}-out`}>
          <path ref={dark} d={over(level)} />
        </clipPath>
      </defs>
      {/* what's gone: only the coin's outline. The amount is on both, in ink that reads on each */}
      <g clipPath={`url(#${id}-out)`}>
        <polygon points={MARK.coin} fill={bad ? "#251416" : "#1a1710"} stroke={bad ? "#b84a50" : "#7d6531"} strokeWidth="1.3" strokeLinejoin="round" />
        {text(bad ? "var(--color-bad)" : "var(--color-gold-bright)", bad ? "#d98a8a" : "#b9a980")}
      </g>
      <g clipPath={`url(#${id}-in)`}>
        <polygon points={MARK.coin} fill={`url(#${id}-gold)`} stroke="#dcb863" strokeWidth="1.3" strokeLinejoin="round" />
        <polygon points={MARK.rim} fill="none" stroke="#131316" strokeOpacity=".18" strokeWidth=".7" transform="translate(32 32.3) scale(1.04) translate(-32 -32.3)" />
        {text("#1b1406", "#54431a")}
      </g>
    </svg>
  );
}

/** Phones: in the first card, where the month's ring is in any other month */
export function HeroCoin({ coin, days }: { coin: DayCoin; days: number }) {
  return (
    <Explained {...useCoinCard(coin, days)} className="-ml-[3px] shrink-0 rounded-full">
      <Coin coin={coin} size={116} words />
    </Explained>
  );
}

/** Computers: one of the tiles under the first card */
export function CoinTile({ coin, days, className }: { coin: DayCoin; days: number; className?: string }) {
  const { t, f } = useI18n();
  return (
    // the tiles share their rows (StatTile): this one takes all three of them
    <Card className={cn("row-span-3 grid grid-rows-subgrid p-4", className)}>
      <div className="row-span-3 grid min-w-0 items-center @container">
        <Explained {...useCoinCard(coin, days)} className="flex w-full items-center justify-between gap-2 rounded-xl text-left @max-[11.5rem]:flex-col @max-[11.5rem]:justify-center">
          <span className="flex min-w-0 flex-col justify-between self-stretch text-xs text-ink-3 @max-[11.5rem]:self-center">
            <span className="block font-medium first-letter:uppercase">{t(coin.left < 0 ? "dash.coin.over" : "dash.coin.title")}</span>
            <span className="@max-[11.5rem]:hidden">
              {t("dash.coin.spent")}
              <span className="mt-0.5 block tabular-nums text-ink-2">{f.amount(coin.spent)}</span>
            </span>
          </span>
          <Coin coin={coin} size={92} />
        </Explained>
      </div>
    </Card>
  );
}
