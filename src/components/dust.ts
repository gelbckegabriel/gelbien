import type { Place, Speck } from "@/lib/dust";

/**
 * What's written on a side of a ticket, read off the page so that it can come apart (slide-over.ts): each text, icon
 * and small shape is drawn again on a canvas, letter by letter where the browser put it, and the grains are that
 * canvas's own dots. What's the same in the same place on both sides doesn't move.
 */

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
  /** where it is, from the corner of the view */
  at: Place;
  /** it's on the copy behind the words already, which is what shows it */
  behind?: boolean;
  /** a whole chart, which is sand of its own (pour.ts) */
  chart?: boolean;
  /** what it goes by on both sides, when it isn't in the same place there (`data-becomes`) */
  becomes?: string;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

const meet = (a: Box, b: Box): Box => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
const empty = (b: Box) => b.right - b.left < 1 || b.bottom - b.top < 1;
const within = (a: Box, b: Box) => a.left >= b.left - 1 && a.top >= b.top - 1 && a.right <= b.right + 1 && a.bottom <= b.bottom + 1;
const inside = (b: Box, by: number): Box => ({ left: b.left + by, top: b.top + by, right: b.right - by, bottom: b.bottom - by });
const near = (n: number) => Math.round(n * 2) / 2;
const nameOf = (el: Element) => el.closest<HTMLElement>("[data-becomes]")?.dataset.becomes;
const number = (el: Element, name: string) => Number(el.getAttribute(name)) || 0;

/** How round its corners are, never more than half of it */
const cornersOf = (r: DOMRect, style: CSSStyleDeclaration) => Math.min(parseFloat(style.borderTopLeftRadius) || 0, r.width / 2, r.height / 2);

export const SHAPES = "path, circle, ellipse, rect, line, polyline, polygon";
/** One of an icon's shapes */
export function outline(el: Element): Path2D {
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

export const canvasOf = (width: number, height: number, scale: number) => {
  const canvas = document.createElement("canvas");
  Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` });
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  return canvas;
};

/** Something large enough to be a drawing (a chart), not a shape among the words */
export const isLarge = (r: DOMRect) => r.width > SMALL || r.height > SMALL;

/**
 * What's written in `side` and seen inside `view` (on the screen), measured from its corner: words, icons and small
 * shapes, and which charts there are. Panels and lines aren't dust: there's a copy of them behind the words. `between` is
 * a page that goes under the app's bars, and where they leave it to be seen.
 */
export function marksOf(side: HTMLElement, view: Box, between?: { page: Element; top: number; bottom: number }): Mark[] {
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
    if (!dust || empty(meet(box, clip))) return;
    const cut = within(box, clip) ? null : clip;
    // only what reaches into the corners is cut by them
    const { round } = clip;
    const cornered = round && !within(box, inside(round.box, round.by * 0.3)) ? round : null;
    marks.push({
      key: [what, near(x(box.left)), near(y(box.top)), near(box.right - box.left), near(box.bottom - box.top), alpha.toFixed(2)].join("|"),
      of,
      dust,
      becomes: nameOf(of),
      at: { left: x(box.left), top: y(box.top), right: x(box.right), bottom: y(box.bottom) },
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
    // a chart's labels (one that goes by months is moved by itself, with them: glide.ts)
    const byMonths = svg.querySelector("[data-months]");
    for (const text of svg.querySelectorAll("text, tspan")) {
      if (byMonths?.contains(text)) continue;
      const style = getComputedStyle(text);
      for (const node of text.childNodes) if (node instanceof Text && node.data.trim()) readText(node, style, fontOf(style), clip, alpha * Number(style.opacity), style.fill);
    }
    if (byMonths) return;
    if (isLarge(r)) {
      // the ids of its colours are other ones each time it's put on the page
      if (!empty(meet(r, clip))) marks.push({ key: ["chart", svg.innerHTML.replace(/(id="|url\(#)[^")]*/g, "$1"), near(x(r.left)), near(y(r.top)), near(r.width), near(r.height)].join("|"), of: svg, dust: false, chart: true, becomes: nameOf(svg), at: { left: x(r.left), top: y(r.top), right: x(r.right), bottom: y(r.bottom) }, draw: () => {} });
      return;
    }
    const scale = r.width / (svg.clientWidth || r.width);
    const shapes = [...svg.querySelectorAll<SVGGeometryElement>(SHAPES)].flatMap((el) => {
      const s = getComputedStyle(el);
      const at = el.getCTM();
      // a gradient is only for what's large
      const paint = (color: string) => (color === "none" || color.startsWith("url") ? null : color);
      const [fill, stroke] = [paint(s.fill), paint(s.stroke)];
      return at && (fill || stroke) ? [{ path: outline(el), at, fill, stroke, width: parseFloat(s.strokeWidth) || 1, alpha: Number(s.opacity) }] : [];
    });
    add(svg, `${svg.innerHTML}|${shapes.map((s) => `${s.fill}${s.stroke}`).join()}`, r, clip, alpha, true, (ctx) => {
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
      }, { behind: true });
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
    }, { behind: true });
  };

  const walk = (el: Element, seen: Clip, faded: number) => {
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

/** What's the same in the same place before and after, and what isn't, each as it was and as it is. An element stays whole or not at all. */
export function changesBetween(was: Mark[], now: Mark[]) {
  const whole = (marks: Mark[], same: Set<string>) => {
    const others = new Set(marks.filter((m) => !m.behind && !same.has(m.key)).map((m) => m.of));
    return marks.filter((m) => same.has(m.key) && (m.behind || !others.has(m.of)));
  };
  const stay = whole(now, new Set(was.map((m) => m.key)));
  const keys = new Set(stay.map((m) => m.key));
  const seen = (marks: Mark[]) => marks.filter((m) => !m.behind);
  const changed = (marks: Mark[]) => marks.filter((m) => !keys.has(m.key));
  return { stay: { was: seen(whole(was, keys)), now: seen(stay) }, changed: { was: changed(was), now: changed(now) } };
}

/** Some marks that make one thing, and where that is */
export interface Group {
  at: Place;
  marks: Mark[];
}

const around = (a: Place, b: Place): Place => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) });
const together = (marks: Mark[]): Group => ({ at: marks.map((m) => m.at).reduce(around), marks });

/** Whole words out of some marks: the ones on the same line, one right after the other, and what's drawn over something */
export function wordsOf(marks: Mark[]): Group[] {
  const words: Group[] = [];
  for (const m of [...marks].sort((a, b) => a.at.left - b.at.left)) {
    const { at } = m;
    const i = words.findIndex(({ at: w }) => {
      const over = Math.min(w.bottom, at.bottom) - Math.max(w.top, at.top);
      const tall = Math.min(w.bottom - w.top, at.bottom - at.top);
      // as close as a sign is to its amount: chips side by side are words of their own
      return over > tall * 0.6 && at.left - w.right < tall * 0.16;
    });
    if (i < 0) words.push({ at, marks: [m] });
    else words[i] = { at: around(words[i].at, at), marks: [...words[i].marks, m] };
  }
  return words;
}

/** What's somewhere else on the other side, by its name on both (`data-becomes`): an amount goes to where it is there, however far */
export function namedIn(marks: Mark[]): Map<string, Group> {
  const all = new Map<string, Mark[]>();
  for (const m of marks) if (m.dust && m.becomes) all.set(m.becomes, [...(all.get(m.becomes) ?? []), m]);
  return new Map([...all].map(([name, some]) => [name, together(some)]));
}

/** One of the things to pick from at the top of a form (`data-picks`): its icon, and its name where there's room for one */
export interface Choice {
  icon?: Group;
  name?: Group;
  picked: boolean;
}

/** The ones there are among some marks, in their order. Read while they're on the page: which one is picked changes. */
export function picksIn(marks: Mark[]): Choice[] {
  const picks = new Map<Element, { icon: Mark[]; name: Mark[] }>();
  for (const m of marks) {
    const button = m.dust && m.of.closest("[data-picks]") && m.of.closest("button");
    if (!button) continue;
    const mine = picks.get(button) ?? { icon: [], name: [] };
    picks.set(button, mine);
    const written = [...m.of.childNodes].some((n) => n instanceof Text && n.data.trim());
    mine[written ? "name" : "icon"].push(m);
  }
  const place = (button: Element) => [...button.parentElement!.children].indexOf(button);
  return [...picks]
    .sort(([a], [b]) => place(a) - place(b))
    .map(([button, { icon, name }]) => ({ icon: icon.length ? together(icon) : undefined, name: name.length ? together(name) : undefined, picked: button.ariaChecked === "true" }));
}

/** The dots some groups are made of: all of them, or as large a part of each as makes `most` */
export function specksOf(groups: Group[], width: number, height: number, most: number): Speck[][] {
  if (!groups.length) return [];
  const ctx = canvasOf(width, height, 1).getContext("2d", { willReadFrequently: true })!;
  for (const g of groups) for (const m of g.marks) m.draw(ctx);
  const { data, width: row, height: rows } = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.canvas.width = ctx.canvas.height = 0;
  const lit = groups.map(({ at }) => {
    const dots: number[] = [];
    for (let y = Math.max(0, Math.floor(at.top)); y < Math.min(rows, at.bottom); y++)
      for (let x = Math.max(0, Math.floor(at.left)); x < Math.min(row, at.right); x++) {
        const i = (y * row + x) * 4;
        // what's as dark as the paper wouldn't be seen
        if (data[i + 3] > 40 && Math.max(data[i], data[i + 1], data[i + 2]) * data[i + 3] > 50 * 255) dots.push(i);
      }
    return dots;
  });
  const share = most / lit.reduce((n, dots) => n + dots.length, 1);
  return lit.map((dots) => (share < 1 ? dots.filter(() => Math.random() < share) : dots).map((i) => ({ x: (i / 4) % row, y: Math.floor(i / 4 / row), r: data[i], g: data[i + 1], b: data[i + 2], a: data[i + 3] / 255 })));
}
