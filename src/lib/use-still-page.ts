"use client";

import { useLayoutEffect } from "react";

/**
 * Keeps the page where it is behind a form. To bring the field being typed in above its keyboard, an iPhone scrolls the
 * page under the form too, and leaves it there once the keyboard is gone: the form closed on a page that had moved.
 * `open`: while the form is there. As it starts to close, the page is back where it was, before it's seen again.
 */
export function useStillPage(open: boolean) {
  useLayoutEffect(() => {
    if (!open) return;
    const { scrollY: y } = window;
    const { pathname } = window.location;
    return () => {
      // another page has come by now: it has a place of its own (see template.tsx)
      if (window.location.pathname === pathname && window.scrollY !== y) window.scrollTo({ top: y, behavior: "instant" });
    };
  }, [open]);
}
