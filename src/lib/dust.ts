/**
 * How what's written turns into what's written next (components/dust.ts reads it, slide-over.ts moves it): the words come
 * apart into grains, and the same grains gather into the new ones. Here, which one becomes which; when each one flies is
 * in pour.ts.
 */

/** A dot of something written: where it is, and its colour */
export interface Speck {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  /** 0–1 */
  a: number;
}

export interface Pair {
  from: Speck;
  to: Speck;
  /** it has no place on the other side: it dissolves around where it is, or shows there */
  loose?: "leaving" | "landing";
}

/** This wide, in px: within it what's higher goes to what's higher */
const COLUMN = 10;

/** Which speck each one becomes, as many on both sides: from left to right by column, so they go to around the same place */
function pairUp(from: Speck[], to: Speck[], width: number, met: (from: Speck, to: Speck) => void) {
  const across = (specks: Speck[]) => [...specks].sort((a, b) => a.x - b.x);
  const [a, b] = [across(from), across(to)];
  const each = Math.max(2, Math.round((from.length * COLUMN) / width));
  for (let i = 0; i < a.length; i += each) {
    const down = (specks: Speck[]) => specks.slice(i, i + each).sort((p, q) => p.y - q.y);
    const [these, those] = [down(a), down(b)];
    these.forEach((s, n) => met(s, those[n]));
  }
}

/** At most this many grains go to one speck, or come from it: a whole page isn't sucked into its only row */
const SHARED = 2;

/** `specks`, the ones nearest to where the others are first */
function nearestTo(others: Speck[], specks: Speck[]) {
  let [low, high] = [Infinity, -Infinity];
  for (const s of others) [low, high] = [Math.min(low, s.y), Math.max(high, s.y)];
  const away = (s: Speck) => Math.max(low - s.y, s.y - high, 0);
  return [...specks].sort((a, b) => away(a) - away(b));
}

/**
 * Which specks fly between two sides. The one with fewer shares each among a few; what's still over on the other, the
 * furthest from it, has nowhere to go or come from: it's `loose`.
 */
export function pairsBetween(from: Speck[], to: Speck[], width: number, random: () => number = Math.random): Pair[] {
  const between = (low: number, high: number) => low + random() * (high - low);
  const count = Math.min(Math.max(from.length, to.length), SHARED * Math.min(from.length, to.length));
  const split = (specks: Speck[], others: Speck[]) => {
    if (specks.length <= count) return { go: specks, over: [] };
    const near = nearestTo(others, specks);
    return { go: near.slice(0, count), over: near.slice(count) };
  };
  const [a, b] = [split(from, to), split(to, from)];
  const enough = (specks: Speck[]) => Array.from({ length: count }, (_, i) => specks[i % specks.length]);
  const pairs: Pair[] = [];
  if (count) pairUp(enough(a.go), enough(b.go), width, (x, y) => pairs.push({ from: x, to: y }));
  // a breath of the same wind, there or back
  const blown = (s: Speck): Speck => ({ ...s, x: s.x + between(-18, 18), y: s.y - between(4, 30) });
  for (const s of a.over) pairs.push({ from: s, to: blown(s), loose: "leaving" });
  for (const s of b.over) pairs.push({ from: blown(s), to: s, loose: "landing" });
  return pairs;
}
