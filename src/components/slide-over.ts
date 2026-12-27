import { MotionGlobalConfig } from "motion/react";
import { flushSync } from "react-dom";
import { copyOf } from "@/lib/copy-of";
import { behindAt, DUST, wordsAt } from "@/lib/dust";
import { painted } from "@/lib/motion";
import { dustBetween, isLarge, marksOf, type Mark } from "./dust";

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** A ticket's paper, in ms: how long its foot takes to where the other side ends, and the colour along its edge */
const PAPER = { foot: 260, edge: 320, even: "cubic-bezier(0.4, 0, 0.2, 1)" };

let finish: (() => void) | null = null;
let drawing = false;
/** what the dust is on, meanwhile */
let changing: HTMLElement | null = null;
/**
 * One side (or month) is making way for the other right now: what's drawn is simply there, no entrance of its own
 * (useRise). With `el`, only if it's part of what the dust is on: the rest of the page goes on as it does.
 */
export const isSliding = (el?: Element | null) => (el ? !!changing?.contains(el) : finish !== null || drawing);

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
export function trim(from: HTMLElement, copy: HTMLElement, bottom: number) {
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
function layOver(el: HTMLElement, scrolled: number, { copy, settle }: ReturnType<typeof copyOf>, lay: (copy: HTMLElement) => void) {
  Object.assign(copy.style, { position: "absolute", left: px(el.offsetLeft), top: px(el.offsetTop - scrolled), width: px(el.offsetWidth), margin: "0" });
  lay(copy);
  settle();
}

/** What's behind the words of a page: its cards, bars, lines and charts */
function groundOf(el: HTMLElement, view: View, scrolled: number) {
  const ground = copyOf(el);
  ground.copy.classList.add("ground");
  const drawings = ground.copy.querySelectorAll("svg");
  el.querySelectorAll("svg").forEach((svg, i) => isLarge(svg.getBoundingClientRect()) && (drawings[i].dataset.drawing = ""));
  const copies = ground.copy.querySelectorAll<HTMLElement | SVGElement>("*");
  const twins = new Map([...el.querySelectorAll("*")].map((x, i) => [x, copies[i]]));
  /** a text or an icon that's the same before and after is on it too, as it is */
  const keep = ({ of, ink = "" }: Mark) => {
    const twin = twins.get(of);
    if (!twin) return;
    twin.dataset.same = "";
    twin.style.setProperty(/^(text|tspan)$/.test(of.localName) ? "fill" : "color", ink, "important");
  };
  trim(el, ground.copy, view.bottom);
  return { el: ground.copy, keep, layIn: (layer: HTMLElement) => layOver(el, scrolled, ground, (copy) => layer.append(copy)) };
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
  gather(el, swap, "side");
}

/**
 * The whole screen in another language: the same dust, on everything marked `data-screen`, which stays where it was
 * scrolled to. Done once the new words are there: anything that draws the page again waits for that.
 */
export async function reword(swap: () => void) {
  finish?.();
  const el = document.querySelector<HTMLElement>("[data-screen]");
  if (still(el)) return swap();
  await new Promise<void>((done) => gather(el, swap, "words", done));
}

/**
 * The page about something else at once: a month picked from the calendar, other filters. The same dust on all of the
 * page, or only on one part of it, which stays where it was scrolled to. For one jump, not for what's tapped several
 * times in a row (`slideMonth`).
 */
export function gatherPage(swap: () => void, part = "main") {
  finish?.();
  const el = document.querySelector<HTMLElement>(part);
  if (still(el)) return swap();
  gather(el, swap, "values");
}

/** The other side of a coin, the same page in other words, or the same page with other values */
type Change = "side" | "words" | "values";

/**
 * What's written in `el` comes apart into dust that gathers into what it says once `swap` has drawn it again (dust.ts).
 * What's the same before and after doesn't move. Behind the words, a ticket (every form with a coin) keeps its paper
 * (`paperOf`); a page's cards, bars and charts come one's over the other's (`groundOf`), or, when only the words are
 * others, are simply there.
 */
function gather(el: HTMLElement, swap: () => void, change: Change, done?: () => void) {
  const side = change === "side";
  const same = change === "words";
  const scroller = el.closest(".overflow-y-auto") ?? document.scrollingElement!;
  const scrolled = scroller.scrollTop;
  const ticket = !side ? null : el.querySelector<HTMLElement>("[data-ticket]");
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
  const up = side ? scrolled : 0;
  layOver(el, up, leaving, (x) => el.after(x));
  // a page's cards, with what's the same on them: one layer, all of it seen or fading at once
  const back = ticket ? null : box("ground-layer", { opacity: "0" });
  if (back) el.before(back);
  if (back) ground?.layIn(back);
  const paper = ticket && was && paperOf(el, copy, ticket, was.place, was);
  // (not `visibility`: a field in it would lose the focus)
  el.style.opacity = "0";
  if (side) scroller.scrollTop = 0;

  const extra: Element[] = [copy];
  if (back) extra.push(back);
  // the page's title is back over what was scrolled past it
  if (ground && side) for (const x of [copy, ground.el]) x.style.clipPath = `inset(${up}px -40px 0)`;
  if (paper) extra.push(paper.paper);
  const playing: Animation[] = [];
  let frame = 0;
  let limit = 0;
  const end = () => {
    if (finish !== end) return;
    finish = null;
    changing = null;
    MotionGlobalConfig.skipAnimations = false;
    cancelAnimationFrame(frame);
    window.clearTimeout(limit);
    for (const a of playing) a.cancel();
    for (const x of extra) {
      x.remove();
      // an iPhone only has so much memory for these, and is slow to take it back
      if (x instanceof HTMLCanvasElement) x.width = x.height = 0;
    }
    Object.assign(el.style, { opacity: "", mixBlendMode: "" });
    delete el.dataset.onPaper;
    // its own edge takes over from the one that ran along it, without fading in
    settled(el);
    done?.();
  };
  finish = end;
  changing = el;
  // a page that stops being drawn halfway (another tab, a phone out of breath) isn't left like that
  limit = window.setTimeout(end, DUST.time * 3);
  // rows that come and go, numbers that count and charts that grow are where they'll end up: the dust does the moving.
  // They take a frame or two to get there, under the copy of what was there. (A part of a page sees to it by itself,
  // with `isSliding`: the rest goes on moving as it does.)
  MotionGlobalConfig.skipAnimations = change === "values" && el.localName === "main";
  flushSync(swap);
  if (change === "values") void painted().then(() => finish === end && arrive());
  else arrive();

  function arrive() {
    MotionGlobalConfig.skipAnimations = false;
    settled(el);
    const written = el.querySelector<HTMLElement>("[data-ticket]");
    if (paper && !written) return end();

    if (!side) {
      // It may be shorter now, or longer above what's in view: where the page is scrolled to without the copies on it,
      // so that it doesn't jump there once they're gone. They're moved along, to stay where they were seen.
      const copies = back ? [copy, back] : [copy];
      for (const x of copies) x.style.display = "none";
      const at = scroller.scrollTop;
      for (const x of copies) x.style.display = "";
      for (const x of ground ? [copy, ground.el] : [copy]) x.style.top = px(el.offsetTop + at - scrolled);
    }
    view = viewOf(el);
    const newGround = back && groundOf(el, view, 0);
    const { still: unmoved, dust, draw } = dustBetween(before, marksOf(el, view, reading), view.width, view.height, newGround ? { was: ground?.keep, now: newGround.keep } : undefined);
    const corner = el.offsetParent?.getBoundingClientRect() ?? view;
    for (const layer of unmoved ? [unmoved, dust] : [dust]) {
      layer.className = layer === unmoved ? "dust-layer dust-layer--under" : "dust-layer";
      layer.ariaHidden = "true";
      Object.assign(layer.style, { left: px(view.left - corner.left), top: px(view.top - corner.top) });
    }
    extra.push(dust);
    if (back && newGround) {
      newGround.layIn(back);
      // (see behindAt)
      for (const x of [el, copy, back, newGround.el, ...(ground ? [ground.el] : [])]) x.style.mixBlendMode = "plus-lighter";
    }
    if (unmoved) {
      extra.push(unmoved);
      el.before(unmoved);
    }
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
      if (back && newGround) {
        const { seen, turned } = behindAt(t);
        back.style.opacity = String(seen);
        if (ground) ground.el.style.opacity = String(1 - turned);
        newGround.el.style.opacity = String(ground ? turned : 1);
      }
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
  }
}

/** What `swap` draws is simply there: no row of it opens or comes in by itself (`isSliding`) */
export function atOnce(swap: () => void) {
  drawing = true;
  try {
    flushSync(swap);
  } finally {
    drawing = false;
  }
}

/**
 * Another month: `swap` draws it, and what's marked `data-by-month` on the page comes in from the side that month is on
 * (`to`: 1 later, -1 earlier). Quieter than a side of the coin, and with no copy of the page to make: the arrows get
 * pressed several times in a row. Nothing `fixed` may be inside, it would move along.
 */
export function slideMonth(swap: () => void, to: 1 | -1) {
  finish?.();
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return swap();
  atOnce(swap);
  const drift = to * (window.innerWidth < 640 ? 14 : 20);
  for (const el of document.querySelectorAll<HTMLElement>("main [data-by-month]"))
    if (seen(el)) el.animate([{ opacity: 0.2, transform: `translateX(${drift}px)` }, { opacity: 1, transform: "translateX(0px)" }], { duration: 260, easing: EASE });
}
