import { copyOf } from "@/lib/copy-of";
import { painted } from "@/lib/motion";
import { trim } from "../slide-over";

/**
 * One page making way for another, side by side in the order of their tabs: on phones the one that leaves slides out as
 * the new one slides in, on computers they pass a little up or down, like the sidebar. What leaves is a copy of what was
 * seen of it, taken as it's hidden, so nothing waits for it: the new page is already there, and can be used. Transforms
 * and opacity only. Another tab tapped meanwhile ends it.
 */
const PHONE = { time: 340, apart: 16, ease: "cubic-bezier(0.32, 0.72, 0, 1)" };
/** The old one is all but gone before the new one shows: together, their words would run into each other */
const COMPUTER = { by: 56, out: 120, wait: 90, in: 250 };

interface Leaving {
  page: HTMLElement;
  copy: HTMLElement;
  settle: () => void;
  /** where it was on the screen */
  at: { left: number; top: number; width: number };
  /** what sticks as the page scrolls, and how far down the screen it was */
  stuck: { el: HTMLElement; top: number }[];
}
let leaving: Leaving | null = null;
let stop: (() => void) | null = null;
/** A page is on its way in: what's on it comes with it, not one after another by itself */
export const isTurning = () => leaving !== null || stop !== null;

/** The page that's about to be hidden, as it's seen: `top` is where it starts on the page, `y` how far down that was scrolled */
export function leavePage(page: HTMLElement, { top: start, y }: { top: number; y: number }) {
  leaving = null;
  const r = page.getBoundingClientRect();
  if (!r.height || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // the next page may be in the layout already: where this one was is where it had been alone
  const top = start - y;
  const { copy, settle } = copyOf(page);
  const twins = (selector: string) => {
    const copies = copy.querySelectorAll<HTMLElement>(selector);
    return [...page.querySelectorAll<HTMLElement>(selector)].map((el, i) => ({ el: copies[i], box: el.getBoundingClientRect() }));
  };
  const stuck = twins(".sticky").map(({ el, box }) => ({ el, top: box.top - r.top + top }));
  // what floats over it goes with it
  for (const { el, box } of twins(".fixed")) Object.assign(el.style, { position: "absolute", inset: "auto", left: `${box.left - r.left}px`, top: `${box.top - top}px`, width: `${box.width}px`, margin: "0" });
  trim(page, copy, r.top - top + window.innerHeight);
  const mine = (leaving = { page, copy, settle, at: { left: r.left, top, width: r.width }, stuck });
  // nothing came in its place here (signed out, say)
  void painted().then(() => leaving === mine && (leaving = null));
}

/** Brings `page` in from the side its tab is on (`dir`: 1 further along, -1 back, 0 neither). False when no page was there before. */
export function turnPage(page: HTMLElement, dir: -1 | 0 | 1, computer: boolean) {
  const old = leaving;
  leaving = null;
  // making way for itself: only React running a page's effects twice as it arrives (in development)
  if (old?.page === page) return stop !== null;
  stop?.();
  if (!old) return false;

  // held still over the page, wherever that one is scrolled to
  const box = document.createElement("div");
  box.className = "page-leaving";
  box.ariaHidden = "true";
  box.append(old.copy);
  Object.assign(old.copy.style, { position: "absolute", left: `${old.at.left}px`, top: `${old.at.top}px`, width: `${old.at.width}px`, margin: "0" });
  page.after(box);
  old.settle();
  for (const { el, top } of old.stuck) if (el.isConnected) el.style.translate = `0 ${top - el.getBoundingClientRect().top}px`;
  // a page beside the screen would make it wider, and phones would zoom out to fit it
  const main = page.closest<HTMLElement>("main");
  if (main) main.style.overflowX = "clip";

  const side = dir || 1;
  const playing: Animation[] = [];
  const play = (el: Element, frames: Keyframe[], duration: number, delay: number, easing: string) => playing.push(el.animate(frames, { duration, delay, easing, fill: "both" }));
  if (computer) {
    const by = side * COMPUTER.by;
    play(old.copy, [{ transform: "none", opacity: 1 }, { transform: `translateY(${-by}px)`, opacity: 0 }], COMPUTER.out, 0, "cubic-bezier(0.4, 0, 1, 1)");
    play(page, [{ transform: `translateY(${by}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], COMPUTER.in, COMPUTER.wait, PHONE.ease);
  } else {
    const by = side * (document.documentElement.clientWidth + PHONE.apart);
    play(old.copy, [{ transform: "none" }, { transform: `translateX(${-by}px)` }], PHONE.time, 0, PHONE.ease);
    play(page, [{ transform: `translateX(${by}px)` }, { transform: "none" }], PHONE.time, 0, PHONE.ease);
  }

  const end = () => {
    if (stop !== end) return;
    stop = null;
    box.remove();
    for (const a of playing) a.cancel();
    if (main) main.style.overflowX = "";
  };
  stop = end;
  // held at its start until the new page has been drawn: Safari's clock runs while it's busy with that
  for (const a of playing) a.pause();
  void painted().then(() => stop === end && playing.forEach((a) => a.play()));
  void Promise.allSettled(playing.map((a) => a.finished)).then(end);
  return true;
}
