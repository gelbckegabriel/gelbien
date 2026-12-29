"use client";

import { QueryClient } from "@tanstack/react-query";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { MotionConfig } from "motion/react";
import { useEffect, useState } from "react";
import { Toaster } from "sonner";
import { toCacheText } from "@/lib/data/cache-text";
import { outbox } from "@/lib/data/sources";
import { restoreCache } from "@/lib/data/upgrade";
import { LOCALES, usePrefs } from "@/lib/i18n";
import { ConfirmBox } from "./shell/confirm-box";

const WEEK = 1000 * 60 * 60 * 24 * 7;
export const CACHE_KEY = "gelbien.cache";

const noopStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };

/** The page says which language it's in: a screen reader picks its voice by it, and the browser whether to offer a translation */
function PageLanguage() {
  const locale = usePrefs((s) => s.locale);
  useEffect(() => {
    document.documentElement.lang = LOCALES[locale].intl;
  }, [locale]);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: WEEK, retry: 1, refetchOnReconnect: true },
        },
      }),
  );
  const [persister] = useState(() =>
    createSyncStoragePersister({
      storage: typeof window === "undefined" ? noopStorage : window.localStorage,
      key: CACHE_KEY,
      throttleTime: 1000,
      serialize: toCacheText,
      // a copy that can't be read is dropped (and the sheet re-fetched), never shown half-broken
      deserialize: (cached) => restoreCache(cached, outbox.over),
    }),
  );

  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{
        persister,
        maxAge: WEEK,
        // Added fields need no bump (restoreCache fills them in): bump it only for a change an older copy
        // can't be upgraded from, like a field renamed or repurposed. (v4: splits, bills; v5: recurring merchant)
        buster: "v5",
        dehydrateOptions: {
          // Cache the Google-backed data (for instant start-up); demo data already lives in localStorage.
          // A cached "signed out" answer must never be trusted after an OAuth round-trip, so only
          // a signed-in session is persisted.
          // Not the writes: the outbox keeps the ones still to be sent (outbox.ts)
          shouldDehydrateMutation: () => false,
          // Also when the last refresh failed, as every one does without a signal: what was read before that is
          // still what the app opens with. (By default a failed query is left out, and the next launch starts blank.)
          shouldDehydrateQuery: (q) =>
            q.state.data !== undefined &&
            ((q.queryKey[0] === "session" && !!(q.state.data as { user?: unknown } | undefined)?.user) ||
              (q.queryKey[0] === "dataset" && q.queryKey[1] === "google")),
        },
      }}
    >
      <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 380, damping: 32 }}>
        {children}
        <ConfirmBox />
        <PageLanguage />
      </MotionConfig>
      <Toaster
        theme="dark"
        position="top-center"
        // Below the iPhone status bar / Dynamic Island: the app draws under it (viewport-fit=cover)
        offset={{ top: "calc(env(safe-area-inset-top) + 16px)" }}
        mobileOffset={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
        toastOptions={{
          style: { background: "#1a1a1f", border: "1px solid #ffffff1f", color: "#f4f1ea", borderRadius: "14px" },
        }}
      />
    </PersistQueryClientProvider>
  );
}
