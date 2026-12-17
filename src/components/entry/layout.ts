"use client";

import { useMediaQuery } from "@/lib/use-media";

/**
 * How a form's ticket lies. `wide`: on its side, with a stub. Narrower, it hangs like a till receipt, its
 * choices on a strip to swipe wherever there's a finger to do it (`swipe`).
 */
export function useEntryLayout() {
  const wide = useMediaQuery("(min-width: 900px)");
  const swipe = useMediaQuery("(max-width: 639px), (max-width: 899px) and (pointer: coarse)");
  return { wide, swipe };
}
