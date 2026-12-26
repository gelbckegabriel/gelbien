/** A piece's place in its list, as laid out (not counting where it's drawn while something is dragged) */
export interface Place {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where a row dragged from `from`, its top now at `top`, would go: past every row it covers more than half of. */
export function placeInList(rows: Place[], from: number, top: number): number {
  const gone = rows[from].height;
  // the others as they'd be without it
  return rows.filter((r, i) => i !== from && r.top - (i > from ? gone : 0) + r.height / 2 < top).length;
}

/** The place in a grid nearest to a card whose corner is at `left`, `top` */
export function placeInGrid(cells: Place[], left: number, top: number): number {
  const far = cells.map((c) => Math.hypot(c.left - left, c.top - top));
  return far.indexOf(Math.min(...far));
}

/** How far each piece moves, from where it's laid out, once `from` has gone to `to`. The one moved gets its landing place. */
export function shiftsFor(places: Place[], from: number, to: number, grid: boolean): { x: number; y: number }[] {
  const moved = places[from];
  return places.map((p, i) => {
    if (i === from) {
      const end = places[to];
      return { x: end.left - p.left, y: (!grid && to > from ? end.top + end.height - moved.height : end.top) - p.top };
    }
    const by = i > from && i <= to ? -1 : i < from && i >= to ? 1 : 0;
    if (!by) return { x: 0, y: 0 };
    return grid ? { x: places[i + by].left - p.left, y: places[i + by].top - p.top } : { x: 0, y: by * moved.height };
  });
}

/** `list` with the item at `from` taken to `to` */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** `list` in the order of `ids`. What isn't in there (added on another device, say) comes after, as it was. */
export function inOrder<T>(list: readonly T[], ids: readonly string[], idOf: (item: T) => string): T[] {
  const place = new Map(ids.map((id, i) => [id, i]));
  const at = (item: T) => place.get(idOf(item)) ?? ids.length;
  return [...list].sort((a, b) => at(a) - at(b));
}

/**
 * How many pixels to scroll this frame while a piece is held near the top or bottom of the screen: faster the
 * nearer the edge, and only while there's more of the list that way.
 */
export function edgeScroll(y: number, screen: { top: number; bottom: number; zone: number }, list: { top: number; bottom: number }): number {
  const up = screen.top + screen.zone - y;
  if (up > 0 && list.top < screen.top + 8) return -Math.ceil(Math.min(1, up / screen.zone) * 14);
  const down = y - (screen.bottom - screen.zone);
  if (down > 0 && list.bottom > screen.bottom - 8) return Math.ceil(Math.min(1, down / screen.zone) * 14);
  return 0;
}
