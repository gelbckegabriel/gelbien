"use client";

import { AnimatePresence, motion, type Variants } from "motion/react";
import { useRef, useState } from "react";
import { FOLD_AWAY, REVEAL } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * A section that opens and closes in place (REVEAL), pushing what's under it along smoothly. In a
 * space-y list pass that space as `gap` (a padding class, e.g. "pb-5"): it opens with the section
 * instead of appearing all at once (the list's own margin is taken off).
 */
export function Collapse({ show, ...props }: { show: boolean } & FoldProps) {
  return <AnimatePresence initial={false}>{show && <Fold key="fold" {...props} />}</AnimatePresence>;
}

interface FoldProps {
  children: React.ReactNode;
  gap?: string;
  className?: string;
  role?: string;
  /** it takes the place of one closing (a swap): opens at the same pace, so the height between them moves as one */
  swap?: boolean;
  /** once it has fully opened */
  onOpened?: () => void;
}

/**
 * What `Collapse` opens and closes, for a list whose rows come and go: put them in an `AnimatePresence`
 * (initial={false}), one `Fold` each with its own key.
 *
 * It closes from the height it has, in pixels. From "auto", motion would shut it for a moment to measure
 * it, and a scroll box it was making scroll (a form in a `Sheet`) would stop scrolling for that moment and
 * jump to its top. This way the box follows it up smoothly. (motion keeps the page's own scroll, not a box's.)
 */
export function Fold({ children, gap, className, role, swap, onOpened }: FoldProps) {
  const box = useRef<HTMLDivElement>(null);
  // named apart from the popups' own states: labels pass down to motion children inside
  const [variants] = useState<Variants>(() => ({
    foldShut: { height: 0, opacity: 0 },
    foldOpen: { height: "auto", opacity: 1, transition: swap ? FOLD_AWAY : REVEAL },
    // read as it starts closing
    foldGone: () => ({ height: [box.current?.offsetHeight ?? 0, 0], opacity: 0, transition: FOLD_AWAY }),
  }));
  return (
    <motion.div
      ref={box}
      role={role}
      variants={variants}
      initial="foldShut"
      animate="foldOpen"
      exit="foldGone"
      onAnimationComplete={(to) => to === "foldOpen" && onOpened?.()}
      className={cn("overflow-hidden", gap && "mb-0", className)}
    >
      {gap ? <div className={gap}>{children}</div> : children}
    </motion.div>
  );
}
