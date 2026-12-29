"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { useI18n, usePrefs } from "../i18n";
import { linkedPaymentChanges, linkedPlanChanges } from "../plans";
import type { Dataset, Mutation, PrepayMode, SessionInfo } from "../types";
import { useUi } from "../ui-store";
import { uid } from "../utils";
import { errorReason } from "./errors";
import { applyMutationToDataset } from "./reducer";
import { canWait, type Sent } from "./outbox";
import { ApiError, demoSource, fetchSession, googleSource } from "./sources";

type AppMode = "loading" | "google" | "demo" | "signedOut";

// When this page load started: a session answer from before it (the cached copy) isn't confirmed yet
const LOADED_AT = Date.now();

/**
 * `recheck`: ask the server again on mount — the cookie may have changed behind our back (right after
 * the OAuth redirect, say). Only the app's shell and the login page do; everything else that reads the
 * data uses the answer they got. (It used to be every component: a page change mounts dozens of them,
 * so each tap went back to the server and the new page rendered a second time when the answer came.)
 * Coming back to the app re-checks too (refetch on window focus).
 */
export function useSession(recheck = false) {
  return useQuery({ queryKey: ["session"], queryFn: fetchSession, staleTime: 5 * 60_000, retry: 1, refetchOnMount: recheck ? "always" : false });
}

export function useMode(recheck = false): { mode: AppMode; session: SessionInfo | undefined } {
  const { data, dataUpdatedAt } = useSession(recheck);
  const demo = useUi((s) => s.demo);
  if (data?.user) return { mode: "google", session: data };
  if (demo) return { mode: "demo", session: data };
  // Never redirect to /login on a cached answer — wait for the server to confirm.
  if (dataUpdatedAt < LOADED_AT) return { mode: "loading", session: data };
  return { mode: "signedOut", session: data };
}

/** Where the data comes from now (null while nobody is signed in), and the key its query is cached under */
function useSource() {
  const { mode, session } = useMode();
  const user = session?.user?.sub;
  const locale = usePrefs((s) => s.locale);
  return useMemo(() => {
    const key = ["dataset", mode, user ?? "local"] as const;
    const source = mode === "google" && user ? googleSource(locale, user) : mode === "demo" ? demoSource(locale) : null;
    return { key, source, mode };
  }, [mode, user, locale]);
}

/** Everything there is: the sheet, or the demo. Pages read it through PageGate, which waits for it. */
export function useDataset() {
  const { key, source, mode } = useSource();
  return useQuery<Dataset>({
    queryKey: key,
    queryFn: () => source!.load(),
    enabled: source !== null,
    // Retry what can clear up by itself (network, rate limits, Google down). Refusals won't: an
    // expired login goes to /login (see AppShell), a full Drive or a lost sheet shows why at once.
    retry: (count, err) => count < 1 && !(err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 429),
    staleTime: mode === "google" ? 60_000 : Infinity,
    refetchOnWindowFocus: mode === "google",
  });
}

/** The data as it is when it's asked for: for what saves later than it was drawn (once something has finished moving) */
export function useLatestDataset() {
  const qc = useQueryClient();
  const { key } = useSource();
  return () => qc.getQueryData<Dataset>(key);
}

export interface MutateOptions {
  /**
   * The save failed: hand the user's edits back (reopen the form, restore the draft).
   * Runs before the optimistic change is rolled back. May return a toast action, e.g. "Review".
   */
  onFailure?: () => { label: string; onClick: () => void } | void;
}

interface Vars extends MutateOptions {
  ms: Mutation[];
  /** The form stays on screen with the user's edits (onFailure, or a dialog awaiting save()). */
  kept?: boolean;
}

/**
 * A change with the writes that go along with it (see linkedPlanChanges and linkedPaymentChanges: an extra payment's
 * expense deleted takes it off its loan; a loan corrected updates the payments logged at its old figure).
 * Worked out when the change is applied — against everything written before it — and sent in that order.
 */
const inFull = new WeakMap<Vars, Mutation[]>();
/** how removed extra payments affected their loan, so an undo puts them back as they were */
const removedModes = new Map<string, PrepayMode>();

/** The only way to change the data: shown at once, then sent through the outbox. */
export function useMutate() {
  const qc = useQueryClient();
  const { key, source, mode } = useSource();
  const { t } = useI18n();
  const { mutate, mutateAsync } = useMutation<Sent, Error, Vars, { prev?: Dataset }>({
    // Writes go one at a time, in order, so row lookups in the sheet never race each other: the outbox
    // sees to that, and keeps the ones that can't be sent (no signal) until they can.
    mutationFn: (vars) => source!.apply(inFull.get(vars) ?? vars.ms),
    // offline too: by default they'd be held back in memory, and lost when the app is closed
    networkMode: "always",
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Dataset>(key);
      if (prev) {
        let next = prev;
        const all: Mutation[] = [];
        for (const m of vars.ms) {
          const before = next;
          next = applyMutationToDataset(before, m);
          // an extra payment's expense changed: its loan follows…
          const plans = linkedPlanChanges(before, next, removedModes);
          for (const f of plans) next = applyMutationToDataset(next, f);
          // …and a loan changed (by the user or just above): its logged payments follow
          const payments = linkedPaymentChanges(before, next, next.settings.currency);
          for (const f of payments) next = applyMutationToDataset(next, f);
          all.push(m, ...plans, ...payments);
        }
        inFull.set(vars, all);
        qc.setQueryData<Dataset>(key, next);
      }
      return { prev };
    },
    // Defined here rather than per mutate() call so it still runs after the calling form unmounts.
    onError: (err, { onFailure, kept }, ctx) => {
      const action = onFailure?.() ?? undefined;
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      const reason = errorReason(err, t);
      // The optimistic "Saved" / "Undo" toasts are now wrong — replace them with the explanation.
      toast.dismiss();
      // One toast per failure burst (a budget save can be two writes).
      toast.error(t("err.notSaved"), {
        id: "save-error",
        description: kept || onFailure ? `${reason} ${t("err.kept")}` : reason,
        duration: 12_000,
        action,
      });
    },
    onSuccess: ({ syncedAt }) => {
      toast.dismiss("save-error"); // a retry went through
      if (syncedAt) qc.setQueryData<Dataset>(key, (ds) => (ds ? { ...ds, meta: { ...ds.meta, syncedAt } } : ds));
    },
    onSettled: (res) => {
      // Once the queue drains, re-read the sheet so we match any edits made in Google Sheets. (One that has
      // to wait: OutboxSync does, once it's gone.)
      if (mode === "google" && !res?.kept && qc.isMutating({ mutationKey: undefined }) <= 1) {
        qc.invalidateQueries({ queryKey: key });
      }
    },
  });
  return useMemo(
    () => ({
      /**
       * Apply now, sync in the background. On failure the change is rolled back and explained. What only makes sense
       * together (a loan and its accounts) goes in one call: sent in order, and none of the rest once one is refused.
       */
      mutate: (m: Mutation | Mutation[], opts?: MutateOptions) => mutate({ ms: [m].flat(), ...opts }),
      /** For dialogs that stay open until the sheet confirms: rejects (after rollback + toast) on failure. */
      save: (m: Mutation | Mutation[]) => mutateAsync({ ms: [m].flat(), kept: true }),
    }),
    [mutate, mutateAsync],
  );
}

/**
 * For dialogs that stay open until the sheet confirms the write. `run` resolves true once saved (or, with
 * no signal, once it's kept here to be sent later);
 * on failure it resolves false and the dialog keeps the user's input (the error toast says why).
 */
export function useSaving() {
  const [saving, setSaving] = useState(false);
  const run = async (write: () => Promise<unknown>) => {
    setSaving(true);
    try {
      await write();
      return true;
    } catch {
      return false;
    } finally {
      setSaving(false);
    }
  };
  return [saving, run] as const;
}

/**
 * The ids of what a dialog adds, by what each one is ("plan", "debt"), the same for as long as it's open. Part of what was
 * saved can be in the sheet when the rest is refused: saved again, it's written over instead of added twice.
 */
export function useNewIds() {
  const [ids] = useState(() => new Map<string, string>());
  return useCallback(
    (prefix: string, what = prefix) => {
      const id = ids.get(what) ?? uid(prefix);
      ids.set(what, id);
      return id;
    },
    [ids],
  );
}

/** Reads the sheet again */
export function useRefresh() {
  const qc = useQueryClient();
  const { key } = useSource();
  return () => qc.invalidateQueries({ queryKey: key });
}

/** The same, asked for by the user ("Sync now"): one that doesn't get through says so. What they have to do something about has a banner (SheetTrouble). */
export function useSyncNow() {
  const qc = useQueryClient();
  const { key } = useSource();
  const { t } = useI18n();
  return async () => {
    await qc.invalidateQueries({ queryKey: key });
    const now = qc.getQueryState(key);
    const offline = now?.fetchStatus === "paused";
    if (offline || (now?.error && canWait(now.error))) {
      toast.error(t("sync.failed"), { id: "sync-now", description: offline ? t("err.why.network") : errorReason(now?.error, t) });
    }
  };
}

/**
 * What the last load ran into, as it is when it's asked for. For what's on the error screen itself (LoadError), which
 * can't use useDataset: one more reader of a load that failed starts it again, which hides the screen, which comes
 * back with one more reader…
 */
export function useLatestError() {
  const qc = useQueryClient();
  const { key } = useSource();
  return () => qc.getQueryState(key)?.error ?? null;
}

/** Why what's on the screen can't be brought up to date, when that takes the user to put right (a spreadsheet in the trash, say) */
export function useSheetTrouble(): { error: unknown } | null {
  const { data, error } = useDataset();
  // no signal, or Google busy, clears up by itself: the sync icon says it
  return data && error && !canWait(error) ? { error } : null;
}
