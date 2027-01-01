import { MotionGlobalConfig } from "motion/react";
import { flushSync } from "react-dom";
import { copyOf } from "@/lib/copy-of";
import { eachInto, inPlaceOf, wordInto, type Speck } from "@/lib/dust";
import { painted } from "@/lib/motion";
import { POUR, reachedAt, sandBetween, sandOfPairs, seenAcross, type Sand, type Seen } from "@/lib/pour";
import { canvasOf, changesBetween, marksOf, namedIn, picksIn, specksOf, wordsOf, type Choice, type Group, type Mark } from "./dust";
import { glide, monthsIn } from "./glide";
import { drawer, footOf, GRAINS, inkOf, START } from "./pour";

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** At most this many grains of words on a phone, and twice as many on a computer; about a third of them fly at once */
const WORDS = 7000;
/** What a page or a form may draw past its own sides, in px */
const BLEED = 24;

let finish: (() => void) | null = null;
let drawing = false;
/** what the change is on, meanwhile */
let changing: HTMLElement | null = null;
/**
 * One side (or month) is making way for the other right now: what's drawn is simply there, no entrance of its own
 * (useRise). With `el`, only if it's part of what the change is on: the rest of the page goes on as it does.
 */
export const isSliding = (el?: Element | null) => (el ? !!changing?.contains(el) : finish !== null || drawing);

/** Something else that changes `el` begins (pour.ts): what was under way is done now, and `end` is called once it's over, by itself or because something else begins */
export function takeOver(el: HTMLElement, end: () => void) {
  finish?.();
  const over = () => {
    if (finish !== over) return;
    finish = null;
    changing = null;
    end();
  };
  finish = over;
  changing = el;
  return { over, isOver: () => finish !== over };
}

const seen = (el: Element) => el.getClientRects().length > 0;

export const box = (className: string, style: Partial<CSSStyleDeclaration>, ...children: Node[]) => {
  const el = document.createElement("div");
  el.className = className;
  el.ariaHidden = "true";
  Object.assign(el.style, style);
  el.append(...children);
  return el;
};
export const px = (n: number) => `${n}px`;

/** The numbers that are counting up or down right now: a change under way is made of what they come to */
export const counting = new Set<{ of: Element | null; finish: () => void }>();

/** Past the entrances it would have when it opens, and the colours that would fade over by themselves */
export function settled(el: HTMLElement) {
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

/** An empty box in the place of `twin`, as big as what it's a copy of: whatever is around it stays exactly where it was */
function hollow(from: Element, twin: HTMLElement) {
  const { display } = getComputedStyle(from);
  const { width, height } = from.getBoundingClientRect();
  // (something in it, or it could be hidden for being empty)
  twin.replaceChildren(document.createElement("i"));
  Object.assign(twin.style, {
    display: display.startsWith("table") ? display : display.startsWith("inline") ? "inline-block" : "block",
    visibility: "hidden",
    boxSizing: "border-box",
    flex: "none",
    padding: "0",
    border: "0",
    ...Object.fromEntries((["width", "minWidth", "maxWidth"] as const).map((k) => [k, px(width)])),
    ...Object.fromEntries((["height", "minHeight", "maxHeight"] as const).map((k) => [k, px(height)])),
  });
}

/**
 * Leaves out of a copy what's below the view: a page goes on for long, and a copy of all of it takes its time. Only what's
 * in it goes, its place stays: without that, what can grow (the top of a ticket) took the room and jumped down.
 */
export function trim(from: HTMLElement, copy: HTMLElement, bottom: number) {
  const copies = [...copy.children];
  [...from.children].forEach((child, i) => {
    // a page visited before, kept in the background
    if (child instanceof HTMLElement && child.style.display === "none") return copies[i].remove();
    const r = child.getBoundingClientRect();
    if (!r.height || r.bottom <= bottom) return;
    if (r.top < bottom) {
      if (child instanceof HTMLElement) trim(child, copies[i] as HTMLElement, bottom);
    } else if (child instanceof HTMLElement) hollow(child, copies[i] as HTMLElement);
    // a drawing: it's only not drawn
    else (copies[i] as SVGElement).style.visibility = "hidden";
  });
}

const eased = (n: number) => {
  const at = Math.min(1, Math.max(0, n));
  return at * at * (3 - 2 * at);
};

interface Copy {
  copy: HTMLElement;
  settle: () => void;
  /** where it was on the screen */
  at: { left: number; top: number; width: number; height: number };
  /** what sticks as the page scrolls, or floats over it, and where that was */
  pinned: { twin: HTMLElement; left: number; top: number; width: number; height: number; fixed: boolean }[];
}

/** `el` as it's seen now, down to `bottom`. `mark` is given the copy while it still has all that `el` has, in the same order. */
function shotOf(el: HTMLElement, bottom: number, mark?: (copy: HTMLElement) => void): Copy {
  const { copy, settle } = copyOf(el);
  mark?.(copy);
  const { left, top } = el.getBoundingClientRect();
  const floating = '[class*="sticky"], [class*="fixed"]';
  const twins = copy.querySelectorAll<HTMLElement>(floating);
  const pinned = [...el.querySelectorAll<HTMLElement>(floating)].flatMap((x, i) => {
    const { position } = getComputedStyle(x);
    if (!/sticky|fixed/.test(position) || !seen(x)) return [];
    const r = x.getBoundingClientRect();
    return [{ twin: twins[i], left: r.left, top: r.top, width: x.offsetWidth, height: x.offsetHeight, fixed: position === "fixed" }];
  });
  trim(el, copy, bottom);
  return { copy, settle, at: { left, top, width: el.offsetWidth, height: el.offsetHeight }, pinned };
}

/** What's behind the words: cards, bars and lines, and the words, icons and charts that stay, once they're given to `keep` */
function groundOf(el: HTMLElement, bottom: number) {
  let twins = new Map<Element, HTMLElement | SVGElement>();
  const shot = shotOf(el, bottom, (copy) => {
    copy.classList.add("ground");
    const copies = copy.querySelectorAll<HTMLElement | SVGElement>("*");
    twins = new Map([...el.querySelectorAll("*")].map((x, i) => [x, copies[i]]));
  });
  const keep = ({ of, ink = "" }: Mark) => {
    const twin = twins.get(of);
    if (!twin) return;
    twin.dataset.same = "";
    if (ink) twin.style.setProperty(/^(text|tspan)$/.test(of.localName) ? "fill" : "color", ink, "important");
  };
  return { ...shot, keep };
}

/**
 * Where a page or a form changes, over it: as wide as it is and as much of it as is seen. `corner` is what it's placed
 * from. What's laid in it stays where it was on the screen.
 */
function stageOver(el: HTMLElement, at: { left: number; top: number; width: number; height: number }) {
  const scroller = el.closest(".overflow-y-auto");
  const corner = el.offsetParent?.getBoundingClientRect() ?? { left: -window.scrollX, top: -window.scrollY };
  // placed in what scrolls, it's scrolled along
  const down = scroller && el.offsetParent === scroller ? scroller.scrollTop : 0;
  const stage = box("sweep", { left: px(at.left - corner.left), top: px(at.top - corner.top + down), width: px(at.width), height: px(at.height) });
  el.after(stage);
  return stage;
}

/** Lays a copy where it was on the screen, in a box whose corner is at `at` */
function lay({ copy, at }: Copy, into: HTMLElement, corner: { left: number; top: number }) {
  Object.assign(copy.style, { position: "absolute", left: px(at.left - corner.left), top: px(at.top - corner.top), width: px(at.width), height: px(at.height), margin: "0", opacity: "" });
  into.append(copy);
}

/** Once they're laid: scrolled as they were, and what stuck or floated, which goes by another box now, put back where it was */
function settle(shots: Copy[]) {
  for (const s of shots) s.settle();
  const all = shots.flatMap((s) => s.pinned).filter((p) => p.twin.isConnected);
  for (const { twin, fixed, width, height } of all) Object.assign(twin.style, { position: fixed ? "absolute" : "relative", inset: fixed ? "0 auto auto 0" : "0", ...(fixed && { width: px(width), height: px(height) }) });
  const off = all.map(({ twin, left, top }) => {
    const r = twin.getBoundingClientRect();
    return [left - r.left, top - r.top];
  });
  all.forEach(({ twin, fixed }, i) => Object.assign(twin.style, { left: px(off[i][0]), top: px(off[i][1]), ...(!fixed && { right: "auto", bottom: "auto" }) }));
}

/** A copy seen across the change as `seenAcross` says: a box with soft sides that slides, and what's in it slides back by as much */
function paneOf(shot: Copy, which: Seen, both: boolean, stage: { left: number; top: number; width: number; height: number }, way: 1 | -1) {
  const { width, height } = stage;
  const stops = seenAcross(which, both).map(([at, seen]) => [Math.round(at * width), seen]);
  // seen all the way to its side: as far as there can be something to see
  if (which === "old") stops.push([width, 1]);
  if (which === "new") stops.unshift([stops[0][0] - width, 1]);
  const [first, last] = [stops[0][0], stops.at(-1)![0]];
  const back = box("sweep-back", { width: px(width), height: px(height) });
  lay(shot, back, stage);
  const mask = `linear-gradient(${way > 0 ? 90 : 270}deg, ${stops.map(([at, seen]) => `rgb(0 0 0 / ${seen}) ${at - first}px`).join(", ")})`;
  const el = box("sweep-pane", { width: px(last - first), height: px(height), maskImage: mask }, back);
  return {
    el,
    /** `reached`: how far across the change has got, in whole px */
    move: (reached: number) => {
      const x = way > 0 ? reached + first : width - reached - last;
      el.style.transform = `translateX(${x}px)`;
      back.style.transform = `translateX(${-x}px)`;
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

interface Chart {
  svg: SVGSVGElement;
  box: DOMRect;
  ink: Speck[];
  becomes?: string;
}

/** The charts among some marks: where they are, and what they're made of from the corner of `view`. What's as dark as a card (the outline of a dot) is no sand. */
const chartsIn = (marks: Mark[], view: View): Chart[] =>
  marks
    .filter((m) => m.chart)
    .map((m) => {
      const svg = m.of as SVGSVGElement;
      return { svg, becomes: m.becomes, box: svg.getBoundingClientRect(), ink: inkOf([svg], view, view.width, view.height).filter((s) => Math.max(s.r, s.g, s.b) > 60) };
    });

/** Which chart each one becomes: itself, the one it goes by the same name as (`data-becomes`), or the one that's in its place now. One that has neither is on its own. */
function sameCharts(gone: Chart[], come: Chart[]): [Chart | undefined, Chart | undefined][] {
  const left = [...come];
  const over = (a: DOMRect, b: DOMRect) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2 && Math.min(a.right, b.right) - Math.max(a.left, b.left) > Math.min(a.width, b.width) / 2;
  const pairs = gone.map((was): [Chart, Chart | undefined] => {
    const i = left.findIndex((c) => c.svg === was.svg);
    const named = was.becomes ? left.findIndex((c) => c.becomes === was.becomes) : -1;
    const at = i >= 0 ? i : named >= 0 ? named : left.findIndex((c) => !gone.some((g) => g.svg === c.svg) && over(c.box, was.box));
    return [was, at >= 0 ? left.splice(at, 1)[0] : undefined];
  });
  return [...pairs, ...left.map((is): [undefined, Chart] => [undefined, is])];
}

/** At most this many grains for all the icons to pick from, as many again for their names */
const PICKS = 6000;

/**
 * What there is to pick from at the top of a form: each one there is now is formed by one there was, and none is left
 * out, however many there are of each (`eachInto`). The one that's picked is part of it even if it's the same on both
 * sides: a few can come out of it, or go into it.
 */
function picksInto(was: Choice[], now: Choice[], changed: { was: Mark[]; now: Mark[] }, read: (groups: Group[], most: number) => Speck[][], { width, way }: { width: number; way: 1 | -1 }): Sand[] {
  const others = new Set([...changed.was, ...changed.now]);
  const changes = (p: Choice) => [...(p.icon?.marks ?? []), ...(p.name?.marks ?? [])].some((m) => others.has(m));
  const [a, b] = [was, now].map((picks) => picks.filter((p) => p.picked || changes(p)));
  const [p, q] = [a, b].map((picks) => picks.findIndex((x) => x.picked));
  const pairs = eachInto(a.length, b.length, p >= 0 && q >= 0 ? [p, q] : undefined).filter(([i, j]) => changes(a[i]) || changes(b[j]));
  return (["icon", "name"] as const).flatMap((part) => {
    const groups = [a, b].map((picks) => picks.map((x) => x[part]));
    const specks = groups.map((some) => {
      const there = some.filter((g) => g !== undefined);
      const all = read(there, PICKS);
      return some.map((g) => (g ? all[there.indexOf(g)] : []));
    });
    return pairs.flatMap(([i, j]) => {
      // several into the same one: a part of it each
      const mine = pairs.filter((x) => x[1] === j).map((x) => x[0]);
      const into = specks[1][j].filter((_, k) => k % mine.length === mine.indexOf(i));
      return sandOfPairs(wordInto(specks[0][i], into), { width, way, tall: part === "icon" ? 40 : 14, apart: true });
    });
  });
}

/** With reduced motion, or nothing on the page to change, it just swaps */
const still = (el: HTMLElement | null | undefined): el is null | undefined => !el || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * From one side of a coin to the other: `swap` draws the other side, which starts at its top, as the change goes across
 * it (`gather`) towards that side: `way`, 1 to the right, -1 back.
 *
 * It changes what's marked `data-sides`: a form's contents (Sheet), else the page's. `CoinSwitch` does this by itself
 * when it's tapped, `from` there; call it for anything else that changes the side (a button, a save).
 */
export function slideOver(swap: () => void, way: 1 | -1, from?: Element | null) {
  // tapped again before it was over: that one is done now
  finish?.();
  const el = from?.closest('[role="dialog"]')?.querySelector<HTMLElement>("[data-sides]") ?? [...document.querySelectorAll<HTMLElement>("main [data-sides]")].find(seen);
  if (still(el)) return swap();
  // (pourChart may have kept it long)
  el.style.minHeight = "";
  gather(el, swap, "side", way);
}

/** The other side of one part of a form (what's written on a ticket): the rest of it isn't touched. Only for one that's as tall on both, with the form at its top. */
export function slidePart(el: HTMLElement, swap: () => void, way: 1 | -1) {
  finish?.();
  if (still(el)) return swap();
  gather(el, swap, "side", way);
}

/**
 * The whole screen in another language, everything marked `data-screen`, which stays where it was scrolled to. Done once
 * the new words are there: anything that draws the page again waits for that.
 */
export async function reword(swap: () => void) {
  finish?.();
  const el = document.querySelector<HTMLElement>("[data-screen]");
  if (still(el)) return swap();
  await new Promise<void>((done) => gather(el, swap, "words", 1, done));
}

/**
 * The page about something else at once: a month picked from the calendar (`way`: 1 a later one, -1 an earlier one),
 * other filters. On all of the page, or only on one part of it, which stays where it was scrolled to. For one jump, not
 * for what's tapped several times in a row (`slideMonth`).
 */
export function gatherPage(swap: () => void, way: 1 | -1 = 1, part = "main") {
  finish?.();
  const el = document.querySelector<HTMLElement>(part);
  if (still(el)) return swap();
  gather(el, swap, "values", way);
}

/** The other side of a coin, the same page in other words, or the same page with other values */
type Change = "side" | "words" | "values";

/**
 * What `el` says turns into what it says once `swap` has drawn it again, like a loan's chart into another (pour.ts): the
 * change goes across it (`way`: 1 from the left, -1 from the right), with the old one crisp ahead of it and the new one
 * behind it. In between, the words that change are grains on their way from one to the other (dust.ts), and so are the
 * charts; what they're on turns from the old into the new, and what's the same before and after isn't seen to change at all.
 */
function gather(el: HTMLElement, swap: () => void, change: Change, way: 1 | -1, done?: () => void) {
  const side = change === "side";
  const words = change === "words";
  const scroller = el.closest(".overflow-y-auto") ?? document.scrollingElement!;
  flushSync(() => {
    for (const n of counting) if (el.contains(n.of)) n.finish();
  });
  let view = viewOf(el);
  const teeth = () => (side ? el.querySelector<HTMLElement>(".ticket-teeth")?.getBoundingClientRect() : undefined);
  // all that's measured first, then what's laid on the page
  const before = marksOf(el, view, words ? betweenBars(el, view) : undefined);
  const wasFoot = teeth();
  const wasCharts = chartsIn(before, view);
  const wasPicks = picksIn(before);
  const wasMonths = monthsIn(el, view);
  const old = shotOf(el, view.bottom);
  // its cards are the same in other words: the new ones are enough
  const behind = words ? null : groundOf(el, view.bottom);
  const cover = stageOver(el, view);
  lay(old, cover, view);
  settle([old]);
  // (not `visibility`: a field in it would lose the focus)
  el.style.opacity = "0";
  // a form that was scrolled down: all of what it's seen through changes
  const down = side && scroller !== document.scrollingElement && scroller.scrollTop > 0;
  if (side) {
    // the other side starts at its top; what covers it stays where it is on the screen, however far down this one was
    const was = cover.getBoundingClientRect().top;
    scroller.scrollTop = 0;
    const by = cover.getBoundingClientRect().top - was;
    if (by) cover.style.top = px(parseFloat(cover.style.top) - by);
  }

  let frame = 0;
  let limit = 0;
  const layers: HTMLElement[] = [cover];
  const canvases: HTMLCanvasElement[] = [];
  const end = () => {
    if (finish !== end) return;
    finish = null;
    changing = null;
    MotionGlobalConfig.skipAnimations = false;
    cancelAnimationFrame(frame);
    window.clearTimeout(limit);
    for (const x of layers) x.remove();
    // an iPhone only has so much memory for these, and is slow to take it back
    for (const x of canvases) x.width = x.height = 0;
    el.style.opacity = "";
    settled(el);
    done?.();
  };
  finish = end;
  changing = el;
  // a page that stops being drawn halfway (another tab, a phone out of breath) isn't left like that. Each half has its
  // own time: drawing the other side can take most of a second on a slow phone.
  const within = () => {
    window.clearTimeout(limit);
    limit = window.setTimeout(end, POUR.time * 4);
  };
  within();
  // rows that come and go, numbers that count and charts that grow are where they'll end up: the sand does the moving.
  // They take a frame or two to get there, under the copy of what was there. (A part of a page sees to it by itself,
  // with `isSliding`: the rest goes on moving as it does.)
  MotionGlobalConfig.skipAnimations = side || el.localName === "main";
  flushSync(swap);
  void painted().then(() => finish === end && arrive());

  function arrive() {
    MotionGlobalConfig.skipAnimations = false;
    settled(el);
    view = viewOf(el);
    const now = shotOf(el, view.bottom);
    const ground = groundOf(el, view.bottom);
    const after = marksOf(el, view, words ? betweenBars(el, view) : undefined);
    const { stay, changed } = changesBetween(before, after);
    stay.now.forEach(ground.keep);
    if (behind) stay.was.forEach(behind.keep);

    // from its own top, or the screen's: what was scrolled past the top of a page goes under its title
    const top = side && !down ? Math.max(view.top, now.at.top) : view.top;
    // with what bleeds out of it on either side (a strip of icons that goes on past the edge of the screen)
    const left = Math.max(view.left, now.at.left - BLEED);
    const place = { left, top, width: Math.min(view.right, now.at.left + now.at.width + BLEED) - left, height: view.bottom - top };
    if (place.height < 1) return end();
    const { width, height } = place;
    const stage = stageOver(el, place);
    layers.push(stage);
    const sum = box("sweep-sum", {});
    const both = !!behind;
    const panes = [...(behind ? [paneOf(behind, "behind-old", both, place, way)] : []), paneOf(ground, "behind-new", both, place, way), paneOf(old, "old", both, place, way), paneOf(now, "new", both, place, way)];
    sum.append(...panes.map((p) => p.el));

    // the grains: the words' and the small shapes', and each chart's into the one that takes its place
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const [dx, dy] = [place.left - view.left, place.top - view.top];
    const most = WORDS * Math.min(2, Math.max(1, width / 500));
    const from = (specks: Speck[]) => specks.map((s) => ({ ...s, x: s.x - dx, y: s.y - dy })).filter((s) => s.y >= 0 && s.x >= 0 && s.x <= width);
    const read = (groups: Group[], most: number) => specksOf(groups, view.width, view.height, most).map(from);
    const nowPicks = picksIn(after);
    const grains = picksInto(wasPicks, nowPicks, changed, read, { width, way });
    const ofPicks = new Set([...wasPicks, ...nowPicks].flatMap((p) => [...(p.icon?.marks ?? []), ...(p.name?.marks ?? [])]));
    const others = (marks: Mark[]) => wordsOf(marks.filter((m) => m.dust && !ofPicks.has(m) && !(m.becomes && goes.has(m.becomes))));
    // what has its place somewhere else there goes to it
    const [wasNamed, nowNamed] = [namedIn(changed.was), namedIn(changed.now)];
    const goes = new Set([...wasNamed.keys()].filter((name) => nowNamed.has(name)));
    const far = [...goes].map((name) => [wasNamed.get(name)!, nowNamed.get(name)!]);
    const [farWas, farNow] = [0, 1].map((side) => read(far.map((x) => x[side]), most));
    far.forEach(([w, n], i) => grains.push(...sandOfPairs(wordInto(farWas[i], farNow[i]), { width, way, tall: Math.max(w.at.bottom - w.at.top, n.at.bottom - n.at.top), apart: true })));
    const [a, b] = [others(changed.was), others(changed.now)];
    const [was, is] = [read(a, most), read(b, most)];
    for (const [i, j] of inPlaceOf(a.map((w) => w.at), b.map((w) => w.at))) {
      const tall = Math.max(...[i === undefined ? undefined : a[i], j === undefined ? undefined : b[j]].map((w) => (w ? w.at.bottom - w.at.top : 0)));
      grains.push(...sandOfPairs(wordInto(i === undefined ? [] : was[i], j === undefined ? [] : is[j]), { width, way, tall }));
    }
    const [gone, come] = [wasCharts.filter((c) => changed.was.some((m) => m.of === c.svg)), chartsIn(changed.now, view)];
    for (const [was, is] of sameCharts(gone, come)) {
      const [a, b] = [from(was?.ink ?? []), from(is?.ink ?? [])];
      const across = Math.max(was?.box.width ?? 0, is?.box.width ?? 0);
      const apart = !!was && !!is && was.svg !== is.svg && was.becomes === is.becomes && !!was.becomes;
      grains.push(...sandBetween(a, b, { width, way, apart, count: Math.round(GRAINS * Math.min(1.5, across / 400)) }));
    }
    const sand = canvasOf(width, height, scale);
    sand.className = "sweep-sand";
    canvases.push(sand);
    const draw = drawer(sand, grains, scale);

    // the charts that go by months: every month to its own place, all in step, instead of across
    const nowMonths = monthsIn(el, view);
    const names = new Set([...wasMonths, ...nowMonths].map((m) => m.name));
    const glides = [...names].map((name) => glide(wasMonths.find((m) => m.name === name), nowMonths.find((m) => m.name === name), { left: dx, top: dy, width, height }));
    for (const g of glides) canvases.push(...g.canvases);

    // a ticket's foot, where a till receipt was cut (phones)
    const nowFoot = teeth();
    const foot = wasFoot && nowFoot && Math.abs(nowFoot.top - wasFoot.top) >= 1 ? footOf(wasFoot.top + 1 - top, nowFoot.top + 1 - top) : null;
    // shorter, it only comes up as what was there is on its way; longer, there's paper for what comes from the start
    const shorter = !!foot && nowFoot!.top < wasFoot!.top;
    if (foot) for (const x of [foot.paper, foot.cover]) Object.assign(x.style, { left: px(nowFoot!.left - place.left), right: "auto", width: px(nowFoot!.width) });
    stage.append(...(foot ? [foot.paper] : []), sum, ...glides.map((g) => g.el), sand, ...(foot ? [foot.cover] : []));
    settle([old, now, ground, ...(behind ? [behind] : [])]);
    cover.remove();

    // By its own clock, which a busy moment holds back rather than runs through: the start is always seen
    let t = START;
    let last = 0;
    const show = () => {
      const reached = Math.round(reachedAt(t) * width);
      for (const p of panes) p.move(reached);
      if (shorter) foot?.to(eased((t - 0.25) / 0.65));
      else foot?.move(t);
      draw(t);
      for (const g of glides) g.draw(t);
    };
    const tick = (time: number) => {
      if (last) t += Math.min(time - last, 34) / POUR.time;
      last = time;
      if (t >= 1 || !el.isConnected) return end();
      show();
      frame = requestAnimationFrame(tick);
    };
    show();
    within();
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
