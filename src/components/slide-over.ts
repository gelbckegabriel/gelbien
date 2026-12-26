import { flushSync } from "react-dom";
import { copyOf } from "@/lib/copy-of";
import { DUST, groundAt, wordsAt } from "@/lib/dust";
import { dustBetween, isLarge, marksOf } from "./dust";

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** A ticket's paper, in ms: how long its foot takes to where the other side ends, and the colour along its edge */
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
      const timing = { duration: PAPER.foot, easing: EASE, fill: "both" } as const;
      return [
        paper.animate([{ transform: `translateY(${was.top - now.top}px)` }, { transform: "translateY(0px)" }], timing),
        sheet.animate([{ transform: `translateY(${was.height - tall}px)` }, { transform: `translateY(${now.height - tall}px)` }], timing),
      ];
    },
  };
}

const tintOf = (el: Element) => getComputedStyle(el).getPropertyValue("--entry-tint");

/** The other side's colour running over the one there was along the top of the ticket, both ways from what's picked over it */
function edgeOver(side: HTMLElement, ticket: HTMLElement, at: Place, before: string) {
  const picked = side.querySelector('[role="radio"][aria-checked="true"]')?.getBoundingClientRect();
  const left = ticket.getBoundingClientRect().left;
  const from = picked ? Math.max(0, Math.min(at.width, picked.left + picked.width / 2 - left)) : at.width / 2;
  const tint = tintOf(ticket);
  // a ticket on its side has a bite out of its top, where the stub tears off
  const bite = ticket.querySelector<HTMLElement>(".tear-v")?.getBoundingClientRect();
  const line = (color: string) => {
    const edge = box("paper-edge", { left: px(at.left), top: px(at.top), width: px(at.width), borderColor: color });
    if (bite) edge.style.maskImage = `radial-gradient(circle 12px at ${bite.left + bite.width / 2 - left}px 0, #0000 96%, #000)`;
    return edge;
  };
  const [old, edge] = [line(before), line(tint)];
  return {
    edges: [old, edge],
    run: () =>
      // the same colour on both sides is simply there
      tint === before
        ? []
        : [
            old.animate([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: PAPER.edge, fill: "both" }),
            edge.animate([{ clipPath: `inset(0 ${at.width - from}px 0 ${from}px)` }, { clipPath: "inset(0 0px 0 0px)" }], { duration: PAPER.edge, easing: PAPER.even, fill: "both" }),
          ],
  };
}

/** Past the entrances it would have when it opens, and the colours that would fade over by themselves */
function settled(el: HTMLElement) {
  for (const a of el.getAnimations({ subtree: true })) if (a instanceof CSSTransition || (a instanceof CSSAnimation && a.animationName.startsWith("rise-in"))) a.finish();
}

/** What a side is seen through: a form's scrolling box, or the screen */
function viewOf(el: HTMLElement) {
  const scroller = el.closest(".overflow-y-auto");
  const { left, top } = scroller?.getBoundingClientRect() ?? { left: 0, top: 0 };
  const width = (scroller ?? document.documentElement).clientWidth;
  const height = scroller?.clientHeight ?? window.innerHeight;
  return { left, top, width, height, right: left + width, bottom: top + height };
}
type View = ReturnType<typeof viewOf>;

/** Leaves out of a copy what's below the view: a page goes on for long, and a copy of all of it takes its time. */
function trim(from: HTMLElement, copy: HTMLElement, bottom: number) {
  const copies = [...copy.children];
  let cut = false;
  [...from.children].forEach((child, i) => {
    // a page visited before, kept in the background
    if (child instanceof HTMLElement && child.style.display === "none") return copies[i].remove();
    const r = child.getBoundingClientRect();
    if (!r.height || r.bottom <= bottom) return;
    if (r.top >= bottom) {
      copies[i].remove();
      cut = true;
    } else if (child instanceof HTMLElement) trim(child, copies[i] as HTMLElement, bottom);
  });
  // as tall as it was, with what's left where it was
  if (cut) Object.assign(copy.style, { height: px(from.offsetHeight), alignContent: "start" });
}

/** Lays a copy of a side where it's seen now, for once the side has gone back to its top. `scrolled` is how far it was. */
function layOver(el: HTMLElement, scrolled: number, { copy, settle }: ReturnType<typeof copyOf>, where: "before" | "after") {
  Object.assign(copy.style, { position: "absolute", left: px(el.offsetLeft), top: px(el.offsetTop - scrolled), width: px(el.offsetWidth), margin: "0" });
  el[where](copy);
  settle();
}

/** What's behind the words of a page: its cards, bars, lines and charts */
function groundOf(el: HTMLElement, view: View, scrolled: number) {
  const ground = copyOf(el);
  ground.copy.classList.add("ground");
  const drawings = ground.copy.querySelectorAll("svg");
  el.querySelectorAll("svg").forEach((svg, i) => isLarge(svg.getBoundingClientRect()) && (drawings[i].dataset.drawing = ""));
  trim(el, ground.copy, view.bottom);
  return { el: ground.copy, lay: () => layOver(el, scrolled, ground, "before") };
}

/** What a ticket can have in the same place on both sides, and is no dust: where it tears, its save button, the pointer to what's picked */
const STANDS = ".tear-h, .tear-v, [data-stands]";

/** Copies of what stands on a side, each laid where it is in `view` */
function standing(side: HTMLElement, view: View) {
  return [...side.querySelectorAll<HTMLElement>(STANDS)].filter(seen).map((el) => {
    const r = el.getBoundingClientRect();
    const { copy } = copyOf(el);
    Object.assign(copy.style, { position: "absolute", left: px(r.left - view.left), top: px(r.top - view.top), width: px(r.width), height: px(r.height), margin: "0", boxShadow: "none" });
    copy.style.setProperty("--entry-tint", tintOf(el));
    return { copy, at: [r.left - view.left, r.top - view.top, r.width, r.height] };
  });
}

/**
 * A ticket's paper stays through it all: its foot goes to where the other side ends, the new colour runs along its
 * edge from what's picked over it, and what stands in the same place on both sides is laid on it. `turned`, called
 * once the other side is drawn, gives what's to be put `under` the words and `over` them, and what moves.
 */
function paperOf(el: HTMLElement, copy: HTMLElement, ticket: HTMLElement, was: Place, before: { tint: string; stands: ReturnType<typeof standing> }) {
  const { paper, move } = paperUnder(el, was, !!ticket.querySelector(".ticket-teeth"));
  // on the paper, a bite is drawn rather than cut out: there's something behind it now
  el.dataset.onPaper = "new";
  copy.dataset.onPaper = "old";
  return {
    paper,
    turned: (written: HTMLElement, view: View) => {
      const stands = box("paper-stands", {});
      stands.dataset.onPaper = "old";
      const playing: Animation[] = [];
      for (const { copy: now, at } of standing(el, view)) {
        const old = before.stands.find((x) => x.at.every((n, i) => Math.abs(n - at[i]) < 1));
        if (!old) continue;
        stands.append(old.copy, now);
        playing.push(now.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DUST.time / 2, fill: "both" }));
      }
      const now = placeOf(el, written, 0);
      const { edges, run } = edgeOver(el, written, now, before.tint);
      return { under: stands, over: edges, playing: [...playing, ...move(now), ...run()] };
    },
  };
}

/** The page inside a whole screen, and where the bars over it (at the top, phones' tabs) leave it to be seen */
function betweenBars(screen: HTMLElement, view: View) {
  const page = screen.querySelector("main");
  if (!page) return undefined;
  const across = page.getBoundingClientRect();
  const bars = [...screen.querySelectorAll("header, nav")]
    .filter((el) => /sticky|fixed/.test(getComputedStyle(el).position))
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.height && r.left <= across.left + 1 && r.right >= across.right - 1);
  const middle = (view.top + view.bottom) / 2;
  return {
    page,
    top: Math.max(view.top, ...bars.filter((r) => r.bottom < middle).map((r) => r.bottom)),
    bottom: Math.min(view.bottom, ...bars.filter((r) => r.top > middle).map((r) => r.top)),
  };
}

/** With reduced motion, or nothing on the page to change, it just swaps */
const still = (el: HTMLElement | null | undefined): el is null | undefined => !el || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * From one side of a coin to the other: `swap` draws the other side, which starts at its top, while what was written
 * comes apart into dust that gathers into what the other side says (`gather`).
 *
 * It changes what's marked `data-sides`: a form's contents (Sheet), else the page's. `CoinSwitch` does this by itself
 * when it's tapped, `from` there; call it for anything else that changes the side (a button, a save).
 */
export function slideOver(swap: () => void, from?: Element | null) {
  // tapped again before it was over: that one is done now
  finish?.();
  const el = from?.closest('[role="dialog"]')?.querySelector<HTMLElement>("[data-sides]") ?? [...document.querySelectorAll<HTMLElement>("main [data-sides]")].find(seen);
  if (still(el)) return swap();
  gather(el, swap, false);
}

/**
 * The whole screen in another language: the same dust, on everything marked `data-screen`, which stays where it was
 * scrolled to. Done once the new words are there: anything that draws the page again waits for that.
 */
export async function reword(swap: () => void) {
  finish?.();
  const el = document.querySelector<HTMLElement>("[data-screen]");
  if (still(el)) return swap();
  await new Promise<void>((done) => gather(el, swap, true, done));
}

/**
 * What's written in `el` comes apart into dust that gathers into what it says once `swap` has drawn it again (dust.ts).
 * What's the same before and after doesn't move. Behind the words, a ticket (every form with a coin) keeps its paper
 * (`paperOf`); a page's cards and bars come one side's over the other's (`groundOf`), or, `same` as they were but for
 * the words, are simply there.
 */
function gather(el: HTMLElement, swap: () => void, same: boolean, done?: () => void) {
  const scroller = el.closest(".overflow-y-auto") ?? document.scrollingElement!;
  const scrolled = scroller.scrollTop;
  const ticket = same ? null : el.querySelector<HTMLElement>("[data-ticket]");
  let view = viewOf(el);
  const reading = ticket ? { but: STANDS } : { wordsOnly: true, between: same ? betweenBars(el, view) : undefined };
  // all that's measured first, then what's laid on the page
  const before = marksOf(el, view, reading);
  const was = ticket && { place: placeOf(el, ticket, scrolled), tint: tintOf(ticket), stands: standing(el, view) };
  const ground = ticket || same ? null : groundOf(el, view, scrolled);
  const leaving = copyOf(el);
  if (!ticket) trim(el, leaving.copy, view.bottom);
  const { copy } = leaving;
  // how far up it goes from where it is now
  const up = same ? 0 : scrolled;
  layOver(el, up, leaving, "after");
  ground?.lay();
  const paper = ticket && was && paperOf(el, copy, ticket, was.place, was);
  // (not `visibility`: a field in it would lose the focus)
  el.style.opacity = "0";
  if (!same) scroller.scrollTop = 0;

  const extra: Element[] = [copy];
  if (ground) {
    extra.push(ground.el);
    // the page's title is back over what was scrolled past it
    for (const x of [copy, ground.el]) x.style.clipPath = `inset(${up}px -40px 0)`;
  }
  if (paper) extra.push(paper.paper);
  const playing: Animation[] = [];
  let frame = 0;
  let limit = 0;
  const end = () => {
    if (finish !== end) return;
    finish = null;
    cancelAnimationFrame(frame);
    window.clearTimeout(limit);
    for (const a of playing) a.cancel();
    for (const x of extra) {
      x.remove();
      // an iPhone only has so much memory for these, and is slow to take it back
      if (x instanceof HTMLCanvasElement) x.width = x.height = 0;
    }
    el.style.opacity = "";
    delete el.dataset.onPaper;
    // its own edge takes over from the one that ran along it, without fading in
    settled(el);
    done?.();
  };
  finish = end;
  flushSync(swap);
  settled(el);
  const written = el.querySelector<HTMLElement>("[data-ticket]");
  if (paper && !written) return end();

  view = viewOf(el);
  // the page may have kept its place by scrolling a little, if what's above it is longer now
  if (same) copy.style.top = px(el.offsetTop + scroller.scrollTop - scrolled);
  const { still: unmoved, dust, draw } = dustBetween(before, marksOf(el, view, reading), view.width, view.height);
  const corner = el.offsetParent?.getBoundingClientRect() ?? view;
  for (const layer of [unmoved, dust]) {
    layer.className = layer === unmoved ? "dust-layer dust-layer--under" : "dust-layer";
    layer.ariaHidden = "true";
    Object.assign(layer.style, { left: px(view.left - corner.left), top: px(view.top - corner.top) });
  }
  extra.push(unmoved, dust);
  const newGround = ticket ? null : groundOf(el, view, 0);
  if (newGround) {
    newGround.lay();
    extra.push(newGround.el);
  }
  el.before(unmoved);
  copy.after(dust);
  if (paper && written) {
    const { under, over, playing: moves } = paper.turned(written, view);
    el.before(under);
    copy.after(...over);
    extra.push(under, ...over);
    playing.push(...moves);
  }

  // By its own clock, which a busy moment holds back rather than runs through: the start is always seen. The
  // browser's own animations wait for it.
  for (const a of playing) a.pause();
  let t = 0;
  let last = 0;
  const show = () => {
    const words = wordsAt(t);
    copy.style.opacity = String(words.leaving);
    el.style.opacity = String(words.arriving);
    const behind = groundAt(t);
    if (ground) ground.el.style.opacity = String(behind.leaving);
    if (newGround) newGround.el.style.opacity = String(ground ? behind.arriving : behind.only);
    draw(t);
  };
  const tick = (time: number) => {
    if (last && !t) for (const a of playing) a.play();
    if (last) t += Math.min(time - last, 34) / DUST.time;
    last = time;
    if (t >= 1 || !el.isConnected) return end();
    show();
    frame = requestAnimationFrame(tick);
  };
  show();
  frame = requestAnimationFrame(tick);
  // a page that stops being drawn halfway (another tab, a phone out of breath) isn't left like that
  limit = window.setTimeout(end, DUST.time * 3);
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
    if (seen(el)) el.animate([{ opacity: 0.2, transform: `translateX(${drift}px)` }, { opacity: 1, transform: "translateX(0px)" }], { duration: 260, easing: EASE });
}
