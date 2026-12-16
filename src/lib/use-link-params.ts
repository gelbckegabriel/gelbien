"use client";

import { useSearchParams } from "next/navigation";
import { useEffectEvent, useLayoutEffect } from "react";

/**
 * Does what a link asks for (/expenses?category=…) every time one is followed. Pages stay alive between
 * visits, whatever their parameters, so a useState initial value only ever sees the first link; effects
 * run again each time the page is shown. Before it's painted, so the old view never flashes.
 */
export function useLinkParams(apply: (params: Pick<URLSearchParams, "get">) => void) {
  const params = useSearchParams();
  const onArrive = useEffectEvent(apply);
  useLayoutEffect(() => {
    if (params.size > 0) onArrive(params);
  }, [params]);
}
