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

/** Where a word or an icon is */
export interface Place {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Further apart than this, in px, one isn't in the other's place: up or down, more for what's taller, so small words don't cross an amount on its way */
const REACH = { across: 130, down: 34, byHeight: 0.8 };

/**
 * Which word each one becomes: the nearest one about as tall, so an amount turns into the amount and a name into the name.
 * One to one; `undefined` for what has none in its place.
 */
export function inPlaceOf(was: Place[], now: Place[]): [number | undefined, number | undefined][] {
  const middle = (p: Place) => ({ x: (p.left + p.right) / 2, y: (p.top + p.bottom) / 2, tall: p.bottom - p.top });
  const [a, b] = [was.map(middle), now.map(middle)];
  const near = a
    .flatMap((p, i) =>
      b.flatMap((q, j) => {
        const [across, down] = [Math.abs(p.x - q.x), Math.abs(p.y - q.y)];
        return across <= REACH.across && down <= REACH.down + Math.min(p.tall, q.tall) * REACH.byHeight ? [{ i, j, far: across * 0.5 + down + Math.abs(p.tall - q.tall) * 3 }] : [];
      }),
    )
    .sort((p, q) => p.far - q.far);
  const [left, right] = [new Map<number, number>(), new Set<number>()];
  for (const { i, j } of near) {
    if (left.has(i) || right.has(j)) continue;
    left.set(i, j);
    right.add(j);
  }
  return [...was.map((_, i): [number, number | undefined] => [i, left.get(i)]), ...now.flatMap((_, j): [undefined, number][] => (right.has(j) ? [] : [[undefined, j]]))];
}

/**
 * Which of a row of things forms which of another, however many there are of each: a few burst into many, and many gather
 * into a few, none left out. From left to right on either side of the one that's picked (`picked`: its place in both),
 * which becomes the one that's picked.
 */
export function eachInto(was: number, now: number, picked?: [number, number]): [number, number][] {
  /** `n` of them from `a`, into `m` from `b` */
  const over = (a: number, n: number, b: number, m: number) => {
    const all = n && m ? Math.max(n, m) : 0;
    return Array.from({ length: all }, (_, k): [number, number] => [a + Math.floor((k * n) / all), b + Math.floor((k * m) / all)]);
  };
  if (!picked) return over(0, was, 0, now);
  const [p, q] = picked;
  return [...over(0, p + 1, 0, q + 1), ...over(p, was - p, q, now - q)].filter(([i, j], k, all) => all.findIndex((x) => x[0] === i && x[1] === j) === k);
}

/** This many columns to a word: within one of them, what's higher goes to what's higher */
const COLUMNS = 40;

/**
 * One word into the one in its place, keeping its shape on the way: from left to right by column, as many grains as the
 * larger of the two is made of. With nothing on one side it's blown away from where it is, or in.
 */
export function wordInto(from: Speck[], to: Speck[], random: () => number = Math.random): Pair[] {
  const between = (low: number, high: number) => low + random() * (high - low);
  const blown = (s: Speck): Speck => ({ ...s, x: s.x + between(-9, 9), y: s.y - between(1, 15) });
  if (!from.length) return to.map((s) => ({ from: blown(s), to: s, loose: "landing" }));
  if (!to.length) return from.map((s) => ({ from: s, to: blown(s), loose: "leaving" }));
  const count = Math.max(from.length, to.length);
  const across = (specks: Speck[]) => {
    const inOrder = [...specks].sort((a, b) => a.x - b.x);
    return Array.from({ length: count }, (_, i) => inOrder[Math.floor((i * specks.length) / count)]);
  };
  const [a, b] = [across(from), across(to)];
  const each = Math.max(2, Math.ceil(count / COLUMNS));
  const pairs: Pair[] = [];
  for (let i = 0; i < count; i += each) {
    const down = (specks: Speck[]) => specks.slice(i, i + each).sort((p, q) => p.y - q.y);
    const [these, those] = [down(a), down(b)];
    these.forEach((s, n) => pairs.push({ from: s, to: those[n] }));
  }
  return pairs;
}
