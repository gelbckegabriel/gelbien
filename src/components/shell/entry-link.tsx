"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useEffectEvent } from "react";
import { useDataset } from "@/lib/data/hooks";
import { ENTRY_PATH, entryPrefill, readEntryLink } from "@/lib/entry-link";
import type { Dataset } from "@/lib/types";
import { useUi } from "@/lib/ui-store";

/** The link on its way to the ticket: in this tab only, and never in an address that's sent (it says what was bought) */
const KEPT = "gelbien.link";

const store = () => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

/**
 * Keeps the link for `KeptLink`, wherever they land next: from /add that's the dashboard, or the login page
 * first. Also for a form it opened from this browser's copy a moment before the server said the login had run out.
 */
export function keepLink() {
  const { expense, closeExpense } = useUi.getState();
  const { pathname, search, hash } = window.location;
  const link = pathname === ENTRY_PATH ? search + hash : expense.open ? expense.prefill?.link : undefined;
  if (link === undefined) return;
  closeExpense();
  store()?.setItem(KEPT, link);
}

/**
 * /add: on to the dashboard, with the link kept. Not opened right here, because without a signal the way there
 * can be a full page load, and the ticket would be gone.
 */
export function FollowLink() {
  const router = useRouter();
  const go = useEffectEvent(() => {
    keepLink();
    router.replace("/dashboard");
  });
  useEffect(() => go(), []);
  return null;
}

/** Opens the ticket with what the link says (entry-link.ts), once. Nothing is saved until the user does. */
export function KeptLink() {
  const ds = useDataset().data as Dataset;
  const pathname = usePathname();
  const arrive = useEffectEvent(() => {
    const link = store()?.getItem(KEPT);
    if (link == null) return;
    store()?.removeItem(KEPT);
    const at = link.indexOf("#");
    const prefill = entryPrefill(readEntryLink(at < 0 ? link : link.slice(0, at), at < 0 ? "" : link.slice(at)), ds, link);
    useUi.getState().openExpense({ prefill, startIn: prefill?.moneyIn });
  });
  useEffect(() => {
    if (pathname !== ENTRY_PATH) arrive();
  }, [pathname]);
  return null;
}
