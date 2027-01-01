import type { Speck } from "@/lib/dust";
import { awayFrom, between, carried, isWords, movedBy, seenOf, startOf, travelled, turned, type Drawn, type MonthScene } from "@/lib/month-scene";
import { sceneOf } from "./charts/month-drawing";
import { canvasOf } from "./dust";

/**
 * The charts that go by months while the months change (slide-over.ts): each month goes to its own place in the new one,
 * and the ones that leave or come are dust (lib/month-scene.ts). Drawn on a canvas of their own, over where they are.
 */

interface Letter {
  text: string;
  /** from where the words are placed */
  dx: number;
}

/** One of them, as it's on the page now */
export interface Months {
  name: string;
  scene: MonthScene;
  font: string;
  words: Map<string, Letter[]>;
  /** the drawing's box */
  at: { left: number; top: number; right: number; bottom: number };
}

const onDot = (n: number) => Math.round(n * window.devicePixelRatio) / window.devicePixelRatio;

/** The ones in `el` that are in sight, measured from the corner of `view` */
export function monthsIn(el: HTMLElement, view: { left: number; top: number; right: number; bottom: number }): Months[] {
  return [...el.querySelectorAll<SVGGElement>("[data-months]")].flatMap((g) => {
    const scene = sceneOf(g);
    const r = g.ownerSVGElement?.getBoundingClientRect();
    if (!scene || !r?.width || r.bottom <= view.top || r.top >= view.bottom) return [];
    const words = new Map<string, Letter[]>();
    for (const text of g.querySelectorAll("text")) {
      const x = text.x.baseVal[0]?.value ?? 0;
      const letters: Letter[] = [];
      let i = 0;
      for (const letter of text.textContent ?? "") {
        const dx = text.getStartPositionOfChar(i).x - x;
        const last = letters.at(-1);
        // what's drawn as one (an emoji of several) stays one
        if (last && last.dx === dx) last.text += letter;
        else letters.push({ text: letter, dx });
        i += letter.length;
      }
      words.set(text.dataset.key!, letters);
    }
    // a drawing starts on a dot of the screen, wherever its box does
    const [dx, dy] = [onDot(r.left) - view.left, onDot(r.top) - view.top];
    return [{ name: g.dataset.months!, scene: movedBy(scene, dx, dy), words, font: getComputedStyle(g).fontFamily, at: { left: dx, top: dy, right: dx + r.width, bottom: dy + r.height } }];
  });
}

/** At most this many grains for what leaves, and as many for what comes, on a phone; twice as many on a wide chart */
const GRAINS = 2600;
/** What's blown around may be this far past the drawing, in px */
const ROOM = 22;
/** What leaves by the left is all there this far past the side of the chart, in px, and gone a little further: the scale's numbers are there */
const EDGE = [5, 9] as const;
/** By the right there's only the card's own edge */
const PAST = 9;

interface Grain extends Speck {
  start: number;
  long: number;
  dx: number;
  dy: number;
  size: number;
}

/** Draws them as they're at each moment, from the corner of the stage at `place` */
export function glide(was: Months | undefined, is: Months | undefined, place: { left: number; top: number; width: number; height: number }) {
  const [p, q] = [was ?? is!, is ?? was!];
  const a: MonthScene = was?.scene ?? { ...p.scene, marks: [] };
  const b: MonthScene = is?.scene ?? { ...q.scene, marks: [] };
  // with what's blown past its sides
  const box = { left: Math.floor(Math.min(p.at.left, q.at.left) - ROOM), top: Math.floor(Math.max(place.top, Math.min(p.at.top, q.at.top) - ROOM)) };
  const width = Math.ceil(Math.max(p.at.right, q.at.right) + ROOM) - box.left;
  const height = Math.ceil(Math.min(place.top + place.height, Math.max(p.at.bottom, q.at.bottom) + ROOM)) - box.top;
  const scale = Math.min(3, window.devicePixelRatio || 1);
  const canvas = canvasOf(width, Math.max(1, height), scale);
  Object.assign(canvas.style, { position: "absolute", left: `${box.left - place.left}px`, top: `${box.top - place.top}px` });
  const ctx = canvas.getContext("2d")!;
  const layer = canvasOf(width, Math.max(1, height), scale);
  const over = layer.getContext("2d")!;

  const paint = (to: CanvasRenderingContext2D, some: Drawn[]) => {
    to.lineCap = to.lineJoin = "round";
    for (const d of some) {
      if (d.alpha === 0) continue;
      to.globalAlpha = d.alpha ?? 1;
      if (isWords(d)) {
        const from = d.side ? q : p;
        to.font = `${d.weight} ${d.size}px ${from.font}`;
        to.fillStyle = d.color;
        for (const l of from.words.get(d.key) ?? []) to.fillText(l.text, d.x + l.dx, d.y);
        continue;
      }
      const path = new Path2D(d.d);
      if (d.fill) {
        if (typeof d.fillAlpha === "object") {
          const fade = to.createLinearGradient(0, d.fillAlpha.y1, 0, d.fillAlpha.y2);
          fade.addColorStop(0, withAlpha(d.fill, d.fillAlpha.from));
          fade.addColorStop(1, withAlpha(d.fill, d.fillAlpha.to));
          to.fillStyle = fade;
        } else {
          to.globalAlpha *= d.fillAlpha ?? 1;
          to.fillStyle = d.fill;
        }
        to.fill(path);
        to.globalAlpha = d.alpha ?? 1;
      }
      if (d.stroke) {
        to.strokeStyle = d.stroke;
        to.lineWidth = d.width ?? 1;
        to.setLineDash(d.dash ? d.dash.split(" ").map(Number) : []);
        to.stroke(path);
      }
    }
  };
  const place2 = (to: CanvasRenderingContext2D, by = scale) => to.setTransform(by, 0, 0, by, -box.left * by, -box.top * by);

  const sides = ([0, 1] as const).map((side) => {
    const own = side ? b : a;
    const away = awayFrom(a, b, side);
    const first = between(a, b, side);
    const some = side ? first.come : first.gone;
    const most = Math.round(GRAINS * Math.min(2, Math.max(1, width / 450)));
    // the way it's blown: out, past the side it leaves by, or in from it
    const middle = (own.left + own.right) / 2;
    /** `far`: words are blown only as far as it can still be told what they were */
    const grainOf = (s: Speck, far: number): Grain => {
      const out = s.x < middle ? -1 : 1;
      const long = 0.26 + Math.random() * 0.12;
      const start = startOf(side, away(s.x)) + (side ? -0.06 : 0) + Math.random() * 0.1;
      return { ...s, start: Math.min(start, 0.97 - long), long, dx: out * far * (2 + Math.random() * 26), dy: far * (6 - Math.random() * 30), size: far < 1 ? 0.8 + Math.random() * 0.6 : 1 + Math.random() * 0.9 };
    };
    const grains = [...specksOf(some.filter((d) => !isWords(d)), most).map((s) => grainOf(s, 1)), ...specksOf(some.filter(isWords), most / 3).map((s) => grainOf(s, 0.35))];
    const stops = Array.from({ length: 25 }, (_, i) => i / 24);
    return { side, own, away, grains, stops };
  });

  function specksOf(some: Drawn[], most: number): Speck[] {
    if (!some.length) return [];
    const plain = canvasOf(width, Math.max(1, height), 1);
    const on = plain.getContext("2d", { willReadFrequently: true })!;
    place2(on, 1);
    paint(on, some);
    const { data, width: row } = on.getImageData(0, 0, plain.width, plain.height);
    plain.width = plain.height = 0;
    const lit: number[] = [];
    for (let i = 3; i < data.length; i += 4) if (data[i] > 16) lit.push(i - 3);
    const share = most / Math.max(1, lit.length);
    return lit
      // what's hardly seen (the area under a line) has fewer
      .filter((i) => Math.random() < share * (0.35 + data[i + 3] / 255))
      .map((i) => ({ x: ((i / 4) % row) + box.left, y: Math.floor(i / 4 / row) + box.top, r: data[i], g: data[i + 1], b: data[i + 2], a: data[i + 3] / 255 }));
  }

  const right = Math.max(a.right, b.right);
  // (without numbers beside it, a narrow one has nothing to keep clear of)
  const left = [a, b].some((s) => s.marks.some((m) => m.kind === "scale")) ? Math.min(a.left, b.left) : box.left + EDGE[1];
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  const pastLeft = (x: number) => clamp01((x - left + EDGE[1]) / (EDGE[1] - EDGE[0]));
  const pastRight = (x: number) => clamp01(1 - (x - right) / PAST);

  const draw = (t: number) => {
    const e = travelled(t);
    const now = between(a, b, e, turned(t));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const top of [false, true]) {
      const level = (some: Drawn[]) => some.filter((d) => (isWords(d) || !!d.over) === top);
      for (const { side, own, away, stops } of sides) {
        const some = level(side ? now.come : now.gone);
        if (!some.length) continue;
        const { sx, tx } = carried(a, b, side, e);
        const [first, last] = [own.left * sx + tx, own.right * sx + tx];
        // as much of each month as there is of it by now, and nothing past the sides of the chart
        const shown = stops.map((at) => {
          // (what's written beside the end of a chart is past its right when it's at rest)
          return seenOf(side, away(own.left + (own.right - own.left) * at), t) * pastRight(first + (last - first) * at);
        });
        if (Math.max(...shown) < 0.01) continue;
        over.setTransform(1, 0, 0, 1, 0, 0);
        over.globalCompositeOperation = "source-over";
        over.clearRect(0, 0, layer.width, layer.height);
        place2(over);
        paint(over, some);
        const mask = over.createLinearGradient(first, 0, last, 0);
        stops.forEach((at, i) => mask.addColorStop(at, `rgb(0 0 0 / ${shown[i]})`));
        over.globalCompositeOperation = "destination-in";
        over.globalAlpha = 1;
        over.fillStyle = mask;
        over.fillRect(box.left, box.top, width, height);
        const edge = over.createLinearGradient(left - EDGE[1], 0, left - EDGE[0], 0);
        edge.addColorStop(0, "rgb(0 0 0 / 0)");
        edge.addColorStop(1, "rgb(0 0 0 / 1)");
        over.fillStyle = edge;
        over.fillRect(box.left, box.top, width, height);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.drawImage(layer, 0, 0);
      }
      place2(ctx);
      paint(ctx, level(now.both));
    }
    for (const { side, own, grains } of sides) {
      const { sx, tx, sy, ty, under } = carried(a, b, side, e);
      for (const g of grains) {
        const n = (t - g.start) / g.long;
        if (n <= 0 || n >= 1) continue;
        const off = side ? (1 - n) ** 2 : n ** 1.6;
        const x = g.x * sx + tx + g.dx * off;
        const seen = pastLeft(x);
        if (!seen) continue;
        ctx.globalAlpha = g.a * seen * (side ? Math.min(1, n * 2) * Math.min(1, (1 - n) * 5) : Math.min(1, n * 12) * (1 - n));
        ctx.fillStyle = `rgb(${g.r},${g.g},${g.b})`;
        ctx.fillRect(x, (g.y > own.foot + 2 ? g.y + under : g.y * sy + ty) + g.dy * off, g.size, g.size);
      }
    }
  };
  return { canvases: [canvas, layer], el: canvas, draw };
}

/** "#rrggbb" with how much of it is seen */
const withAlpha = (color: string, alpha: number) => `${color}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;
