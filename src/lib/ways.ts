/**
 * The many ways the days that are left could go, going by how days went lately: where the month is heading, its likely
 * range and the hill that's drawn of them all come from here. Pure.
 */
import { clamp, sum } from "./utils";

/** How often each total comes up, in even steps: the first is at `from`, and together they're 1 */
export interface Ways {
  from: number;
  step: number;
  share: number[];
}

/** How many steps all of it is told apart in */
const STEPS = 480;

/**
 * What `count` days in a row could add up to, after each of them: any of `days` can come next, as likely as the others.
 * All of the ways are counted, not a few tried at random, so it's the same each time it's asked. The few that go further
 * than almost any other are at the last step.
 */
export function waysOf(days: number[], count: number): Ways[] {
  const mean = sum(days, (d) => d) / Math.max(1, days.length);
  const spread = Math.sqrt(sum(days, (d) => (d - mean) ** 2) / Math.max(1, days.length));
  // every day is the same: there's only one way
  if (spread < 0.005) return Array.from({ length: count }, (_, i) => ({ from: mean * (i + 1), step: 1, share: [1] }));
  const [least, most] = [Math.min(...days), Math.max(...days)];
  const far = 7 * spread * Math.sqrt(count);
  const from = Math.min(0, Math.max(least * count, mean * count - far));
  const step = (Math.min(most * count, Math.max(most, mean * count + far)) - from) / STEPS;
  // a day between two steps is shared out between them, so the average stays what it is
  const moves = new Map<number, number>();
  const move = (by: number, share: number) => share > 0 && moves.set(by, (moves.get(by) ?? 0) + share / days.length);
  for (const d of days) {
    const at = d / step;
    const low = Math.floor(at);
    move(low, 1 - (at - low));
    move(low + 1, at - low);
  }
  const zero = Math.round(-from / step);
  const out: Ways[] = [];
  let share = new Array<number>(STEPS + 2).fill(0);
  share[zero] = 1;
  for (let n = 0; n < count; n++) {
    const next = new Array<number>(STEPS + 2).fill(0);
    share.forEach((p, i) => {
      if (p > 1e-12) for (const [by, q] of moves) next[clamp(i + by, 0, STEPS + 1)] += p * q;
    });
    share = next;
    out.push({ from: -zero * step, step, share });
  }
  return out;
}

/** The amount this part of the ways (0–1) end under */
export function under({ from, step, share }: Ways, part: number): number {
  let seen = 0;
  for (let i = 0; i < share.length; i++) {
    // each step stands for what's around it
    if (share[i] > 0 && seen + share[i] >= part) return from + step * Math.max(0, i - 0.5 + (share.length > 1 ? (part - seen) / share[i] : 0.5));
    seen += share[i];
  }
  return from + step * (share.length - 1);
}

/** How many of the ways (0–1) end at `amount` or under it */
export function chanceUnder({ from, step, share }: Ways, amount: number): number {
  const at = (amount - from) / step + 0.5;
  let seen = 0;
  for (let i = 0; i < share.length && i < at; i++) seen += share[i] * Math.min(1, at - i);
  return clamp(seen, 0, 1);
}

/** The ways as a hill: how high it is (1 at its top) at each amount, from one foot to the other */
export type Hill = { at: number; high: number }[];

/** As low as this beside its top, the hill is over: a few ways go further, and drawing them would leave no room for the rest */
const FOOT = 0.03;
const POINTS = 72;

/**
 * Smooth enough to be read, and no more: `sample` is how many days it's made of. It leans the way they do, it's one-sided
 * when most days have nothing, and it doesn't go under `floor`, what's spent for sure. Null when there's only one way.
 */
export function hillOf(ways: Ways, sample: number, floor = ways.from): Hill | null {
  const { from, step, share } = ways;
  if (share.length < 2) return null;
  let mean = 0;
  share.forEach((p, i) => (mean += p * i));
  let apart = 0;
  share.forEach((p, i) => (apart += p * (i - mean) ** 2));
  const spread = Math.sqrt(apart);
  const middle = (under(ways, 0.75) - under(ways, 0.25)) / step / 1.34;
  // (Silverman's rule: the fewer the days, the less can be told from a bump)
  const soft = Math.max(1.5, 0.9 * Math.min(spread, middle || spread) * Math.max(1, sample) ** -0.2);
  const wall = (floor - from) / step;
  const bell = (n: number) => Math.exp(-((n / soft) ** 2) / 2);
  // what would spill under the floor is on this side of it
  const high = (x: number) => {
    let all = 0;
    for (let i = Math.max(0, Math.floor(x - 4 * soft)); i <= Math.min(share.length - 1, x + 4 * soft); i++) all += share[i] * bell(x - i);
    for (let i = 0; i <= Math.min(share.length - 1, 2 * wall - x + 4 * soft); i++) all += share[i] * bell(x - (2 * wall - i));
    return all;
  };
  const xs: number[] = [];
  for (let x = Math.max(0, wall); x <= share.length - 1; x += 2) xs.push(x);
  const heights = xs.map(high);
  const top = Math.max(...heights);
  if (!(top > 0)) return null;
  // from its middle to where it's as good as flat, on either side
  const near = (part: number) => Math.min(xs.length - 1, Math.max(0, xs.findIndex((x) => from + x * step >= under(ways, part))));
  let [a, b] = [near(0.2), near(0.8)];
  while (a > 0 && heights[a] > top * FOOT) a--;
  while (b < xs.length - 1 && heights[b] > top * FOOT) b++;
  if (b - a < 2) return null;
  const count = Math.min(POINTS, Math.max(24, b - a));
  return Array.from({ length: count + 1 }, (_, i) => {
    const x = xs[a] + ((xs[b] - xs[a]) * i) / count;
    return { at: from + x * step, high: high(x) / top };
  });
}

/** The same ways with something on top of all of them (what's spent already, the bills to come) */
export const past = (ways: Ways, amount: number): Ways => ({ ...ways, from: ways.from + amount });

/** The amounts a hill is drawn between, and how much of a whole month's it still is (0–1) */
export interface HillView {
  from: number;
  to: number;
  left: number;
  /** the plan is too far to be drawn where it is: which way it's in */
  away: "under" | "over" | null;
}

/** However little is left to change, and however far the plan is, the hill keeps this much of the width */
const NARROWEST = 0.42;
const BESIDE_PLAN = 0.3;

/** It gets narrower against `whole`, a whole month's, as there are fewer days left, but never so narrow that it can't be read */
export function hillView(hill: Hill, whole: Hill | null, plan: number | null): HillView {
  const [foot, end] = [hill[0].at, hill[hill.length - 1].at];
  const wide = Math.max(0.01, end - foot);
  const left = whole ? clamp(wide / Math.max(0.01, whole[whole.length - 1].at - whole[0].at), 0, 1) : 1;
  const own = wide / (NARROWEST + (0.97 - NARROWEST) * left ** 0.7);
  const most = wide / BESIDE_PLAN;
  const [low, high] = [Math.min(foot, plan ?? foot), Math.max(end, plan ?? end)];
  const away = high - low > most ? (plan! > end ? "over" : "under") : null;
  const [a, b] = away ? [foot, end] : [low, high];
  const spare = Math.max(0, own - (b - a)) / 2;
  return { from: a - spare, to: b + spare, left, away };
}
