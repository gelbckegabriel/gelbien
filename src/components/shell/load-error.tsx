"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, LogOut, RefreshCw, Trash2, UserRound } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { forgetKeys } from "@/lib/ai/config";
import { ask } from "@/lib/ask";
import { errorReason } from "@/lib/data/errors";
import { useLatestDataset, useLatestError, useMode } from "@/lib/data/hooks";
import { ApiError, outbox, signOut } from "@/lib/data/sources";
import { useI18n } from "@/lib/i18n";
import { useUi } from "@/lib/ui-store";
import { cn } from "@/lib/utils";
import { CACHE_KEY } from "../providers";
import { Button, buttonClasses } from "../ui/button";
import { Card } from "../ui/card";
import { codeOf, Fixes, hasFix } from "./sheet-trouble";
import { GuardedLink } from "./unsaved";

/** Forget what this browser keeps from the sheet: the cached data and chats (and AI insights, from when there were any). The sheet itself is untouched. */
export function clearCachedData() {
  try {
    for (const k of Object.keys(localStorage)) {
      if (k === CACHE_KEY || k.startsWith("gelbien.insights.") || k.startsWith("gelbien.chat.")) localStorage.removeItem(k);
    }
  } catch {
    /* storage blocked: nothing cached either */
  }
}

/** What was typed here that isn't in the sheet, and isn't for whoever comes next: the AI's keys, the last loan tried, how the last expense was paid */
function forgetWhatWasTyped() {
  forgetKeys();
  try {
    for (const k of ["gelbien.loanCalc", "gelbien.lastPayment"]) localStorage.removeItem(k);
  } catch {
    /* storage blocked: nothing kept either */
  }
}

/** Sign out and forget this browser's copy and what was typed in it — works even when the data or the server can't be reached. Asks first if that loses changes. */
export function useSignOut() {
  const { mode, session } = useMode();
  const { t } = useI18n();
  const qc = useQueryClient();
  const router = useRouter();
  const setDemo = useUi((s) => s.setDemo);
  const latest = useLatestDataset();
  const latestError = useLatestError();
  return async () => {
    const user = session?.user?.sub;
    const waiting = user ? outbox.pending(user).length : 0;
    if (waiting && !(await ask({ icon: LogOut, title: t("sync.signOutConfirm"), body: t(waiting === 1 ? "sync.signOutOne" : "sync.signOut", { n: waiting }), action: t("prof.signOut") }))) return;
    // the spreadsheet is gone: what this browser has may be all that's left
    if (latest() && codeOf(latestError()) === "lost" && !(await ask({ icon: LogOut, title: t("sync.signOutConfirm"), body: t("sync.signOutLast"), action: t("prof.signOut") }))) return;
    if (mode === "google") await signOut().catch(() => undefined);
    if (user) outbox.forget(user);
    setDemo(false);
    clearCachedData();
    forgetWhatWasTyped();
    qc.clear();
    router.replace("/login");
  };
}

/**
 * Shown when the data can't be loaded: why, in plain words, and every way out — what puts it right when
 * there's something (Fixes), retry, open the spreadsheet, clear this browser's copy, the profile page,
 * sign out — plus the raw error for support.
 */
export function LoadError({ error, onRetry, className }: { error: unknown; onRetry: () => void; className?: string }) {
  const { t } = useI18n();
  const { session } = useMode();
  const qc = useQueryClient();
  const pathname = usePathname();
  const leave = useSignOut();
  const code = codeOf(error);
  // there's no spreadsheet to look at, nor anything to say about what's in it
  const gone = code === "lost" || code === "trashed";
  const detail = error instanceof ApiError ? [error.status, error.code, error.message].filter(Boolean).join(" · ") : ((error as Error)?.message ?? String(error));

  const clearAndRetry = () => {
    clearCachedData();
    // starts the load over from nothing (no cached copy to fall back on)
    void qc.resetQueries({ queryKey: ["dataset"] });
    toast.success(t("prof.cache.cleared"));
  };

  return (
    <Card className={cn("mx-auto max-w-2xl", className)}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-bad/10 text-bad">
          <AlertTriangle className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-ink">{t("err.load")}</h2>
          <p className="mt-1 text-sm text-ink-2">{errorReason(error, t)}</p>
          {!gone && <p className="mt-1.5 text-xs text-ink-3">{t("err.safe")}</p>}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Fixes code={code} size="md" />
        <Button variant={hasFix(code) ? "ghost" : "primary"} onClick={onRetry}>
          <RefreshCw className="h-4 w-4" /> {t("common.retry")}
        </Button>
        {session?.spreadsheetUrl && !gone && code !== "sheet" && (
          <a href={session.spreadsheetUrl} target="_blank" rel="noreferrer" className={buttonClasses("secondary", "md")}>
            <ExternalLink className="h-4 w-4" /> {t("err.openSheet")}
          </a>
        )}
        {!hasFix(code) && (
          <Button variant="secondary" onClick={clearAndRetry}>
            <Trash2 className="h-4 w-4" /> {t("prof.cache.clear")}
          </Button>
        )}
        {pathname !== "/profile" && (
          <GuardedLink href="/profile" className={buttonClasses("ghost", "md")}>
            <UserRound className="h-4 w-4" /> {t("nav.profile")}
          </GuardedLink>
        )}
        <Button variant="ghost" onClick={() => void leave()}>
          <LogOut className="h-4 w-4" /> {t("prof.signOut")}
        </Button>
      </div>
      <details className="mt-4 text-xs text-ink-3">
        <summary className="cursor-pointer select-none hover:text-ink-2">{t("err.details")}</summary>
        <p className="mt-2 break-words font-mono">{detail}</p>
      </details>
    </Card>
  );
}
