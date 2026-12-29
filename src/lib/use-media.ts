"use client";

import { useSyncExternalStore } from "react";

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Nothing to point with, or a phone's layout: what opens by pointing at it on a computer takes a tap (or a click) here */
export const useTaps = () => useMediaQuery("(max-width: 639px), (hover: none)");

/** true after the first client render — gate anything that reads localStorage-backed stores. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
}
