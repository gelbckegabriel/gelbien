"use client";

import { motion, useReducedMotion } from "motion/react";
import type { CSSProperties, ReactNode } from "react";
import { SWEEP } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { isSliding } from "../slide-over";

/**
 * What fills a bar, uncovered in one go from its left edge to its end: however many colours it has, the next
 * one starts where the last one stops, at the same pace. The box slides in from the left while what's in it
 * slides back by as much, so the colours stay where they are and only the edge moves (transforms alone, on the
 * compositor). Give the box the width of everything that's filled, so the edge slows down as it gets there.
 */
export function Sweep({
  delay = 0,
  className,
  contentClassName,
  style,
  children,
}: {
  delay?: number;
  /** the box: its width, and the shape of the moving edge */ className?: string;
  /** around the colours, as big as the box */ contentClassName?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  const slide = (from: string) => ({
    // (the other side of a coin is simply there: the sand does the arriving)
    initial: reduce || isSliding() ? (false as const) : { transform: `translateX(${from})` },
    animate: { transform: "translateX(0%)" },
    transition: { ...SWEEP, delay },
  });
  return (
    <motion.span className={cn("block overflow-hidden", className)} style={style} {...slide("-100%")}>
      <motion.span className={cn("block h-full", contentClassName)} {...slide("100%")}>
        {children}
      </motion.span>
    </motion.span>
  );
}
