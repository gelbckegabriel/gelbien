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
