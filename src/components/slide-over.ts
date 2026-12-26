import { flushSync } from "react-dom";
import { copyOf } from "@/lib/copy-of";
import { painted } from "@/lib/motion";

// In ms. The side that's leaving is all but gone before the other one shows: together, their texts would run into each other.
const SLIDE = { out: 110, wait: 85, in: 220, ease: "cubic-bezier(0.22, 1, 0.36, 1)" };
/** A ticket's paper: how long its foot takes to where the other side ends, and the colour along its edge */
const PAPER = { foot: 260, edge: 320, even: "cubic-bezier(0.4, 0, 0.2, 1)" };

let finish: (() => void) | null = null;
let drawing = false;
/** One side (or month) is making way for the other right now: what's drawn is simply there, no entrance of its own (useRise) */
export const isSliding = () => finish !== null || drawing;

const seen = (el: HTMLElement) => el.getClientRects().length > 0;

interface Place {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where the ticket in `side` is, in the box that `side` is placed in */
function placeOf(side: HTMLElement, ticket: HTMLElement, scrolled: number): Place {
  const a = side.getBoundingClientRect();
  const b = ticket.getBoundingClientRect();
  return { left: side.offsetLeft + b.left - a.left, top: side.offsetTop - scrolled + b.top - a.top, width: ticket.offsetWidth, height: ticket.offsetHeight };
}

const box = (className: string, style: Partial<CSSStyleDeclaration>, ...children: Node[]) => {
  const el = document.createElement("div");
  el.className = className;
  el.ariaHidden = "true";
  Object.assign(el.style, style);
  el.append(...children);
  return el;
};
const px = (n: number) => `${n}px`;

/** Lays the ticket's bare paper under both sides, and moves its foot from where one ends to where the other does. */
function paperUnder(side: HTMLElement, was: Place, teeth: boolean) {
  const sheet = box(teeth ? "paper-sheet paper-sheet--teeth" : "paper-sheet", { height: px(was.height) });
  const paper = box("paper", { left: px(was.left), top: px(was.top), width: px(was.width), height: px(was.height) }, sheet);
  side.before(paper);
  return {
    paper,
    /** as tall as the taller one, slid up behind its own top to be as long as it should: nothing is laid out again */
    move: (now: Place) => {
      const tall = Math.max(was.height, now.height);
      Object.assign(paper.style, { top: px(now.top), height: px(tall) });
      sheet.style.height = px(tall);
      const timing = { duration: PAPER.foot, easing: SLIDE.ease, fill: "both" } as const;
      return [
        paper.animate([{ transform: `translateY(${was.top - now.top}px)` }, { transform: "translateY(0px)" }], timing),
        sheet.animate([{ transform: `translateY(${was.height - tall}px)` }, { transform: `translateY(${now.height - tall}px)` }], timing),
      ];
    },
  };
}

/** The other side's colour running along the top of the ticket, both ways from what's picked over it */
function edgeOver(side: HTMLElement, ticket: HTMLElement, at: Place) {
  const picked = side.querySelector('[role="radio"][aria-checked="true"]')?.getBoundingClientRect();
  const left = ticket.getBoundingClientRect().left;
  const from = picked ? Math.max(0, Math.min(at.width, picked.left + picked.width / 2 - left)) : at.width / 2;
  const edge = box("paper-edge", { left: px(at.left), top: px(at.top), width: px(at.width), borderColor: getComputedStyle(ticket).getPropertyValue("--entry-tint") });
  // a ticket on its side has a bite out of its top, where the stub tears off
  const bite = ticket.querySelector<HTMLElement>(".tear-v")?.getBoundingClientRect();
  if (bite) edge.style.maskImage = `radial-gradient(circle 12px at ${bite.left + bite.width / 2 - left}px 0, #0000 96%, #000)`;
  return { edge, run: () => edge.animate([{ clipPath: `inset(0 ${at.width - from}px 0 ${from}px)` }, { clipPath: "inset(0 0px 0 0px)" }], { duration: PAPER.edge, easing: PAPER.even, fill: "both" }) };
}

/**
 * From one side of a coin to the other. `swap` draws the other side; a copy of what was there does the leaving, so
 * it can be drawn meanwhile and there's never a gap. It starts at its top.
 *
 * - Two tickets (every form with a coin): the paper stays and what's written on it changes. The words fade over, its
 *   foot moves to where the other side ends, and the new colour runs along its edge from what's picked over it.
 * - Anything else (the Budget page): one side drifts away as it fades, the other follows it in from the side that
 *   was tapped (`to`: 1 from the right, -1 from the left).
 *
 * It changes what's marked `data-sides`: a form's contents (Sheet), else the page's. `CoinSwitch` does this by itself
 * when it's tapped, `from` there; call it for anything else that changes the side (a button, a save). With reduced
 * motion it just swaps.
 */
export async function slideOver(swap: () => void, to: 1 | -1, from?: Element | null) {
  // tapped again before it was over: that one is done now
  finish?.();
  const el = from?.closest('[role="dialog"]')?.querySelector<HTMLElement>("[data-sides]") ?? [...document.querySelectorAll<HTMLElement>("main [data-sides]")].find(seen);
  if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return swap();

  const scroller = el.closest(".overflow-y-auto") ?? document.scrollingElement!;
  const scrolled = scroller.scrollTop;
  const ticket = el.querySelector<HTMLElement>("[data-ticket]");
  const was = ticket && placeOf(el, ticket, scrolled);
  const { copy, settle } = copyOf(el);
  // where it is on screen, once this has gone back to its top
  Object.assign(copy.style, { position: "absolute", left: px(el.offsetLeft), top: px(el.offsetTop - scrolled), width: px(el.offsetWidth), margin: "0" });
  el.after(copy);
  settle();
  const paper = was && paperUnder(el, was, !!ticket.querySelector(".ticket-teeth"));
  // on the paper, a bite is drawn rather than cut out: there's something behind it now
  if (paper) for (const side of [el, copy]) side.dataset.onPaper = side === el ? "new" : "old";
  scroller.scrollTop = 0;
  // (not `visibility`: a field in it would lose the focus)
  el.style.opacity = "0";

  const extra: HTMLElement[] = [copy, ...(paper ? [paper.paper] : [])];
  const playing: Animation[] = [];
  let swapped = false;
  const draw = () => {
    if (swapped) return;
    swapped = true;
    flushSync(swap);
    // past the entrances it would have when it opens
    for (const a of el.getAnimations({ subtree: true })) if (a instanceof CSSAnimation && a.animationName.startsWith("rise-in")) a.finish();
  };
  const end = () => {
    if (finish !== end) return;
    draw();
    finish = null;
    for (const a of playing) a.cancel();
    for (const x of extra) x.remove();
    el.style.opacity = "";
    if (!paper) return;
    delete el.dataset.onPaper;
    // its own edge takes over from the one that ran along it, without fading in
    for (const a of el.getAnimations({ subtree: true })) if (a instanceof CSSTransition && a.transitionProperty.startsWith("border")) a.finish();
  };
  finish = end;

  const drift = paper ? 0 : to * (window.innerWidth < 640 ? 14 : 24);
  const going = copy.animate([{ opacity: 1, transform: "translateX(0px)" }, { opacity: 0, transform: `translateX(${-drift}px)` }], { duration: SLIDE.out, easing: "linear", fill: "forwards" });
  playing.push(going);
  // Held until the copy is on the screen (Safari's clock would run while it's still being drawn, and the fade be over
  // by then). Once it's seen to be on its way it goes on by itself, however long the other side takes to draw.
  going.pause();
  await painted();
  if (finish !== end) return;
  going.play();
  await painted();
  if (finish !== end) return;
  draw();

  const over: Promise<unknown>[] = [];
  const written = paper && el.querySelector<HTMLElement>("[data-ticket]");
  if (written) {
    const now = placeOf(el, written, 0);
    const { edge, run } = edgeOver(el, written, now);
    copy.after(edge);
    extra.push(edge);
    const running = [...paper.move(now), run()];
    playing.push(...running);
    over.push(...running.map((a) => a.finished));
  }
  const now = Number(document.timeline.currentTime);
  const coming = el.animate([{ opacity: 0, transform: `translateX(${drift}px)` }, { opacity: 1, transform: "translateX(0px)" }], { duration: SLIDE.in, easing: SLIDE.ease, fill: "backwards" });
  coming.startTime = Math.max(now, Number(going.startTime ?? now) + SLIDE.wait);
  playing.push(coming);
  el.style.opacity = "";
  await Promise.allSettled([coming.finished, ...over]);
  end();
}

/**
 * Another month: `swap` draws it, and what's marked `data-by-month` on the page comes in from the side that month is on
 * (`to`: 1 later, -1 earlier). Quieter than a side of the coin, and with no copy of the page to make: the arrows get
 * pressed several times in a row. Nothing `fixed` may be inside, it would move along.
 */
export function slideMonth(swap: () => void, to: 1 | -1) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return swap();
  drawing = true;
  try {
    flushSync(swap);
  } finally {
    drawing = false;
  }
  const drift = to * (window.innerWidth < 640 ? 14 : 20);
  for (const el of document.querySelectorAll<HTMLElement>("main [data-by-month]"))
    if (seen(el)) el.animate([{ opacity: 0.2, transform: `translateX(${drift}px)` }, { opacity: 1, transform: "translateX(0px)" }], { duration: 260, easing: SLIDE.ease });
}
