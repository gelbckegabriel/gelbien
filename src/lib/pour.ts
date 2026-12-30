import type { Pair, Speck } from "./dust";

/**
 * How a chart turns into another one in the same place (components/pour.ts), and a form or a page into what it says next
 * (slide-over.ts): like sand, a column at a time. The change goes across from one side to the other, so there's always a
 * part of the old one or of the new one to be read, and what the old one was made of in each column pours into what the
 * new one is made of there.
 */

/** `time` in ms; `across`: how much of it the last column waits for its turn. The rest are parts of a column's own time: the old one is gone from it `gone`, the new one comes from `back` on. */
export const POUR = { time: 680, across: 0.6, gone: [0.04, 0.34], back: [0.6, 0.94] } as const;

const OWN = 1 - POUR.across;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ease = (n: number) => (n < 0.5 ? 2 * n * n : 1 - 2 * (1 - n) ** 2);

/**
 * How far across each has got at `t` (0–1), in parts of the width from the side it starts at: the old one is gone up to
 * `old`, the new one is all there up to `now`. Beyond that each fades over `SOFT` of the width.
 */
export const edgesAt = (t: number) => ({ old: (t - POUR.gone[1] * OWN) / POUR.across, now: (t - POUR.back[1] * OWN) / POUR.across });
export const SOFT = { old: ((POUR.gone[1] - POUR.gone[0]) * OWN) / POUR.across, now: ((POUR.back[1] - POUR.back[0]) * OWN) / POUR.across } as const;

/** A grain of it: when it lifts off and when it's there (parts of the whole time), and how far off the straight line it's blown halfway */
export interface Sand {
  from: Speck;
  to: Speck;
  start: number;
  end: number;
  dx: number;
  dy: number;
  size: number;
  /** nothing there for it on the other side: it's blown away, or in */
  loose?: "leaving" | "landing";
}

/** `count` of the specks, as many from every column that has any, the ones that are seen best first in line; by column */
function evenly(specks: Speck[], count: number, random: () => number): Speck[] {
  const columns = new Map<number, Speck[]>();
  for (const s of specks) {
    const x = Math.floor(s.x);
    const column = columns.get(x);
    if (column) column.push(s);
    else columns.set(x, [s]);
  }
  const across = [...columns.keys()].sort((a, b) => a - b).map((x) => columns.get(x)!);
  return Array.from({ length: count }, (_, i) => {
    const column = across[Math.floor((i * across.length) / count)];
    let pick = column[Math.floor(random() * column.length)];
    for (let n = 0; n < 5 && random() > pick.a; n++) pick = column[Math.floor(random() * column.length)];
    return pick;
  });
}

/** This wide, in px: within it what's higher goes to what's higher */
const COLUMN = 10;

/** Makes a grain that lifts off as the change gets to where it is, and is down once it's past where it goes */
function lifting(width: number, way: 1 | -1, between: (low: number, high: number) => number) {
  const turn = (s: Speck) => POUR.across * clamp(way > 0 ? s.x / width : 1 - s.x / width);
  return (a: Speck, b: Speck, loose?: Sand["loose"]): Sand => {
    const start = turn(a) + between(0, 0.2) * OWN;
    // however far it goes, it has the time a column has
    const end = Math.min(1, Math.max(turn(b) + between(0.8, 0.96) * OWN, start + 0.55 * OWN));
    return { from: a, to: b, start, end, dx: way * between(2, 18), dy: between(-16, 4), size: between(1, 1.9), loose };
  };
}

/** The same for a word `tall` px high, by the pairs its specks were put in (dust.ts): finer grains, blown only as far as it can still be told what it was */
export function sandOfPairs(pairs: Pair[], { width, way = 1, tall = 40, apart = false, random = Math.random }: { width: number; way?: 1 | -1; tall?: number; /** what it becomes can be far from it, and further back: it's off in time to be there as that shows, over what's in between */ apart?: boolean; random?: () => number }): Sand[] {
  const between = (low: number, high: number) => low + random() * (high - low);
  const grain = lifting(width, way, between);
  const blown = Math.min(1, Math.max(0.3, tall / 45));
  return pairs.map(({ from, to, loose }) => {
    const sand = grain(from, to, loose);
    const fine = { ...sand, size: sand.size * 0.8, dx: sand.dx * blown, dy: sand.dy * blown };
    if (!apart) return fine;
    const there = grain(to, to);
    const start = Math.min(sand.start, there.start);
    // (sagging on the way: at the top of a form there's nothing over it to fly through)
    return { ...fine, start, end: Math.max(there.end, start + 0.2), dy: between(-1, 11) };
  });
}

/** Where each of four copies is seen, for a page or a form: the old one, the new one, and what's behind their words, old and new, in between */
export type Seen = "old" | "behind-old" | "behind-new" | "new";
/** How far either way what's behind the words takes to turn from the old one's to the new one's */
const TURNS = 0.08;

/**
 * How much of each is seen across the change: points in the widths from where it has got to (behind it they're negative),
 * each with how much is seen there. At every point the four of them come to one, and they're added up (`plus-lighter`):
 * what's the same on both stays exactly as it was. `both`: without an old one behind the words.
 */
export function seenAcross(which: Seen, both = true): [number, number][] {
  const at = (own: number) => (-own * OWN) / POUR.across;
  const [[g0, g1], [b0, b1]] = [POUR.gone, POUR.back];
  const mid = (g1 + b0) / 2;
  if (which === "old") return [[at(g1), 0], [at(g0), 1]];
  if (which === "new") return [[at(b1), 1], [at(b0), 0]];
  if (which === "behind-old") return [[at(mid + TURNS), 0], [at(mid - TURNS), 1], [at(g1), 1], [at(g0), 0]];
  return both ? [[at(b1), 0], [at(b0), 1], [at(mid + TURNS), 1], [at(mid - TURNS), 0]] : [[at(b1), 0], [at(b0), 1], [at(g1), 1], [at(g0), 0]];
}
/** How far across it has got at `t` (0–1), in widths */
export const reachedAt = (t: number) => t / POUR.across;

/** `count` grains from one chart to the other, `to` 1 from left to right, -1 back. With nothing on one side (its numbers, in a table) they're blown away, or in. */
export function sandBetween(from: Speck[], to: Speck[], { width, count, way = 1, apart = false, random = Math.random }: { width: number; count: number; way?: 1 | -1; /** they aren't in the same place: it's off in time to be there as the other shows */ apart?: boolean; random?: () => number }): Sand[] {
  if (!from.length && !to.length) return [];
  const between = (low: number, high: number) => low + random() * (high - low);
  const grain = lifting(width, way, between);
  if (!from.length || !to.length) {
    const blown = (s: Speck, by: number): Speck => ({ ...s, x: s.x + way * by * between(14, 46), y: s.y + between(-26, 8) });
    return evenly(from.length ? from : to, count, random).map((s) => (from.length ? grain(s, blown(s, 1), "leaving") : grain(blown(s, -1), s, "landing")));
  }
  const [a, b] = [evenly(from, count, random), evenly(to, count, random)];
  const each = Math.max(2, Math.round((count * COLUMN) / width));
  const grains: Sand[] = [];
  for (let i = 0; i < count; i += each) {
    const high = (specks: Speck[]) => specks.slice(i, i + each).sort((p, q) => p.y - q.y);
    const [these, those] = [high(a), high(b)];
    these.forEach((s, n) => {
      const sand = grain(s, those[n]);
      if (!apart) return grains.push(sand);
      const there = grain(those[n], those[n]);
      const start = Math.min(sand.start, there.start);
      grains.push({ ...sand, start, end: Math.max(there.end, start + 0.55 * OWN) });
    });
  }
  return grains;
}

/** Where a grain is, how far along, and how much of it is seen (0–1) */
export interface SandSpot {
  x: number;
  y: number;
  way: number;
  seen: number;
}

/** Puts in `spot` where a grain is at `t`: not seen before it lifts off and once it has landed, when the charts themselves are */
export function placeSand({ from, to, start, end, dx, dy, loose }: Sand, t: number, spot: SandSpot) {
  spot.seen = 0;
  if (t <= start || t >= end + 0.07) return;
  const n = clamp((t - start) / (end - start));
  const way = ease(n);
  const off = Math.sin(way * Math.PI);
  spot.way = way;
  spot.x = from.x + (to.x - from.x) * way + dx * off;
  spot.y = from.y + (to.y - from.y) * way + dy * off;
  const there = clamp((t - start) / 0.03) * clamp((end + 0.07 - t) / 0.07);
  spot.seen = there * (loose === "leaving" ? from.a * (1 - n) : loose === "landing" ? to.a * n : from.a + (to.a - from.a) * way);
}
