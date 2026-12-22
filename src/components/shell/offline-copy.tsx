"use client";

import { useEffect } from "react";

/** Has the browser keep the app itself, so it opens without a signal (public/sw.js). Not in development: it would serve old code. */
export function OfflineCopy() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const keep = async () => {
      try {
        await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
        const { active } = await navigator.serviceWorker.ready;
        // what this page has loaded so far, code that only comes when it's needed included
        const files = performance
          .getEntriesByType("resource")
          .map((r) => new URL(r.name))
          .filter((u) => u.origin === location.origin && u.pathname.startsWith("/_next/static/"))
          .map((u) => u.pathname);
        active?.postMessage({ type: "keep", files: [...new Set(files)] });
      } catch {
        /* blocked (a private window, say): it works as before, with a signal */
      }
    };
    // well after the page has settled: this is for next time
    const id = setTimeout(() => void keep(), 4000);
    return () => clearTimeout(id);
  }, []);
  return null;
}
