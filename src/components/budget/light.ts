/** Pointing at a row lights up its days in the month's strip, and the other way around: only with a mouse, a finger just passes by */
export const light = (onLight: (id: string | null) => void, id: string) => ({
  onPointerEnter: (e: React.PointerEvent) => e.pointerType === "mouse" && onLight(id),
  onPointerLeave: (e: React.PointerEvent) => e.pointerType === "mouse" && onLight(null),
});
