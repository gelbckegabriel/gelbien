"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { NAV } from "@/components/shell/nav";
import { useGate } from "@/components/shell/page-gate";
import { leavePage, turnPage } from "@/components/shell/page-turn";
import { introRemaining } from "@/lib/motion";

// The order of the pages in each layout's navigation: phones' bottom bar (then the rest), the sidebar
const PHONE_ORDER = ["/dashboard", "/budget", "/expenses", "/goals", "/chat", "/config", "/profile", "/guide"];
const SIDEBAR_ORDER = NAV.map((n) => n.href);

// The page shown last, and how far down each page was when it was left
let previous: string | null = null;
const scrolledTo = new Map<string, number>();
// The page on screen and how far down it is: kept by its scroll events, and read once more the moment a
// link is clicked — before anything changes, so it's exact even if the last scroll event hasn't come yet.
let here: { y: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("click", () => here && (here.y = window.scrollY), { capture: true });
}

/** 1: the new page is further along the nav, -1: back, 0: neither (or the first page). */
function direction(from: string | null, to: string, computer: boolean) {
  const order = computer ? SIDEBAR_ORDER : PHONE_ORDER;
  const a = from ? order.findIndex((p) => from.startsWith(p)) : -1;
  const b = order.findIndex((p) => to.startsWith(p));
  return a < 0 || b < 0 || a === b ? 0 : b > a ? 1 : -1;
}

/**
 * Every page arrives through here. Next keeps recently visited pages alive in the background (hidden,
 * with their state — cacheComponents), so going back to a tab doesn't build it again; this runs both
 * when a page first mounts and each time it's shown again: back where you left it (or at the top the
 * first time), side by side with the one you came from (page-turn.ts), a third of a second — the page is there
 * and usable at once. The first one, with no page before it, rises in as the intro opens.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const { open } = useGate();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !open) return;
    const first = previous === null;
    const computer = window.matchMedia("(min-width: 1024px)").matches;
    // a link that asks for something (a filter) shows it from the top
    const y = window.location.search ? 0 : (scrolledTo.get(pathname) ?? 0);
    window.scrollTo(0, y);
    // Going back, Chrome puts the page where it was by something on it, which is a little off while that's still coming
    // in: put right as it does, before it's drawn (nobody scrolls that soon).
    const keep = () => window.scrollY !== y && window.scrollTo(0, y);
    if (!window.location.hash) {
      window.addEventListener("scroll", keep);
      window.setTimeout(() => window.removeEventListener("scroll", keep), 150);
    }
    if (!turnPage(el, direction(previous, pathname, computer), computer) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.animate([{ opacity: 0, transform: "translate(0px, 12px)" }, { opacity: 1, transform: "none" }], {
        duration: first ? 420 : 260,
        delay: first ? introRemaining() : 0,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "backwards",
      });
    }
    previous = pathname;
    // How far down it is, kept as it goes: once it's hidden the page is out of the layout, and the
    // window's own reading may already have been cut short to fit what's left.
    const mine = { y: window.scrollY };
    const top = el.offsetTop + ((el.offsetParent as HTMLElement | null)?.offsetTop ?? 0);
    here = mine;
    const onScroll = () => (mine.y = window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    // hidden (another page shown) or gone: remember where it was
    return () => {
      window.removeEventListener("scroll", onScroll);
      // it's still on the screen for a moment longer: React hides it right after this
      leavePage(el, { top, y: mine.y });
      scrolledTo.set(pathname, mine.y);
      if (here === mine) here = null;
    };
  }, [pathname, open]);

  return <div ref={ref}>{children}</div>;
}
