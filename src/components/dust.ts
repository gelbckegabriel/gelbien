import { grainsBetween, placeGrain, type Grain, type Speck, type Spot } from "@/lib/dust";

/**
 * What's written on a side of a ticket, read off the page so that it can come apart (slide-over.ts): each text, icon
 * and small shape is drawn again on a canvas, letter by letter where the browser put it, and the grains are that
 * canvas's own dots. What's the same in the same place on both sides doesn't move.
 */

/** At most this many grains on a phone, and as many again on a ticket three times as wide */
const GRAINS = 2600;
/** Of the dots something is made of, how many become grains: little changing raises little dust */
const SHARE = 0.4;
/** A shape taller or wider than this isn't dust: a panel, a line across the ticket */
const SMALL = 76;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** What's seen of something, cut by all it's in; `round`, the nearest of them with round corners */
interface Clip extends Box {
  round?: { box: Box; by: number };
}

export interface Mark {
  /** the same thing, looking the same, in the same place */
  key: string;
  /** what it was read off, and the colour it was written in then */
  of: Element;
  ink?: string;
  dust: boolean;
  /** it's on the copy behind the words already: while it's the same on both sides, that's what shows it */
  behind?: boolean;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

const meet = (a: Box, b: Box): Box => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
const empty = (b: Box) => b.right - b.left < 1 || b.bottom - b.top < 1;
const within = (a: Box, b: Box) => a.left >= b.left - 1 && a.top >= b.top - 1 && a.right <= b.right + 1 && a.bottom <= b.bottom + 1;
const inside = (b: Box, by: number): Box => ({ left: b.left + by, top: b.top + by, right: b.right - by, bottom: b.bottom - by });
const near = (n: number) => Math.round(n * 2) / 2;
const number = (el: Element, name: string) => Number(el.getAttribute(name)) || 0;

/** How round its corners are, never more than half of it */
const cornersOf = (r: DOMRect, style: CSSStyleDeclaration) => Math.min(parseFloat(style.borderTopLeftRadius) || 0, r.width / 2, r.height / 2);

const SHAPES = "path, circle, ellipse, rect, line, polyline, polygon";
/** One of an icon's shapes */
function outline(el: Element): Path2D {
  if (el.localName === "path") return new Path2D(el.getAttribute("d") ?? "");
  const path = new Path2D();
  const n = (name: string) => number(el, name);
  if (el.localName === "circle") path.arc(n("cx"), n("cy"), n("r"), 0, 7);
  else if (el.localName === "ellipse") path.ellipse(n("cx"), n("cy"), n("rx"), n("ry"), 0, 0, 7);
  else if (el.localName === "rect") path.roundRect(n("x"), n("y"), n("width"), n("height"), n("rx"));
  else if (el.localName === "line") {
    path.moveTo(n("x1"), n("y1"));
    path.lineTo(n("x2"), n("y2"));
  } else {
    const points = (el.getAttribute("points") ?? "").trim().split(/[\s,]+/).map(Number);
    for (let i = 0; i + 1 < points.length; i += 2) path.lineTo(points[i], points[i + 1]);
    if (el.localName === "polygon") path.closePath();
  }
  return path;
}

const canvasOf = (width: number, height: number, scale: number) => {
  const canvas = document.createElement("canvas");
  Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` });
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  return canvas;
};

/** Something large enough to be a drawing (a chart), not a shape among the words */
export const isLarge = (r: DOMRect) => r.width > SMALL || r.height > SMALL;

/**
 * Everything seen of `side` inside `view` (on the screen), measured from its corner. What matches `but` is left out;
 * `wordsOnly` leaves out what's no dust either (panels, lines, charts), when there's a copy of it behind the words.
 * `between` is a page that goes under the app's bars, and where they leave it to be seen.
 */
export function marksOf(side: HTMLElement, view: Box, { but, wordsOnly, between }: { but?: string; wordsOnly?: boolean; between?: { page: Element; top: number; bottom: number } } = {}): Mark[] {
  const marks: Mark[] = [];
  const range = document.createRange();
  const ruler = canvasOf(1, 1, 1).getContext("2d")!;
  /** a font's height over the line its letters stand on, and all of it */
  const fonts = new Map<string, { up: number; tall: number }>();
  const heights = (font: string) => {
    let known = fonts.get(font);
    if (!known) {
      ruler.font = font;
      const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = ruler.measureText("x");
      fonts.set(font, (known = { up, tall: up + down }));
    }
    return known;
  };
  const x = (n: number) => n - view.left;
  const y = (n: number) => n - view.top;

  const add = (of: Element, what: string, box: Box, clip: Clip, alpha: number, dust: boolean, draw: Mark["draw"], more?: Pick<Mark, "ink" | "behind">) => {
    if ((wordsOnly && !dust) || empty(meet(box, clip))) return;
    const cut = within(box, clip) ? null : clip;
    // only what reaches into the corners is cut by them
    const { round } = clip;
    const cornered = round && !within(box, inside(round.box, round.by * 0.3)) ? round : null;
    marks.push({
      key: [what, near(x(box.left)), near(y(box.top)), near(box.right - box.left), near(box.bottom - box.top), alpha.toFixed(2)].join("|"),
      of,
      dust,
      ...more,
      draw: (ctx) => {
        ctx.save();
        ctx.globalAlpha = alpha;
        if (cut) {
          ctx.beginPath();
          ctx.rect(x(cut.left), y(cut.top), cut.right - cut.left, cut.bottom - cut.top);
          ctx.clip();
        }
        if (cornered) {
          const { box: b, by } = cornered;
          ctx.beginPath();
          ctx.roundRect(x(b.left), y(b.top), b.right - b.left, b.bottom - b.top, by);
          ctx.clip();
        }
        draw(ctx);
        ctx.restore();
      },
    });
  };

  const addText = (of: Element, letters: { text: string; left: number; top: number; height: number }[], box: Box, font: string, color: string, clip: Clip, alpha: number) => {
    const { up, tall } = heights(font);
    add(of, `${letters.map((l) => l.text).join("")}|${font}|${color}`, box, clip, alpha, true, (ctx) => {
      ctx.font = font;
      ctx.fillStyle = color;
      for (const l of letters) ctx.fillText(l.text, x(l.left), y(l.top) + (l.height - tall) / 2 + up);
    }, { ink: color });
  };

  const readText = (node: Text, style: CSSStyleDeclaration, font: string, clip: Clip, alpha: number, color = style.color) => {
    const letters: Parameters<typeof addText>[1] = [];
    const box: Box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    let at = 0;
    for (const letter of node.data) {
      range.setStart(node, at);
      range.setEnd(node, (at += letter.length));
      if (!letter.trim()) continue;
      const r = range.getBoundingClientRect();
      if (!r.width) continue;
      letters.push({ text: style.textTransform === "uppercase" ? letter.toUpperCase() : letter, left: r.left, top: r.top, height: r.height });
      box.left = Math.min(box.left, r.left);
      box.top = Math.min(box.top, r.top);
      box.right = Math.max(box.right, r.right);
      box.bottom = Math.max(box.bottom, r.bottom);
    }
    if (letters.length) addText(node.parentElement!, letters, box, font, color, clip, alpha);
  };

  /** What's typed in a field, or its placeholder: where its letters are can't be asked, so it's worked out */
  const readField = (field: HTMLInputElement | HTMLTextAreaElement, r: DOMRect, style: CSSStyleDeclaration, font: string, clip: Clip, alpha: number) => {
    const text = (field.value || field.placeholder).split("\n")[0];
    if (!text || ["checkbox", "radio", "range", "file"].includes(field.type)) return;
    const color = field.value ? style.color : getComputedStyle(field, "::placeholder").color;
    const { tall } = heights(font);
    ruler.font = font;
    const wide = ruler.measureText(text).width;
    const inner = { left: r.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth), right: r.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth) };
    const left = style.textAlign === "center" ? (inner.left + inner.right - wide) / 2 : style.textAlign === "right" || style.textAlign === "end" ? inner.right - wide : inner.left;
    const top = field.localName === "textarea" ? r.top + parseFloat(style.paddingTop) : (r.top + r.bottom - tall) / 2;
    addText(field, [{ text, left, top, height: tall }], { left, top, right: left + wide, bottom: top + tall }, font, color, { ...meet(clip, { ...inner, top: r.top, bottom: r.bottom }), round: clip.round }, alpha);
  };

  const fontOf = (style: CSSStyleDeclaration) => `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;

  const readIcon = (svg: SVGSVGElement, r: DOMRect, clip: Clip, alpha: number) => {
    // a chart's labels
    for (const text of svg.querySelectorAll("text, tspan")) {
      const style = getComputedStyle(text);
      for (const node of text.childNodes) if (node instanceof Text && node.data.trim()) readText(node, style, fontOf(style), clip, alpha * Number(style.opacity), style.fill);
    }
    if (wordsOnly && isLarge(r)) return;
    const scale = r.width / (svg.clientWidth || r.width);
    const shapes = [...svg.querySelectorAll<SVGGeometryElement>(SHAPES)].flatMap((el) => {
      const s = getComputedStyle(el);
      const at = el.getCTM();
      // a gradient is only for what's large
      const paint = (color: string) => (color === "none" || color.startsWith("url") ? null : color);
      const [fill, stroke] = [paint(s.fill), paint(s.stroke)];
      return at && (fill || stroke) ? [{ path: outline(el), at, fill, stroke, width: parseFloat(s.strokeWidth) || 1, alpha: Number(s.opacity) }] : [];
    });
    const small = !isLarge(r);
    add(svg, `${svg.innerHTML}|${shapes.map((s) => `${s.fill}${s.stroke}`).join()}`, r, clip, alpha, small, (ctx) => {
      ctx.translate(x(r.left), y(r.top));
      ctx.scale(scale, scale);
      ctx.lineCap = ctx.lineJoin = "round";
      for (const s of shapes) {
        ctx.save();
        ctx.globalAlpha *= s.alpha;
        ctx.transform(s.at.a, s.at.b, s.at.c, s.at.d, s.at.e, s.at.f);
        if (s.fill) {
          ctx.fillStyle = s.fill;
          ctx.fill(s.path);
        }
        if (s.stroke) {
          ctx.strokeStyle = s.stroke;
          ctx.lineWidth = s.width;
          ctx.stroke(s.path);
        }
        ctx.restore();
      }
    }, { ink: getComputedStyle(svg).color });
  };

  const SIDES = ["Top", "Right", "Bottom", "Left"] as const;
  const readBox = (of: Element, r: DOMRect, style: CSSStyleDeclaration, clip: Clip, alpha: number) => {
    const [w, h] = [r.width, r.height];
    const round = cornersOf(r, style);
    const small = !isLarge(r);
    if (!/^(transparent|rgba\(0, 0, 0, 0\))$/.test(style.backgroundColor)) {
      const color = style.backgroundColor;
      add(of, `fill|${color}|${round}`, r, clip, alpha, small, (ctx) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x(r.left), y(r.top), w, h, round);
        ctx.fill();
      }, { behind: wordsOnly });
    }
    const lines = SIDES.map((side) => ({ side, width: style[`border${side}Style`] === "none" ? 0 : parseFloat(style[`border${side}Width`]), color: style[`border${side}Color`] })).filter((l) => l.width > 0);
    if (!lines.length) return;
    const dashed = style.borderTopStyle === "dashed";
    const [{ width, color }] = lines;
    // all around it: a chip, a disc
    const ring = lines.length === 4;
    add(of, `line|${lines.map((l) => `${l.side}${l.width}${l.color}`).join()}|${round}`, r, clip, alpha, ring && !dashed && h <= SMALL && round > 6, (ctx) => {
      if (dashed) ctx.setLineDash([4, 4]);
      if (ring) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.roundRect(x(r.left) + width / 2, y(r.top) + width / 2, w - width, h - width, Math.max(0, round - width / 2));
        return ctx.stroke();
      }
      for (const l of lines) {
        ctx.fillStyle = l.color;
        if (l.side === "Top" || l.side === "Bottom") ctx.fillRect(x(r.left), y(l.side === "Top" ? r.top : r.bottom - l.width), w, l.width);
        else ctx.fillRect(x(l.side === "Left" ? r.left : r.right - l.width), y(r.top), l.width, h);
      }
    }, { behind: wordsOnly });
  };

  const walk = (el: Element, seen: Clip, faded: number) => {
    if (but && el.matches(but)) return;
    const over: Clip = el === between?.page ? { ...seen, top: Math.max(seen.top, between.top), bottom: Math.min(seen.bottom, between.bottom) } : seen;
    const style = getComputedStyle(el);
    const alpha = el === side ? 1 : faded * Number(style.opacity);
    if (style.display === "none" || style.visibility === "hidden" || alpha < 0.05) return;
    const r = el.getBoundingClientRect();
    // out of sight (what has no size of its own may still have something in it)
    if (r.width && r.height && empty(meet(r, over))) return;
    if (el instanceof SVGSVGElement) return readIcon(el, r, over, alpha);
    readBox(el, r, style, over, alpha);
    const by = cornersOf(r, style);
    const clip: Clip = style.overflowX === "visible" && style.overflowY === "visible" ? over : { ...meet(over, r), round: by ? { box: r, by } : over.round };
    if (empty(clip)) return;
    const font = fontOf(style);
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return readField(el, r, style, font, clip, alpha);
    for (const child of el.childNodes) {
      if (child instanceof Element) walk(child, clip, alpha);
      else if (child instanceof Text && child.data.trim()) readText(child, style, font, clip, alpha);
    }
  };
  walk(side, view, 1);
  return marks;
}

/** Some of the dots `marks` are made of, any of them: at most `most`, and never more than a share of them */
function specksOf(marks: Mark[], width: number, height: number, most: number): { all: number; pick: (count: number) => Speck[] } {
  const ctx = canvasOf(width, height, 1).getContext("2d", { willReadFrequently: true })!;
  for (const m of marks) m.draw(ctx);
  const { data } = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  const lit: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    // what's as dark as the paper wouldn't be seen
    if (a > 60 && Math.max(data[i], data[i + 1], data[i + 2]) * a > 60 * 255) lit.push(i);
  }
  const row = ctx.canvas.width;
  ctx.canvas.width = ctx.canvas.height = 0;
  return {
    all: Math.min(most, Math.ceil(lit.length * SHARE)),
    pick: (count) => {
      const n = Math.min(count, lit.length);
      for (let i = 0; i < n; i++) {
        const j = i + Math.floor(Math.random() * (lit.length - i));
        [lit[i], lit[j]] = [lit[j], lit[i]];
      }
      return lit.slice(0, n).map((i) => ({ x: (i / 4) % row, y: Math.floor(i / 4 / row), r: data[i], g: data[i + 1], b: data[i + 2], a: data[i + 3] / 255 }));
    },
  };
}

/**
 * What's the same before and after stays, and the rest is dust on its way from one to the other: a layer as large as the
 * view, for over them, drawn at each moment by `draw` (0–1). What stays is given to `keep`, as it was and as it is, or
 * without it drawn on a layer of its own (`still`), for under both sides.
 */
export function dustBetween(was: Mark[], now: Mark[], width: number, height: number, keep?: { was?: (m: Mark) => void; now: (m: Mark) => void }) {
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const dust = canvasOf(width, height, scale);
  const before = new Set(was.map((m) => m.key));
  // an element stays whole or not at all
  const whole = (marks: Mark[], same: Set<string>) => {
    const others = new Set(marks.filter((m) => !m.behind && !same.has(m.key)).map((m) => m.of));
    return marks.filter((m) => same.has(m.key) && (m.behind || !others.has(m.of)));
  };
  const stay = whole(now, before);
  const stays = new Set(stay.map((m) => m.key));

  let still: HTMLCanvasElement | null = null;
  if (keep) {
    for (const m of stay) if (!m.behind) keep.now(m);
    if (keep.was) for (const m of whole(was, stays)) if (!m.behind) keep.was(m);
  } else {
    still = canvasOf(width, height, scale);
    const under = still.getContext("2d")!;
    under.scale(scale, scale);
    for (const m of stay) m.draw(under);
  }

  const most = GRAINS * Math.min(2, Math.max(1, width / 500));
  const from = specksOf(was.filter((m) => m.dust && !stays.has(m.key)), width, height, most);
  const to = specksOf(now.filter((m) => m.dust && !stays.has(m.key)), width, height, most);
  const grains: Grain[] = grainsBetween(from.pick(from.all), to.pick(to.all), width);

  const ctx = dust.getContext("2d")!;
  const spot: Spot = { x: 0, y: 0, way: 0, seen: 0 };
  const mix = (a: number, b: number) => Math.round(a + (b - a) * spot.way);
  const draw = (t: number) => {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const g of grains) {
      placeGrain(g, t, spot);
      if (spot.seen < 0.02) continue;
      ctx.globalAlpha = spot.seen;
      ctx.fillStyle = `rgb(${mix(g.from.r, g.to.r)},${mix(g.from.g, g.to.g)},${mix(g.from.b, g.to.b)})`;
      ctx.fillRect(spot.x, spot.y, g.size, g.size);
    }
  };
  return { still, dust, draw, grains: grains.length };
}
