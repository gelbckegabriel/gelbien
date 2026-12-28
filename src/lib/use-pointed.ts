"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * What's pointed at on a chart (an index), or nothing. A mouse says it as it goes over it; a finger's stays once it's
 * lifted, until something else is touched or the page scrolls: a tap would only flash it.
 */
export function usePointed(box: RefObject<HTMLElement | null>) {
  const [at, setAt] = useState<number | null>(null);
  const on = at !== null;
  useEffect(() => {
    if (!on) return;
    const off = () => setAt(null);
    const elsewhere = (e: PointerEvent) => !box.current?.contains(e.target as Node) && off();
    window.addEventListener("scroll", off, { capture: true, passive: true });
    window.addEventListener("pointerdown", elsewhere, true);
    return () => {
      window.removeEventListener("scroll", off, true);
      window.removeEventListener("pointerdown", elsewhere, true);
    };
  }, [on, box]);
  return {
    at,
    setAt,
    leave: {
      onPointerLeave: (e: React.PointerEvent) => e.pointerType !== "touch" && setAt(null),
      onBlur: () => setAt(null),
    },
  };
}

/**
 * The same for a Recharts chart in this box, which keeps its own tooltip: a finger leaves it there, and it would stay at
 * that month however far the page is scrolled. Recharts only lets go when the mouse is said to have left.
 */
export function useLetGo<T extends HTMLElement>() {
  const box = useRef<T>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // how far down the screen it was when it was last pointed at
    let top = 0;
    const pointed = () => (top = el.getBoundingClientRect().top);
    const off = (e: Event) => {
      const chart = el.querySelector(".recharts-wrapper");
      if (!chart || chart.querySelector<HTMLElement>(".recharts-tooltip-wrapper")?.style.visibility !== "visible") return;
      // a month picked on it draws the page again, which the browser scrolls to keep the chart where it was
      const still = e.type === "pointerdown" ? chart.contains(e.target as Node) : Math.abs(el.getBoundingClientRect().top - top) < 8;
      if (!still) chart.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
    };
    el.addEventListener("pointerdown", pointed);
    el.addEventListener("pointermove", pointed);
    window.addEventListener("scroll", off, { capture: true, passive: true });
    window.addEventListener("pointerdown", off, true);
    return () => {
      el.removeEventListener("pointerdown", pointed);
      el.removeEventListener("pointermove", pointed);
      window.removeEventListener("scroll", off, true);
      window.removeEventListener("pointerdown", off, true);
    };
  }, []);
  return box;
}
