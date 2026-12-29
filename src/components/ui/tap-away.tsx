"use client";

import { createPortal } from "react-dom";
import { useTaps } from "@/lib/use-media";

/**
 * On phones, under a small card that's open (z-80): a tap anywhere else only closes it, instead of also opening what's
 * under the finger. The page still scrolls. It goes inside the card's own root, so a form it's in doesn't close too.
 */
export function TapAway({ open, onClose }: { open: boolean; onClose: () => void }) {
  const taps = useTaps();
  if (!open || !taps) return null;
  return createPortal(<div aria-hidden className="pointer-events-auto fixed inset-0 z-[79] cursor-pointer" onClick={onClose} />, document.body);
}
