/**
 * How a ticket goes through the shredder when it's deleted (entry/shredder.ts draws it): lifted off the form
 * until its foot is at the slot, then fed down through it, coming out as strips that hang apart and fall.
 */

/** One after the other, in ms: up to the slot, through it, and each strip's fall (begun a little apart, `late`) */
export const SHRED = { lift: 300, feed: 640, fall: 460, apart: 110 } as const;

export interface Strip {
  /** where it's cut, across the ticket at its own size */
  x: number;
  width: number;
  /** how far it leans once it's all out, in degrees: the outer ones outwards, none quite like the next */
  turn: number;
  /** 0–1: when it lets go, among the others */
  late: number;
}

export interface ShredPlan {
  /** the slot's height on the screen */
  slot: number;
  /** the ticket shrinks to this on its way up, so that it's seen whole over the slot */
  scale: number;
  /** its left side, once there */
  left: number;
  strips: Strip[];
}

/** For a ticket of this size (as laid out), on a screen of this one */
export function shredPlan(ticket: { width: number; height: number }, screen: { width: number; height: number }): ShredPlan {
  const slot = Math.round(screen.height * 0.57);
  // under the message that says it was deleted, with its Undo; a long one keeps going past the top rather than getting too small to be the ticket that was there
  const scale = Math.min(0.86, Math.max(0.56, (slot - 94) / ticket.height));
  const count = Math.max(9, Math.min(22, Math.round((ticket.width * scale) / 18)));
  // whole pixels, so there's no hairline between two strips before they part
  const cuts = Array.from({ length: count + 1 }, (_, i) => Math.round((ticket.width * i) / count));
  return {
    slot,
    scale,
    left: Math.round((screen.width - ticket.width * scale) / 2),
    strips: cuts.slice(1).map((end, i) => {
      const side = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
      // as good as random, the same every time
      const odd = Math.sin((i + 1) * 12.9898) * 43758.5453;
      const wobble = odd - Math.floor(odd);
      return { x: cuts[i], width: end - cuts[i], turn: -side * 6 + (wobble - 0.5) * 2.6, late: wobble };
    }),
  };
}
