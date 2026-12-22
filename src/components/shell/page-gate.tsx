"use client";

import { motion } from "motion/react";
import { usePathname } from "next/navigation";
import { useDataset, useMode, useRefresh, useSession } from "@/lib/data/hooks";
import { useI18n } from "@/lib/i18n";
import { useHydrated } from "@/lib/use-media";
import { LogoMark } from "../logo";
import { Skeleton } from "../ui/misc";
import { LoadError } from "./load-error";

export function useGate() {
  const hydrated = useHydrated();
  const { mode } = useMode();
  const { data } = useDataset();
  const pathname = usePathname();
  const isPublic = pathname === "/guide";
  // Profile works without the data (sign out, clear the cache, AI keys): the way out when loading fails.
  // The guide is only text, so it doesn't wait for the data either — and can be read before signing in.
  const standalone = pathname === "/profile" || isPublic;
  const signedOut = hydrated && mode === "signedOut";
  const shell = !hydrated || mode === "loading" ? "starting" : !signedOut ? "app" : isPublic ? "public" : "starting";
  return {
    shell: shell as "starting" | "app" | "public",
    /** signed out on a page that needs an account */
    toLogin: signedOut && !isPublic,
    standalone,
    /** the page's own content can show */
    open: shell === "public" || (shell === "app" && (standalone || !!data)),
  };
}

function Splash() {
  const { t } = useI18n();
  const { isPaused, isError } = useSession();
  return (
    <div className="fixed inset-0 grid place-items-center">
      <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }}>
        <LogoMark className="mx-auto h-14 w-14 animate-pulse" />
        {/* offline, with no copy kept here to open (signed out, or not opened in a while) */}
        {(isPaused || isError) && <p className="mt-5 max-w-64 text-center text-sm text-ink-3">{t("sync.needSignal")}</p>}
      </motion.div>
    </div>
  );
}

function ContentSkeleton() {
  return (
    <div className="space-y-4 pt-6">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-4 md:grid-cols-3">
        <Skeleton className="h-44 md:col-span-2" />
        <Skeleton className="h-44" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}

/**
 * Goes around every page's content: nothing inside it renders until there's a session and the data.
 * It sits in the pages, not in AppShell, because Next has to reach a page on the server to check that
 * opening it is instant — a layout that holds back its children hides them from that check.
 */
export function PageGate({ children }: { children: React.ReactNode }) {
  const { shell, open } = useGate();
  const ds = useDataset();
  const refresh = useRefresh();
  if (open) return children;
  if (shell === "starting") return <Splash />;
  if (ds.isError) return <LoadError error={ds.error} onRetry={() => refresh()} />;
  return <ContentSkeleton />;
}
