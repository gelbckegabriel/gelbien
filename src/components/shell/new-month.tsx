"use client";

import { useEffect } from "react";
import { useUi } from "@/lib/ui-store";
import { hasUnsaved } from "@/lib/unsaved";
import { currentMonth } from "@/lib/utils";

/**
 * Goes on to the new month when it starts with the app open: one on a phone's home screen can be for days, and would go on
 * showing the month that's over as if it were this one. Only for someone who was on the current month, and not in the middle
 * of changing its plan (then it's the next time the app comes to the front).
 */
export function NewMonth() {
  useEffect(() => {
    let was = currentMonth();
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      clearTimeout(timer);
      const today = new Date();
      // a phone asleep at midnight is late for it: coming back to the front looks too
      timer = setTimeout(look, new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 0, 0, 1).getTime() - today.getTime());
      const now = currentMonth(today);
      if (now === was) return;
      const { month, setMonth } = useUi.getState();
      if (month === was) {
        if (hasUnsaved(true)) return;
        setMonth(now);
      }
      was = now;
    };
    const back = () => document.visibilityState === "visible" && look();
    look();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, []);
  return null;
}
