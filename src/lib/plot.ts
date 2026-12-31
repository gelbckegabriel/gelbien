/** The geometry of the plan charts (what's owed, what's saved): round steps for the axis, month labels, lines that stop where they finish. Pure. */
import { addMonths, round2 } from "./utils";

/** The round step (1, 2, 2.5, 5, 10 × a power of ten) that splits `max` into at most `lines` parts */
export function niceStep(max: number, lines: number): number {
  if (!(max > 0)) return 1;
  const raw = max / Math.max(1, lines);
  const p = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((x) => x * p >= raw * 0.999) ?? 10) * p;
}

/** Axis values from 0 up to what covers `max` */
export function niceTicks(max: number, lines: number): number[] {
  const step = niceStep(max, lines);
  return Array.from({ length: Math.max(1, Math.ceil(max / step - 1e-6)) + 1 }, (_, i) => i * step);
}

/** Round values between two that needn't start at zero, about `lines` of them */
export function ticksBetween(lo: number, hi: number, lines: number): number[] {
  const step = niceStep(hi - lo, lines);
  const first = Math.ceil(lo / step - 1e-6);
  const last = Math.floor(hi / step + 1e-6);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => (first + i) * step);
}

/**
 * Names beside marks on one line: before its mark where there's room, else after it, else not written (null). `marks` from left to right, `r` around each, between 0 and `width`.
 */
export function namesBeside(marks: { x: number; width: number }[], r: number, width: number): ("after" | "before" | null)[] {
  // what's taken by the names so far
  let taken = 0;
  return marks.map((m, i) => {
    const next = marks[i + 1] ? marks[i + 1].x - r : width;
    const start = Math.max(taken, i ? marks[i - 1].x + r : 0);
    taken = m.x + r;
    if (m.x - r - m.width >= start) return "before";
    if (m.x + r + m.width > next) return null;
    taken = m.x + r + m.width;
    return "after";
  });
}

export interface MonthTick {
  /** months from the start */
  at: number;
  /** YYYY-MM */
  month: string;
  /** what to write: the month, the month with its year, or the year alone */
  as: "month" | "monthYear" | "year";
}

/** Where to write dates along `months` months from `start` (YYYY-MM): at most `room` of them, months on short spans, years on long ones */
export function monthTicks(start: string, months: number, room: number): MonthTick[] {
  const out: MonthTick[] = [];
  const most = Math.max(2, room);
  if (months <= 14) {
    const every = Math.max(1, Math.ceil((months + 1) / most));
    for (let i = 0; i <= months; i += every) out.push({ at: i, month: addMonths(start, i), as: "month" });
    return out;
  }
  const half = months <= 44 && months / 6 <= most;
  const years = [1, 2, 5, 10, 20].find((y) => months / 12 / y <= most) ?? 50;
  for (let i = 0; i <= months; i++) {
    const month = addMonths(start, i);
    const m = Number(month.slice(5, 7));
    if (half ? m % 6 === 1 : m === 1 && Number(month.slice(0, 4)) % years === 0) out.push({ at: i, month, as: half ? "monthYear" : "year" });
  }
  return out;
}

/** One value a month from the start (index 0) */
export interface Course {
  values: number[];
  /** the month it's done in, if it gets there: paid off, or reached */
  done: number | null;
}

/**
 * The points of a line that stops where it crosses `goal` (0 for what's owed, the target for what's saved):
 * on the way to the month it's done in, not past it.
 */
export function coursePoints(c: Course, goal: number, months: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const last = Math.min(c.values.length - 1, months, c.done ?? Infinity);
  for (let i = 0; i <= last; i++) {
    const v = c.values[i];
    const before = c.values[i - 1];
    if (i === c.done && i > 0 && before !== v) out.push({ x: i - 1 + Math.max(0, Math.min(1, (goal - before) / (v - before))), y: goal });
    else out.push({ x: i, y: v });
  }
  return out;
}

/** Enough of them to draw: a 50-year line doesn't need 600 points on a phone. The ends always stay. */
export function thin<T>(points: T[], most = 160): T[] {
  if (points.length <= most) return points;
  const step = (points.length - 1) / (most - 1);
  return Array.from({ length: most }, (_, i) => points[Math.round(i * step)]);
}

/** What's left before each payment and after the last: the total going down a step at a time, to exactly nothing */
export function stepsDown(amounts: number[]): number[] {
  let left = round2(amounts.reduce((a, b) => a + b, 0));
  return [left, ...amounts.map((a) => (left = round2(left - a)))];
}

/** A point of two lines, one over the other: `x`, and where each is */
export interface Pair {
  x: number;
  a: number;
  b: number;
}

/** The same two lines with a point where they cross, so what's between them can be coloured one side at a time */
export function withCrossings(points: Pair[]): Pair[] {
  return points.flatMap((p, i) => {
    const q = points[i - 1];
    if (!q || (q.a - q.b) * (p.a - p.b) >= 0) return [p];
    const t = (q.a - q.b) / (q.a - q.b - (p.a - p.b));
    const at = q.a + (p.a - q.a) * t;
    return [{ x: q.x + (p.x - q.x) * t, a: at, b: at }, p];
  });
}

/** Where a line of a drawing is at `x` (null past its ends) */
function lineAt(line: { x: number; y: number }[], x: number): number | null {
  const i = line.findIndex((p) => p.x >= x);
  if (i < 0 || (i === 0 && line[0].x > x)) return null;
  const [p, q] = [line[Math.max(0, i - 1)], line[i]];
  return q.x === p.x ? q.y : p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x);
}

/**
 * Where a line's name goes: over or under it, as far as can be from the other lines, `w` by `h`, within the box. The
 * middle of the name. Null when there's no such place: it's still in the chart's card.
 */
export function nameSpot(line: { x: number; y: number }[], others: { x: number; y: number }[][], w: number, h: number, box: { left: number; right: number; top: number; bottom: number }, gap = 5): { x: number; y: number } | null {
  let best: { x: number; y: number; room: number } | null = null;
  for (let left = box.left; left + w <= box.right; left += 4) {
    const xs = Array.from({ length: 9 }, (_, i) => left + (w * i) / 8);
    const own = xs.map((x) => lineAt(line, x));
    if (own.some((y) => y === null)) continue;
    const ys = own as number[];
    for (const y of [Math.min(...ys) - gap - h / 2, Math.max(...ys) + gap + h / 2]) {
      if (y - h / 2 < box.top || y + h / 2 > box.bottom) continue;
      const room = Math.min(
        ...others.flatMap((o) =>
          xs.map((x) => {
            const at = lineAt(o, x);
            return at === null ? Infinity : Math.abs(at - y) - h / 2;
          }),
        ),
        // past this it's far enough: the name stays by its line rather than wherever there's the most room
        h * 1.5,
      );
      // a name beside a steep stretch isn't on its line
      const steep = Math.max(...ys) - Math.min(...ys);
      if (room >= 2 && (!best || room - steep / 4 > best.room)) best = { x: left + w / 2, y, room: room - steep / 4 };
    }
  }
  return best && { x: best.x, y: best.y };
}

/**
 * The days of a month to write along an axis with `step` pixels a day: all of them where they fit, every other one with a
 * little less room, or the first, every fifth and the last. Today is always there, and the ones it would run into aren't.
 */
export function dayTicks(count: number, step: number, today: number | null, room = 15.5): number[] {
  const all = Array.from({ length: count }, (_, i) => i + 1);
  if (step >= room) return all;
  // numbers this near each other are read as one
  const clear = (days: number[], day: number) => [...days.filter((d) => Math.abs(d - day) * step >= room + 2), day].sort((a, b) => a - b);
  const days = step * 2 >= room + 5 ? all.filter((d) => d % 2) : clear(all.filter((d) => d === 1 || d % 5 === 0), count);
  return today === null ? days : clear(days, today);
}
