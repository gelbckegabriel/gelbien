"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/** What's pointed at goes once something else is touched, or the page scrolls */
function useRelease(box: RefObject<HTMLElement | null>, on: boolean, off: () => void) {
  const latest = useRef(off);
  useEffect(() => {
    latest.current = off;
  });
  useEffect(() => {
    if (!on) return;
    const go = () => latest.current();
    const elsewhere = (e: PointerEvent) => !box.current?.contains(e.target as Node) && go();
    window.addEventListener("scroll", go, { capture: true, passive: true });
    window.addEventListener("pointerdown", elsewhere, true);
    return () => {
      window.removeEventListener("scroll", go, true);
      window.removeEventListener("pointerdown", elsewhere, true);
    };
  }, [on, box]);
}

/**
 * What's pointed at on a chart (an index), or nothing. A mouse says it as it goes over it; a finger's stays once it's
 * lifted, until something else is touched or the page scrolls: a tap would only flash it.
 */
export function usePointed(box: RefObject<HTMLElement | null>) {
  const [at, setAt] = useState<number | null>(null);
  useRelease(box, at !== null, () => setAt(null));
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
 * The same for a chart made of elements (a day, a cell, a bar): each one says which it is with `over`, and `on` is the
 * one pointed at, with the middle of its top in the box, for a PointCard (of what's marked `data-top` in it, when the
 * element is roomier than what's drawn).
 */
export function useOver<K extends string | number>() {
  const box = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState<{ key: K; x: number; y: number } | null>(null);
  useRelease(box, on !== null, () => setOn(null));
  const over = (key: K) => {
    const show = (e: React.SyntheticEvent<HTMLElement>) => {
      const chart = box.current?.getBoundingClientRect();
      const r = (e.currentTarget.querySelector("[data-top]") ?? e.currentTarget).getBoundingClientRect();
      if (chart) setOn({ key, x: r.left - chart.left + r.width / 2, y: r.top - chart.top });
    };
    return {
      onPointerEnter: show,
      onPointerDown: show,
      onPointerLeave: (e: React.PointerEvent) => e.pointerType !== "touch" && setOn(null),
      onFocus: (e: React.FocusEvent<HTMLElement>) => e.currentTarget.matches(":focus-visible") && show(e),
      onBlur: () => setOn(null),
    };
  };
  return { box, on, over };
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
