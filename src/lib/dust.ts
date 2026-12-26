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

/** The grains between two sides. The one with fewer specks shares each among several. None when a side has nothing. */
export function grainsBetween(from: Speck[], to: Speck[], width: number, random: () => number = Math.random): Grain[] {
  const grains: Grain[] = [];
  if (!from.length || !to.length) return grains;
  const count = Math.max(from.length, to.length);
  const enough = (specks: Speck[]) => Array.from({ length: count }, (_, i) => specks[i % specks.length]);
  const between = (low: number, high: number) => low + random() * (high - low);
  pairUp(enough(from), enough(to), (a, b) =>
    grains.push({ from: a, to: b, late: between(0, 0.2) + (a.x / width) * 0.06, dx: between(-26, 26), dy: between(-30, 14), size: between(0.7, 1.5) }),
  );
  return grains;
}

/** Puts in `spot` where a grain is at `t` (0–1): the same one every time, there are thousands of them a frame */
export function placeGrain({ from, to, late, dx, dy }: Grain, t: number, spot: Spot) {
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
 * The same of what's behind them on a page (cards, bars), which the words' own layer has too: it takes over as the old
 * words go and gives way as the new ones come, or what's see-through would be there twice. Between two sides, one's
 * comes over the other's; `only` is for when both are the same.
 */
export function groundAt(t: number) {
  const over = clamp(t / 0.15);
  const under = 1 - clamp((t - 0.72) / 0.24);
  return { leaving: Math.min(over, 1 - clamp((t - 0.4) / 0.3)), arriving: Math.min(clamp((t - 0.12) / 0.4), under), only: Math.min(over, under) };
}
