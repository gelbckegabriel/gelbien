/**
 * How what's written on one side of a ticket turns into the other's (components/dust.ts reads and draws it): the
 * words come apart into grains, and the same grains gather into the new ones.
 */

/** `time` in ms; the rest are parts of it: the old words are gone by `gone`, the new ones fade in from `back` for `over` */
export const DUST = { time: 560, gone: 0.2, back: 0.66, over: 0.3 } as const;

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

export interface Grain {
  from: Speck;
  to: Speck;
  /** when it lifts off, after the first ones */
  late: number;
  /** how far off the straight line it's blown, halfway */
  dx: number;
  dy: number;
  size: number;
  /** it has no place on the other side: it dissolves where it is as it lifts off, or shows as it lands */
  loose?: "leaving" | "landing";
}

/** Where a grain is, and how much of it is seen */
export interface Spot {
  x: number;
  y: number;
  /** 0–1: how far along, for its colour */
  way: number;
  seen: number;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ease = (n: number) => (n < 0.5 ? 4 * n ** 3 : 1 - (2 - 2 * n) ** 3 / 2);

const spread = (specks: Speck[], axis: "x" | "y") => {
  let low = Infinity;
  let high = -Infinity;
  for (const s of specks) {
    low = Math.min(low, s[axis]);
    high = Math.max(high, s[axis]);
  }
  return high - low;
};

/**
 * Which speck each one becomes. Both are halved again and again, along whichever way they're longer, half going to
 * half: what's at the top left stays around there, so they flow together instead of crossing the whole ticket.
 */
function pairUp(from: Speck[], to: Speck[], met: (from: Speck, to: Speck) => void) {
  if (from.length <= 2) return from.forEach((s, i) => met(s, to[i]));
  const axis = spread(from, "x") + spread(to, "x") > spread(from, "y") + spread(to, "y") ? "x" : "y";
  const inOrder = (specks: Speck[]) => [...specks].sort((a, b) => a[axis] - b[axis]);
  const [a, b] = [inOrder(from), inOrder(to)];
  const half = a.length >> 1;
  pairUp(a.slice(0, half), b.slice(0, half), met);
  pairUp(a.slice(half), b.slice(half), met);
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
 * The grains between two sides. The one with fewer specks shares each among a few; what's still over on the other,
 * the furthest from it, has nowhere to go or come from: it's `loose`.
 */
export function grainsBetween(from: Speck[], to: Speck[], width: number, random: () => number = Math.random): Grain[] {
  const between = (low: number, high: number) => low + random() * (high - low);
  const grain = (a: Speck, b: Speck, loose?: Grain["loose"]): Grain => ({ from: a, to: b, late: between(0, 0.2) + (a.x / width) * 0.06, dx: between(-26, 26), dy: between(-30, 14), size: between(0.7, 1.5), loose });
  const count = Math.min(Math.max(from.length, to.length), SHARED * Math.min(from.length, to.length));
  const split = (specks: Speck[], others: Speck[]) => {
    if (specks.length <= count) return { go: specks, over: [] };
    const near = nearestTo(others, specks);
    return { go: near.slice(0, count), over: near.slice(count) };
  };
  const [a, b] = [split(from, to), split(to, from)];
  const enough = (specks: Speck[]) => Array.from({ length: count }, (_, i) => specks[i % specks.length]);
  const grains: Grain[] = [];
  if (count) pairUp(enough(a.go), enough(b.go), (x, y) => grains.push(grain(x, y)));
  // a breath of the same wind, there or back
  const blown = (s: Speck): Speck => ({ ...s, x: s.x + between(-18, 18), y: s.y - between(4, 30) });
  for (const s of a.over) grains.push(grain(s, blown(s), "leaving"));
  for (const s of b.over) grains.push(grain(blown(s), s, "landing"));
  return grains;
}

/** Puts in `spot` where a grain is at `t` (0–1): the same one every time, there are thousands of them a frame */
export function placeGrain({ from, to, late, dx, dy, loose }: Grain, t: number, spot: Spot) {
  if (loose) {
    // out within the first half, or in within the second
    const way = loose === "leaving" ? clamp((t - late * 0.6) / 0.42) : clamp((t - 0.36 - late * 0.6) / 0.42);
    const eased = loose === "leaving" ? way * (2 - way) : 1 - (1 - way) ** 2;
    spot.way = 1;
    spot.x = from.x + (to.x - from.x) * eased;
    spot.y = from.y + (to.y - from.y) * eased;
    spot.seen = to.a * 0.95 * (loose === "leaving" ? clamp(t / 0.08) * (1 - way) : way * clamp((1 - t) / 0.2));
    return;
  }
  const way = ease(clamp((t - late) / 0.66));
  const off = Math.sin(way * Math.PI);
  spot.way = way;
  spot.x = from.x + (to.x - from.x) * way + dx * off;
  spot.y = from.y + (to.y - from.y) * way + dy * off;
  spot.seen = clamp(t / 0.08) * clamp((1 - t) / 0.2) * (0.95 - 0.3 * off) * (from.a + (to.a - from.a) * way);
}

/** How much of the words themselves is seen at `t`: the ones leaving, the ones arriving */
export const wordsAt = (t: number) => ({ leaving: 1 - clamp(t / DUST.gone), arriving: clamp((t - DUST.back) / DUST.over) });

/**
 * On a page there's a layer meanwhile with its cards and bars, and all that's the same before and after: how much of it is
 * `seen`, and how far its cards have `turned` from what they were to what they are. With the words' own layers it always
 * comes to one, and they're added up (`plus-lighter`), not laid one over the other: what doesn't change stays exactly
 * as it was.
 */
export function behindAt(t: number) {
  const { leaving, arriving } = wordsAt(t);
  return { seen: 1 - leaving - arriving, turned: clamp((t - 0.15) / 0.45) };
}
