import { flushSync } from "react-dom";
import { copyOf } from "@/lib/copy-of";
import type { Speck } from "@/lib/dust";
import { edgesAt, placeSand, POUR, sandBetween, SOFT, type Sand, type SandSpot } from "@/lib/pour";
import { canvasOf, isLarge, outline, SHAPES } from "./dust";
import { box, px, settled, takeOver } from "./slide-over";

/** At most this many grains on a phone, and as many again on a chart three times as wide; about a third of them fly at once */
export const GRAINS = 4200;
/** Where it begins: nothing is seen to move before */
export const START = 0.04;
/** A line thinner than this is the chart's grid, which isn't sand */
const DRAWN = 1.5;

/** A fill or a stroke as a canvas takes it, with its opacity; a gradient too, going the way it does in the drawing */
function paintOf(ctx: CanvasRenderingContext2D, svg: SVGSVGElement, el: SVGGeometryElement, color: string): string | CanvasGradient | null {
  if (color === "none") return null;
  const id = /^url\(["']?#(.+?)["']?\)/.exec(color)?.[1];
  if (!id) return color;
  const g = svg.querySelector<SVGLinearGradientElement>(`#${CSS.escape(id)}`);
  if (!g) return null;
  const at = (name: string, or: number) => Number(g.getAttribute(name) ?? or);
  const b = g.getAttribute("gradientUnits") === "userSpaceOnUse" ? { x: 0, y: 0, width: 1, height: 1 } : el.getBBox();
  const paint = ctx.createLinearGradient(b.x + at("x1", 0) * b.width, b.y + at("y1", 0) * b.height, b.x + at("x2", 1) * b.width, b.y + at("y2", 0) * b.height);
  for (const stop of g.querySelectorAll("stop")) {
    const s = getComputedStyle(stop);
    const [red, green, blue] = s.stopColor.match(/[\d.]+/g) ?? [];
    paint.addColorStop(stop.offset.baseVal, `rgba(${red}, ${green}, ${blue}, ${s.stopOpacity})`);
  }
  return paint;
}

/** What the charts in `part` are made of, dot by dot from its corner */
const sandOf = (part: HTMLElement, width: number, height: number) => inkOf([...part.querySelectorAll("svg")].filter((svg) => isLarge(svg.getBoundingClientRect())), part.getBoundingClientRect(), width, height);

/** What some charts are made of, dot by dot from `corner`: their areas, bars and lines, without the grid and the words */
export function inkOf(charts: SVGSVGElement[], corner: { left: number; top: number }, width: number, height: number): Speck[] {
  if (!charts.length) return [];
  const canvas = canvasOf(width, height, 1);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.lineCap = ctx.lineJoin = "round";
  for (const svg of charts) {
    const r = svg.getBoundingClientRect();
    for (const el of svg.querySelectorAll<SVGGeometryElement>(SHAPES)) {
      const s = getComputedStyle(el);
      const m = el.getCTM();
      if (!m) continue;
      ctx.setTransform(m.a, m.b, m.c, m.d, r.left - corner.left + m.e, r.top - corner.top + m.f);
      const path = outline(el);
      const fill = paintOf(ctx, svg, el, s.fill);
      if (fill) {
        ctx.globalAlpha = Number(s.opacity) * Number(s.fillOpacity);
        ctx.fillStyle = fill;
        ctx.fill(path);
      }
      const wide = parseFloat(s.strokeWidth) || 1;
      const stroke = wide >= DRAWN ? paintOf(ctx, svg, el, s.stroke) : null;
      if (stroke) {
        ctx.globalAlpha = Number(s.opacity) * Number(s.strokeOpacity);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = wide;
        ctx.stroke(path);
      }
    }
  }
  const { data, width: row } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = canvas.height = 0;
  const specks: Speck[] = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 10) specks.push({ x: (i / 4) % row, y: Math.floor(i / 4 / row), r: data[i], g: data[i + 1], b: data[i + 2], a: data[i + 3] / 255 });
  return specks;
}

/**
 * One of the two, seen up to an edge that goes across it (or from there on). The edge is a box with a soft side that
 * slides, and what's in it slides back by as much, so only the edge is seen to move: transforms alone.
 */
function pane(copy: HTMLElement, tall: number, width: number, height: number, soft: number, side: "left" | "right") {
  const fade = Math.max(1, Math.round(soft * width));
  Object.assign(copy.style, { position: "absolute", inset: "0 auto auto 0", width: px(width), height: px(tall), margin: "0", visibility: "visible" });
  const back = box("pour-back", { width: px(width), height: px(height) }, copy);
  // wide enough for its edge to be past either end with all of it still to be seen
  const el = box("pour-pane", { width: px(width * 2), height: px(height), maskImage: side === "right" ? `linear-gradient(90deg, #0000, #000 ${fade}px)` : `linear-gradient(270deg, #0000, #000 ${fade}px)` }, back);
  return {
    el,
    /** `at`: where it's not seen any more, in px */
    move: (at: number) => {
      const x = Math.round(side === "right" ? at : at - width * 2);
      el.style.transform = `translateX(${x}px)`;
      back.style.transform = `translateX(${-x}px)`;
    },
  };
}

/** Draws the grains on a canvas, where they are at each moment */
export function drawer(canvas: HTMLCanvasElement, grains: Sand[], scale: number) {
  const ctx = canvas.getContext("2d")!;
  const spot: SandSpot = { x: 0, y: 0, way: 0, seen: 0 };
  const mix = (a: number, b: number) => Math.round(a + (b - a) * spot.way);
  return (t: number) => {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, canvas.width / scale, canvas.height / scale);
    for (const g of grains) {
      placeSand(g, t, spot);
      if (spot.seen < 0.02) continue;
      ctx.globalAlpha = spot.seen;
      ctx.fillStyle = `rgb(${mix(g.from.r, g.to.r)},${mix(g.from.g, g.to.g)},${mix(g.from.b, g.to.b)})`;
      ctx.fillRect(spot.x, spot.y, g.size, g.size);
    }
  };
}

/** A ticket's foot (phones) goes from where it ended to where it ends: paper under what's written, and what's past the foot covered */
export function footOf(was: number, now: number) {
  const [short, d] = [Math.min(was, now), Math.abs(now - was)];
  const teeth = box("ticket-teeth", {});
  const past = box("pour-past", { height: px(d + 10) }, teeth);
  const paper = box("pour-paper", { top: px(short - 1), height: px(d + 1) });
  const cover = box("pour-cover", { top: px(short - 1), height: px(d + 10) }, past);
  const [from, to] = [was - short, now - short];
  const goTo = (part: number) => (past.style.transform = `translateY(${from + (to - from) * part}px)`);
  /** `to` a part of the way there (0–1), or as `move` paces it by itself */
  return { paper, cover, to: goTo, move: (t: number) => goTo(1 - (1 - Math.min(1, t / 0.6)) ** 3) };
}

const named = (part: HTMLElement) => new Map([...part.querySelectorAll<HTMLElement>("[data-stays]")].map((el) => [el.dataset.stays!, el]));

/**
 * Another chart in the same place on a ticket, or its numbers instead: `swap` draws it, in what's marked `data-pours`
 * on the ticket `from` is on. It changes from one side to the other (`way`: 1 from the left, -1 from the right), the old
 * one pouring into the new one like sand (lib/pour.ts). The rest of the ticket isn't touched, nor is what's marked
 * `data-stays` in there, by the same name before and after (the sliders).
 */
export function pourChart(swap: () => void, from: Element, way: 1 | -1 = 1) {
  const part = from.closest("[data-ticket]")?.querySelector<HTMLElement>("[data-pours]");
  const side = from.closest<HTMLElement>("[data-sides]");
  if (!part || !side) return swap();
  const scroller = side.closest(".overflow-y-auto");
  const scrolled = scroller?.scrollTop ?? 0;
  const layers: Element[] = [];
  const moving: Animation[] = [];
  let frame = 0;
  let limit = 0;
  const { over, isOver } = takeOver(part, () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(limit);
    for (const a of moving) a.cancel();
    for (const x of layers) {
      x.remove();
      if (x instanceof HTMLCanvasElement) x.width = x.height = 0;
    }
    part.style.visibility = "";
    for (const el of part.querySelectorAll<HTMLElement>("[data-stays]")) el.style.visibility = "";
    settled(part);
    // no longer than it has to be, if that doesn't move what's in view
    side.style.minHeight = "";
    if (scroller && scroller.scrollTop !== scrolled && scrolled) {
      side.style.minHeight = px(tall);
      scroller.scrollTop = scrolled;
    }
  });
  // a shorter one would pull the page up from under what doesn't change
  const tall = side.offsetHeight;
  if (scrolled) side.style.minHeight = px(tall);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    flushSync(swap);
    return over();
  }

  const was = { width: part.offsetWidth, height: part.offsetHeight };
  const before = sandOf(part, was.width, was.height);
  const old = copyOf(part);
  const stood = new Map([...named(part)].map(([name, el]) => [name, el.getBoundingClientRect().top]));
  flushSync(swap);
  if (!part.isConnected) return over();
  settled(part);
  const [width, height] = [part.offsetWidth, Math.max(was.height, part.offsetHeight)];
  const after = sandOf(part, width, part.offsetHeight);
  const now = copyOf(part);

  // what's there before and after stays itself, only going to its new place if that's another
  part.style.visibility = "hidden";
  const twins = [named(old.copy), named(now.copy)];
  for (const [name, el] of named(part)) {
    const top = stood.get(name);
    if (top === undefined) continue;
    el.style.visibility = "visible";
    const by = top - el.getBoundingClientRect().top;
    if (Math.abs(by) >= 1) moving.push(el.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: POUR.time * 0.6, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }));
    for (const copy of twins) copy.get(name)!.style.visibility = "hidden";
  }

  const ahead = way > 0;
  const leaving = pane(old.copy, was.height, width, height, SOFT.old, ahead ? "right" : "left");
  const arriving = pane(now.copy, part.offsetHeight, width, height, SOFT.now, ahead ? "left" : "right");
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const sand = canvasOf(width, height, scale);
  sand.className = "pour-sand";
  sand.ariaHidden = "true";
  const foot = Math.abs(part.offsetHeight - was.height) >= 1 && part.closest("[data-ticket]")?.querySelector(".ticket-teeth") ? footOf(was.height, part.offsetHeight) : null;
  layers.push(...(foot ? [foot.paper] : []), leaving.el, arriving.el, sand, ...(foot ? [foot.cover] : []));
  part.append(...layers);
  old.settle();
  now.settle();

  const count = Math.round(GRAINS * Math.min(2, Math.max(1, width / 400)));
  const grains = sandBetween(before, after, { width, count, way });
  const draw = drawer(sand, grains, scale);
  const show = (t: number) => {
    const edges = edgesAt(t);
    const [gone, come] = [edges.old * width, (edges.now + SOFT.now) * width];
    // from the right, everything is the other way round
    leaving.move(ahead ? gone : width - gone);
    arriving.move(ahead ? come : width - come);
    foot?.move(t);
    draw(t);
  };
  // by its own clock, which a busy moment holds back rather than runs through
  let t = START;
  let last = 0;
  const tick = (time: number) => {
    if (isOver()) return;
    if (last) t += Math.min(time - last, 34) / POUR.time;
    last = time;
    if (t >= 1 || !part.isConnected) return over();
    show(t);
    frame = requestAnimationFrame(tick);
  };
  show(t);
  limit = window.setTimeout(over, POUR.time * 3);
  frame = requestAnimationFrame(tick);
}
