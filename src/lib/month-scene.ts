/**
 * A chart that goes by months, said as what's in each of them: it's drawn from this (charts/month-drawing.tsx), and it's
 * what it changes by when the months do (components/glide.ts). Each month goes to its own place in the new one, as if the
 * line of time was pulled or squeezed under it; only the ones that leave or come are dust. Pure.
 */
import { monthsBetween } from "./utils";

/** What one thing is before and after: the same `key`. `month`: whose it is, and `dx` how far from the middle of it. */
interface Of {
  key: string;
}
interface InMonth extends Of {
  month: string;
  dx?: number;
}

/** A line across, or a number beside it: on the scale, not of a month */
export interface Rule extends Of {
  kind: "rule";
  y: number;
  color: string;
}
export interface Scale extends Of {
  kind: "scale";
  x: number;
  y: number;
  text: string;
  color: string;
}
export interface Bar extends InMonth {
  kind: "bar";
  /** which of the ones each month has */
  series: string;
  y: number;
  w: number;
  h: number;
  /** how round its top is */
  round: number;
  color: string;
  alpha?: number;
}
export interface Line extends Of {
  kind: "line";
  color: string;
  width: number;
  dash?: string;
  /** from month to month in a curve that never goes past them */
  smooth?: boolean;
  points: { month: string; y: number }[];
}
export interface Area extends Of {
  kind: "area";
  color: string;
  /** how much of it is seen; two: at its top, and at its bottom */
  alpha: number | [number, number];
  points: { month: string; top: number; bottom: number }[];
}
/** A line up from the axis */
export interface Stem extends InMonth {
  kind: "stem";
  y: number;
  to: number;
  color: string;
  dash?: string;
}
export interface Dot extends InMonth {
  kind: "dot";
  y: number;
  r: number;
  fill: string;
  fillAlpha?: number;
  stroke?: string;
  width?: number;
  /** under the months, with a ✓ in it, in the colour around it */
  tick?: boolean;
}
export interface Label extends InMonth {
  kind: "label";
  y: number;
  text: string;
  color: string;
  size: number;
  weight?: number;
  anchor?: "start" | "middle" | "end";
  /** it's beside an amount, not under the months */
  high?: boolean;
}
export type SceneMark = Rule | Scale | Bar | Line | Area | Stem | Dot | Label;

export interface MonthScene {
  /** the first month drawn and the last */
  from: string;
  to: string;
  /** where the middle of the first one is, and how far the next one is from it */
  x: number;
  step: number;
  /** where 0 is, and how much higher one more is, in px (0: it has no scale) */
  zero: number;
  unit: number;
  /** what's drawn by month stays within these; the months' names are under `foot` */
  left: number;
  right: number;
  foot: number;
  marks: SceneMark[];
}

/** Something to draw: a shape as a path, or some words */
export interface Shape {
  key: string;
  d: string;
  fill?: string;
  /** how much of its fill is seen: from `y1` down to `y2` when there are two */
  fillAlpha?: number | { from: number; to: number; y1: number; y2: number };
  stroke?: string;
  width?: number;
  dash?: string;
  alpha?: number;
  /** over the bars and the areas */
  over?: boolean;
}
export interface Words {
  key: string;
  text: string;
  x: number;
  y: number;
  color: string;
  size: number;
  weight: number;
  anchor: "start" | "middle" | "end";
  alpha?: number;
  /** read off the one it was, or the one it is */
  side: 0 | 1;
}
export type Drawn = Shape | Words;
export const isWords = (d: Drawn): d is Words => "text" in d;

const n = (v: number) => Math.round(v * 100) / 100;
const mix = (a: number, b: number, e: number) => a + (b - a) * e;
/** Where the middle of a month is, also one that isn't drawn */
export const middleOf = (s: MonthScene, month: string) => s.x + s.step * monthsBetween(s.from, month);

/** How steep a curve is at each of its points, a month at a time: it goes through all of them and never past one (monotone) */
export function slopes(ys: number[]): number[] {
  if (ys.length < 2) return ys.map(() => 0);
  const by = ys.slice(1).map((y, i) => y - ys[i]);
  const mid = (i: number) => (Math.sign(by[i - 1]) + Math.sign(by[i])) * Math.min(Math.abs(by[i - 1]), Math.abs(by[i]), Math.abs(by[i - 1] + by[i]) / 4);
  const inner = ys.map((_, i) => (i > 0 && i < ys.length - 1 ? mid(i) : 0));
  const end = (i: number, next: number) => (ys.length === 2 ? by[0] : (3 * by[i] - inner[next]) / 2);
  return inner.map((m, i) => (i === 0 ? end(0, 1) : i === ys.length - 1 ? end(i - 1, i - 1) : m));
}

interface At {
  x: number;
  y: number;
  /** how steep it is there, in px a month */
  slope?: number;
}
const through = (points: At[], step: number, start = "M") =>
  points
    .map((p, i) => {
      if (!i) return `${start}${n(p.x)} ${n(p.y)}`;
      const q = points[i - 1];
      if (p.slope === undefined || q.slope === undefined) return `L${n(p.x)} ${n(p.y)}`;
      return `C${n(q.x + step / 3)} ${n(q.y + q.slope / 3)} ${n(p.x - step / 3)} ${n(p.y - p.slope / 3)} ${n(p.x)} ${n(p.y)}`;
    })
    .join("");

const circle = (x: number, y: number, r: number) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;
const column = (x: number, y: number, w: number, h: number, round: number) => {
  const r = Math.max(0, Math.min(round, w / 2, h));
  return `M${n(x)} ${n(y + h)}V${n(y + r)}q0 ${n(-r)} ${n(r)} ${n(-r)}H${n(x + w - r)}q${n(r)} 0 ${n(r)} ${n(r)}V${n(y + h)}Z`;
};

/** How it's between two: where the months and the scale are */
interface Camera {
  a: MonthScene;
  b: MonthScene;
  e: number;
  /** they have enough months in common to go from one to the other */
  near: boolean;
  /** 1 when the months it goes to are later */
  way: 1 | -1;
}

/** Months in both, in months */
const shared = (a: MonthScene, b: MonthScene) => monthsBetween(a.from > b.from ? a.from : b.from, a.to < b.to ? a.to : b.to) + 1;
const long = (s: MonthScene) => monthsBetween(s.from, s.to) + 1;
/** With less than this in common it isn't the same stretch of time any more */
const ENOUGH = 1 / 3;
/** How far those go instead, in px */
const DRIFT = 26;

const cameraOf = (a: MonthScene, b: MonthScene, e: number): Camera => ({ a, b, e, near: shared(a, b) >= Math.min(long(a), long(b)) * ENOUGH - 1e-9, way: b.to >= a.to ? 1 : -1 });

/** Where a month's middle is, for what's in only one of the two (`side`) or in both */
const acrossOf = ({ a, b, e, near, way }: Camera, month: string, side?: 0 | 1) => {
  if (near || side === undefined) return mix(middleOf(a, month), middleOf(b, month), e);
  return side ? middleOf(b, month) + way * DRIFT * (1 - e) : middleOf(a, month) - way * DRIFT * e;
};

/** Where something at `y` of only one of the two is: it goes with the scale */
const downOf = ({ a, b, e, near }: Camera, y: number, side: 0 | 1) => {
  if (!near || !(a.unit > 0 && b.unit > 0)) return y;
  const [own, other] = side ? [b, a] : [a, b];
  const there = other.zero - ((own.zero - y) / own.unit) * other.unit;
  return side ? mix(there, y, e) : mix(y, there, e);
};

/** The same under the months: that goes with the foot of the chart, not with its scale */
const underOf = ({ a, b, e }: Camera, y: number, side: 0 | 1) => y + mix(a.foot, b.foot, e) - (side ? b : a).foot;

/** A number of the scale that isn't in the other one goes before it's out of the chart, in px */
const OUT = 14;

/** What's drawn on the way from one to the other, in three: what's in both, and what's only in the one it was or the one it is */
export interface Between {
  both: Drawn[];
  gone: Drawn[];
  come: Drawn[];
}

/**
 * The drawing `e` of the way (0–1) from `a` to `b`. What's in both goes from its place to its place; what's in one only
 * goes with the months and the scale it's on. `f` (0–1): how far what's written another way has turned.
 */
export function between(a: MonthScene, b: MonthScene, e: number, f = e): Between {
  const camera = cameraOf(a, b, e);
  const out: Between = { both: [], gone: [], come: [] };
  const [ours, theirs] = [new Map(a.marks.map((m) => [m.key, m])), new Map(b.marks.map((m) => [m.key, m]))];
  // in the order they're drawn: what's only in the old one is under what takes its place
  const keys = [...ours.keys(), ...[...theirs.keys()].filter((k) => !ours.has(k))];
  /** how wide the bars of each kind are on either side, for the months that are only on the other */
  const like = (s: MonthScene, series: string) => s.marks.find((m): m is Bar => m.kind === "bar" && m.series === series);
  const pairs = keys.flatMap((key): [string, SceneMark | undefined, SceneMark | undefined][] => {
    const [p, q] = [ours.get(key), theirs.get(key)];
    // (today's dot doesn't go to another year: it goes, and there's another one there)
    const apart = !camera.near && p && q && "month" in p && "month" in q && p.month !== q.month;
    return apart ? [[key, p, undefined], [key, undefined, q]] : [[key, p, q]];
  });
  for (const [key, p, q] of pairs) {
    const side: 0 | 1 | undefined = p && q ? undefined : p ? 0 : 1;
    const mark = (p ?? q)!;
    const layer = side === undefined ? out.both : side ? out.come : out.gone;
    /** a measure of it: between the two, or its own */
    const size = <M extends SceneMark>(of: (m: M) => number | undefined, or = 0) => (p && q ? mix(of(p as M) ?? or, of(q as M) ?? or, e) : (of(mark as M) ?? or));
    const y = <M extends SceneMark>(of: (m: M) => number) => (p && q ? mix(of(p as M), of(q as M), e) : downOf(camera, of(mark as M), side!));
    const x = (m: InMonth) => {
      if (p && q) return mix(middleOf(a, (p as InMonth).month) + ((p as InMonth).dx ?? 0), middleOf(b, (q as InMonth).month) + ((q as InMonth).dx ?? 0), e);
      return acrossOf(camera, m.month, side) + (m.dx ?? 0);
    };
    /** what's on the scale isn't of any month: it comes and goes where it is */
    const within = (at: number) => Math.min(1, Math.max(0, 1 - (at - mix(a.foot, b.foot, e)) / OUT));
    const shown = side === undefined ? 1 : side ? f : 1 - f;
    const last = (q ?? p)!;
    switch (mark.kind) {
      case "rule": {
        const [left, right] = [mix(a.left, b.left, e), mix(a.right, b.right, e)];
        const at = y<Rule>((m) => m.y);
        out.both.push({ key, d: `M${n(left)} ${n(at)}H${n(right)}`, stroke: mark.color, width: 1, alpha: shown * within(at) });
        break;
      }
      case "scale":
      case "label": {
        const words = (m: Scale | Label, own: 0 | 1, alpha: number): Words => ({
          key,
          side: own,
          alpha,
          text: m.text,
          x: m.kind === "scale" ? size<Scale>((s) => s.x) : x(m),
          y: side !== undefined && m.kind === "label" && !m.high ? underOf(camera, m.y, side) : y<Scale | Label>((s) => s.y),
          color: m.color,
          size: m.kind === "scale" ? 11 : m.size,
          weight: (m.kind === "label" && m.weight) || 400,
          anchor: m.kind === "scale" ? "end" : (m.anchor ?? "middle"),
        });
        if (p && q) {
          const [was, is] = [p as Scale | Label, q as Scale | Label];
          const same = was.text === is.text && was.color === is.color && (was as Label).weight === (is as Label).weight;
          if (same) out.both.push(words(is, 1, 1));
          else out.both.push(words(was, 0, 1 - f), words(is, 1, f));
        } else if (mark.kind === "scale") out.both.push(words(mark, side!, shown * within(y<Scale>((m) => m.y))));
        else layer.push(words(mark, side!, 1));
        break;
      }
      case "bar": {
        const other = side === undefined ? undefined : like(side ? a : b, mark.series);
        const way = side ? 1 - e : e;
        const w = other ? mix(mark.w, other.w, way) : size<Bar>((m) => m.w);
        const left = other ? acrossOf(camera, mark.month, side) + mix(mark.dx ?? 0, other.dx ?? 0, way) : x(mark);
        const top = y<Bar>((m) => m.y);
        layer.push({ key, d: column(left, top, w, y<Bar>((m) => m.y + m.h) - top, size<Bar>((m) => m.round)), fill: (last as Bar).color, fillAlpha: (last as Bar).alpha ?? 1 });
        break;
      }
      case "line":
      case "area": {
        // every month it has on either side, and the stretches between them: in both, or only in one
        type Point = { month: string; ys: number[]; slope?: number };
        const read = (m?: SceneMark): Point[] => {
          if (m?.kind === "line") {
            const steep = m.smooth ? slopes(m.points.map((v) => v.y)) : [];
            return m.points.map((v, i) => ({ month: v.month, ys: [v.y], slope: steep[i] }));
          }
          return m?.kind === "area" ? m.points.map((v) => ({ month: v.month, ys: [v.top, v.bottom] })) : [];
        };
        const [from, to] = [new Map(read(p).map((v) => [v.month, v])), new Map(read(q).map((v) => [v.month, v]))];
        const months = [...new Set([...from.keys(), ...to.keys()])].sort();
        const ratio = a.unit > 0 && b.unit > 0 && camera.near ? b.unit / a.unit : 1;
        const place = (month: string, own?: 0 | 1) => {
          const [u, v] = [from.get(month), to.get(month)];
          // (a month in both, on a stretch of time that isn't the same any more, is where each has it)
          const both = u && v && (camera.near || own === undefined);
          const one = (own ? v : u) ?? u ?? v!;
          const mine: 0 | 1 = one === v ? 1 : 0;
          const ys = both ? u.ys.map((y0, i) => mix(y0, v.ys[i], e)) : one.ys.map((y0) => downOf(camera, y0, mine));
          const steep = both ? (u.slope === undefined || v.slope === undefined ? undefined : mix(u.slope, v.slope, e)) : one.slope === undefined ? undefined : one.slope * (mine ? mix(1 / ratio, 1, e) : mix(1, ratio, e));
          return { x: acrossOf(camera, month, own), ys, slope: steep };
        };
        const step = camera.near ? mix(a.step, b.step, e) : 0;
        const runs: { own?: 0 | 1; months: string[] }[] = [];
        const add = (own: 0 | 1 | undefined, m: string, next: string) => {
          const run = runs.find((r) => r.own === own && r.months.at(-1) === m);
          if (run) run.months.push(next);
          else runs.push({ own, months: [m, next] });
        };
        months.slice(1).forEach((next, i) => {
          const m = months[i];
          if (monthsBetween(m, next) !== 1) return;
          const [was, is] = [from.has(m) && from.has(next), to.has(m) && to.has(next)];
          if (was && is && camera.near) return add(undefined, m, next);
          if (was) add(0, m, next);
          if (is) add(1, m, next);
        });
        for (const run of runs) {
          const points = run.months.map((m) => place(m, run.own));
          const into = run.own === undefined ? out.both : run.own ? out.come : out.gone;
          const looks = (run.own === 0 ? p : run.own === 1 ? q : last) as Line | Area;
          const wide = step || (run.own ? b.step : a.step);
          const top = through(points.map((v) => ({ x: v.x, y: v.ys[0], slope: v.slope })), wide);
          if (looks.kind === "line") into.push({ key, d: top, stroke: looks.color, width: looks.width, dash: looks.dash, over: true });
          else {
            const under = through([...points].reverse().map((v) => ({ x: v.x, y: v.ys[1] })), wide, "L");
            const ends = (m?: SceneMark) => (m?.kind === "area" ? { y1: Math.min(...m.points.map((v) => v.top)), y2: Math.max(...m.points.map((v) => v.bottom)) } : undefined);
            const [was, is] = [ends(p) ?? ends(q)!, ends(q) ?? ends(p)!];
            const fillAlpha = typeof looks.alpha === "number" ? looks.alpha : { from: looks.alpha[0], to: looks.alpha[1], y1: mix(was.y1, is.y1, e), y2: mix(was.y2, is.y2, e) };
            into.push({ key, d: `${top}${under}Z`, fill: looks.color, fillAlpha });
          }
        }
        break;
      }
      case "stem": {
        const at = x(mark);
        layer.push({ key, d: `M${n(at)} ${n(size<Stem>((m) => m.y))}V${n(size<Stem>((m) => m.to))}`, stroke: (last as Stem).color, width: 1, dash: (last as Stem).dash });
        break;
      }
      case "dot": {
        const is = last as Dot;
        const at = { x: x(mark), y: side !== undefined && mark.tick ? underOf(camera, mark.y, side) : y<Dot>((m) => m.y) };
        layer.push({ key, d: circle(at.x, at.y, size<Dot>((m) => m.r)), fill: is.fill, fillAlpha: is.fillAlpha, stroke: is.stroke, width: is.width, over: true });
        if (is.tick) layer.push({ key: `${key} tick`, d: `M${n(at.x - 3)} ${n(at.y)}l2.2 2.4 4-4.6`, stroke: is.stroke, width: 1.7, over: true });
        break;
      }
    }
  }
  return out;
}

/** All of one, as it's drawn when nothing moves */
export const drawingOf = (s: MonthScene): Drawn[] => {
  const all = between(s, s, 1).both;
  // what's over the rest last
  return [...all.filter((d) => !isWords(d) && !d.over), ...all.filter((d) => isWords(d) || d.over)];
};

/** How far a place is from the months both have, as a part of the furthest there is (0–1), for `side`'s own: what's furthest leaves first and comes last */
export function awayFrom(a: MonthScene, b: MonthScene, side: 0 | 1): (x: number) => number {
  const own = side ? b : a;
  if (!cameraOf(a, b, 0).near) return (x) => Math.min(1, Math.max(0, (x - own.left) / Math.max(1, own.right - own.left)));
  const other = side ? a : b;
  const [first, last] = [middleOf(own, other.from > own.from ? other.from : own.from), middleOf(own, other.to < own.to ? other.to : own.to)];
  const most = Math.max(first - own.left, own.right - last, own.step);
  return (x) => Math.min(1, Math.max(0, first - x, x - last) / most);
}

/** Where a dot of `side`'s own drawing is `e` of the way, as it goes with its month and its scale: times `sx`, plus `tx`, and the same down */
export function carried(a: MonthScene, b: MonthScene, side: 0 | 1, e: number): { sx: number; tx: number; sy: number; ty: number; /** what's under the months: only this much down */ under: number } {
  const own = side ? b : a;
  const camera = cameraOf(a, b, e);
  const sx = camera.near ? mix(a.step, b.step, e) / own.step : 1;
  const [y0, y1] = [downOf(camera, 0, side), downOf(camera, 1000, side)];
  return { sx, tx: acrossOf(camera, own.from, side) - own.x * sx, sy: (y1 - y0) / 1000, ty: y0, under: underOf(camera, 0, side) };
}

/** The same one, somewhere else */
export function movedBy(s: MonthScene, dx: number, dy: number): MonthScene {
  const marks = s.marks.map((m): SceneMark => {
    switch (m.kind) {
      case "line":
        return { ...m, points: m.points.map((p) => ({ ...p, y: p.y + dy })) };
      case "area":
        return { ...m, points: m.points.map((p) => ({ ...p, top: p.top + dy, bottom: p.bottom + dy })) };
      case "stem":
        return { ...m, y: m.y + dy, to: m.to + dy };
      case "scale":
        return { ...m, x: m.x + dx, y: m.y + dy };
      default:
        return { ...m, y: m.y + dy };
    }
  });
  return { ...s, x: s.x + dx, left: s.left + dx, right: s.right + dx, foot: s.foot + dy, zero: s.zero + dy, marks };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => clamp01(v) ** 2 * (3 - 2 * clamp01(v));
/** When each part of it happens, in parts of the whole time (`t`, 0–1). `own`: how long a month takes to come apart or together; `wait`: how much later the last of them does */
const GLIDE = { from: 0.05, to: 0.9, gone: 0.05, come: 0.36, own: 0.28, wait: 0.26 } as const;

/** How far the months are on their way */
export const travelled = (t: number) => {
  const at = clamp01((t - GLIDE.from) / (GLIDE.to - GLIDE.from));
  return at < 0.5 ? 2 * at ** 2 : 1 - (2 - 2 * at) ** 2 / 2;
};
/** How far what's written another way has turned */
export const turned = (t: number) => smooth((t - 0.3) / 0.36);
/** When what's only in one of them begins to go, or to come: what's `away` the furthest (0–1, `awayFrom`) goes first and comes last */
export const startOf = (side: 0 | 1, away: number) => (side ? GLIDE.come + GLIDE.wait * away : GLIDE.gone + GLIDE.wait * (1 - away));
/** How much of it is seen */
export const seenOf = (side: 0 | 1, away: number, t: number) => {
  const part = smooth((t - startOf(side, away)) / GLIDE.own);
  return side ? part : 1 - part;
};
