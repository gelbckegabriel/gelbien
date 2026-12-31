"use client";

import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import { useIntroDelay } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { isTurning } from "../shell/page-turn";
import { isSliding } from "../slide-over";

// Cards cascade onto every page, each rising into place. Each is drawn where it ends up, and the rise is laid
// over it (Web Animations, filling backwards): an entrance that gets cut short — the page hidden while it runs
// (pages stay alive behind others), the app sent to the background — ends early instead of leaving a card
// halfway, out of line with the ones beside it. Opacity and a transform: on the compositor, smooth on a phone.
const RISE = { from: "translateY(22px)", duration: 560, fade: 300, gap: 60, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" };

/** The cascade cards rise in: when it started, and the next card's place in it */
const Cascade = createContext<{ started: () => number; intro: number; next: () => number } | null>(null);

/**
 * Rises into place once, the first time it's on screen inside a Stagger: one after another as the page
 * arrives, at once for one that comes later (drawn once it's in reach). Never again when the page comes back.
 */
export function useRise<T extends HTMLElement>() {
  const cascade = useContext(Cascade);
  const ref = useRef<T>(null);
  const risen = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (risen.current || !cascade || !el) return;
    risen.current = true;
    // the other side of a coin is simply there: the sand does the arriving
    if (isSliding() || isTurning()) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const late = performance.now() - cascade.started() > 400;
    const delay = late ? 0 : cascade.intro + RISE.gap * (1 + Math.min(cascade.next(), 10));
    el.animate([{ transform: RISE.from }, { transform: "none" }], { duration: RISE.duration, delay, easing: RISE.easing, fill: "backwards" });
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: RISE.fade, delay, easing: "ease-out", fill: "backwards" });
  }, [cascade]);
  return ref;
}

export function Card({ className, children, ...props }: React.ComponentProps<"section">) {
  const ref = useRise<HTMLElement>();
  return (
    <section ref={ref} className={cn("card relative overflow-hidden p-5", className)} {...props}>
      {children}
    </section>
  );
}

/** A section of a page that rises in with its cards */
export function RiseSection(props: React.ComponentProps<"section">) {
  const ref = useRise<HTMLElement>();
  return <section ref={ref} {...props} />;
}

/**
 * A part of a page: its title, a few words about it, and a hairline running to the edge, with room above.
 * `aside` (a button, a legend) ends the line. Phones leave the note out, unless it says something the part
 * doesn't (`keepNote`): then it goes under the title, with `aside` at its end.
 */
export function Section({
  title,
  note,
  keepNote,
  aside,
  asideBelow,
  asideBeside,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"section">, "title"> & {
  title: string;
  note?: React.ReactNode;
  keepNote?: boolean;
  aside?: React.ReactNode;
  /** phones: under the note, for one too wide to sit beside it */ asideBelow?: boolean;
  /** phones: at the end of the title's own line, for one that fits there in every language */ asideBeside?: boolean;
}) {
  return (
    <section className={cn("mt-10 first:mt-0 sm:mt-12", className)} {...props}>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 sm:flex-nowrap">
        <h2 className="shrink-0 text-base font-semibold tracking-tight text-ink sm:text-[17px]">{title}</h2>
        {note && <p className={cn("min-w-0 text-[13px] text-ink-3 sm:shrink sm:truncate", keepNote ? "max-sm:order-2 max-sm:flex-1" : "hidden sm:block")}>{note}</p>}
        <span aria-hidden className="h-px min-w-6 flex-1 bg-gradient-to-r from-white/[0.14] to-transparent" />
        {/* phones: the note and what goes with it take a line of their own, whatever fits beside the title in each language */}
        {(keepNote || (aside && !asideBeside)) && <span aria-hidden className="w-full max-sm:order-1 sm:hidden" />}
        {aside && <div className={cn("shrink-0", !asideBeside && "max-sm:order-3", asideBelow ? "max-sm:w-full" : "max-sm:ml-auto")}>{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  snug,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  /** a short title: the action stays beside it on a phone */ snug?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-2", className)}>
      <div className={cn("min-w-0", snug ? "flex-[1_1_7rem]" : "flex-[1_1_12rem]")}>
        <h2 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[13px] text-ink-3">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/**
 * Cards 1 → 2 → 3 per row. Unlike a CSS grid, a row that isn't full stretches its cards to use the
 * whole width (two cards on a three-wide row get half each). Rows keep equal-height cards.
 */
export function FillGrid({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex flex-wrap gap-4 *:min-w-0 *:grow *:basis-full sm:*:basis-[calc(50%-0.5rem)] xl:*:basis-[calc((100%-2rem)/3)]", className)}>
      {children}
    </div>
  );
}

/** Page wrapper: the cards in it (anywhere inside) rise in one after another. */
export function Stagger({ className, children, ...props }: React.ComponentProps<"div">) {
  // the app's first screen holds its cards until the intro opens, then cascades in as it does
  const intro = useIntroDelay();
  const [cascade] = useState(() => {
    let at: number | null = null;
    let count = 0;
    // when the first card asked: the cascade's start
    return { started: () => (at ??= performance.now()), intro, next: () => count++ };
  });
  return (
    <Cascade.Provider value={cascade}>
      <div className={className} {...props}>
        {children}
      </div>
    </Cascade.Provider>
  );
}

export function PageHeader({ title, subtitle, action }: { title: React.ReactNode; subtitle?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-3">{subtitle}</p>}
      </div>
      {/* phones: two or more actions fill the width in tidy rows — the ones that fit share a row, one
          that doesn't (a long label, another language) takes its own — instead of wrapping unevenly */}
      {action && (
        <div className="flex flex-wrap items-center gap-2 max-sm:has-[>:nth-child(2)]:w-full max-sm:has-[>:nth-child(2)]:*:grow">
          {action}
        </div>
      )}
    </div>
  );
}
