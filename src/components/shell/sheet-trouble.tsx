"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, FilePlus2, Link2, Loader2, RefreshCw, RotateCcw } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ask } from "@/lib/ask";
import { errorReason, reasonForCode } from "@/lib/data/errors";
import { useDataset, useMode, useRefresh, useSheetTrouble } from "@/lib/data/hooks";
import { ApiError, outbox, recoverSheet } from "@/lib/data/sources";
import { useI18n, type MessageKey } from "@/lib/i18n";
import type { Dataset } from "@/lib/types";
import { Button, buttonClasses } from "../ui/button";
import { Collapse } from "../ui/collapse";

/** Why the server refused, as googleErrorCode says it; "" for anything else */
export const codeOf = (error: unknown): string => (error instanceof ApiError ? (error.code ?? "") : "");

const TITLES: Record<string, MessageKey> = { storage: "err.blocked.title", trashed: "err.title.trashed", lost: "err.title.lost" };

/** Whether there's a button for it: see Fixes */
export const hasFix = (code: string) => ["trashed", "lost", "access", "sheet", "storage"].includes(code);

/**
 * What the user can do about it, right where it's said: take the spreadsheet out of the trash, connect Google
 * again (signing out would lose what's waiting to be sent), make another… `data`: what this browser has of it.
 */
export function Fixes({ code, data, size = "sm" }: { code: string; data?: Dataset; size?: "sm" | "md" }) {
  const { t, f, locale } = useI18n();
  const { session } = useMode();
  const pathname = usePathname();
  const qc = useQueryClient();
  const refresh = useRefresh();
  const [busy, setBusy] = useState<"restore" | "new" | null>(null);

  const recover = async (what: Parameters<typeof recoverSheet>[0], done: MessageKey) => {
    setBusy(what.do);
    try {
      await recoverSheet(what, session?.user?.sub);
      await Promise.all([qc.invalidateQueries({ queryKey: ["session"] }), refresh()]);
      toast.success(t(done));
      // what couldn't go to the old one
      if (session?.user) void outbox.flush(session.user.sub);
    } catch (err) {
      toast.error(t("err.fix.failed"), { description: errorReason(err, t) });
    } finally {
      setBusy(null);
    }
  };
  // the one in the trash can still be had back, so another is for starting over; one that's gone starts from what's left of it here
  const copy = code === "lost" ? data : undefined;
  const startNew = async () => {
    const yes = await ask({
      icon: FilePlus2,
      tone: "gold",
      title: t(copy ? "err.fix.copyConfirm" : "err.fix.newConfirm"),
      detail: copy && t("err.fix.copyDetail", { n: copy.transactions.length, time: f.relative(copy.meta.syncedAt) }),
      body: t(copy ? "err.fix.copyBody" : code === "trashed" ? "err.fix.newTrashed" : "err.fix.newBody"),
      action: t("err.fix.newDo"),
    });
    if (yes) await recover({ do: "new", locale, data: copy }, "err.fix.newDone");
  };

  const link = buttonClasses("secondary", size);
  return (
    <>
      {code === "trashed" && (
        <Button size={size} disabled={!!busy} onClick={() => void recover({ do: "restore" }, "err.fix.restored")}>
          {busy === "restore" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />} {t("err.fix.restore")}
        </Button>
      )}
      {(code === "lost" || code === "access") && (
        <a href={`/api/auth/login?returnTo=${encodeURIComponent(pathname)}&locale=${locale}`} className={link}>
          <Link2 className="h-4 w-4" /> {t("err.fix.reconnect")}
        </a>
      )}
      {(code === "trashed" || code === "lost") && (
        <Button size={size} variant={code === "lost" ? "secondary" : "ghost"} disabled={!!busy} onClick={() => void startNew()}>
          {busy === "new" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FilePlus2 className="h-4 w-4" />} {t(copy ? "err.fix.copy" : "err.fix.new")}
        </Button>
      )}
      {code === "sheet" && session?.spreadsheetUrl && (
        <a href={session.spreadsheetUrl} target="_blank" rel="noreferrer" className={link}>
          <ExternalLink className="h-4 w-4" /> {t("err.openSheet")}
        </a>
      )}
      {code === "storage" && (
        <a href="https://one.google.com/storage" target="_blank" rel="noreferrer" className={link}>
          <ExternalLink className="h-4 w-4" /> {t("err.blocked.storage")}
        </a>
      )}
    </>
  );
}

/**
 * At the top of every page when something's wrong with the spreadsheet that won't clear up by itself, while there's
 * data to look at: it can be read but not written (`meta.warning`), some of its rows
 * can't be read (`meta.problem`), or what's on the screen is an older copy.
 */
export function SheetTrouble() {
  const { t, f } = useI18n();
  const { data, isFetching } = useDataset();
  const stale = useSheetTrouble();
  const refresh = useRefresh();
  // rows that can't be read: nothing else is wrong, so it's only said when there's nothing worse
  const problem = stale || data?.meta.warning ? undefined : data?.meta.problem;
  const code = stale ? codeOf(stale.error) : (data?.meta.warning ?? (problem ? "sheet" : ""));
  const show = !!data && (!!stale || !!code);
  const reason = stale ? errorReason(stale.error, t) : problem ? t(`err.sheet.${problem.kind}`, { ...problem }) : (reasonForCode(code, t) ?? t("err.why.unknown", { detail: code }));
  const now = { code, title: t(problem ? "err.title.unread" : (TITLES[code] ?? "err.title.stale")), reason, since: stale && data ? t("err.since", { time: f.relative(data.meta.syncedAt) }) : "" };
  // it keeps its words while it folds away
  const [last, setLast] = useState(now);
  if (show && (Object.keys(now) as (keyof typeof now)[]).some((k) => now[k] !== last[k])) setLast(now);
  return (
    <Collapse show={show} gap="pb-4">
      <div role="status" className="flex flex-wrap items-start gap-3 rounded-2xl border border-warn/30 bg-warn/10 p-4">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warn" />
        <div className="min-w-0 flex-1 basis-56 text-sm">
          <p className="font-medium text-ink">{last.title}</p>
          <p className="mt-0.5 text-pretty text-ink-2">
            {last.reason} {last.since && <span className="text-ink-3">{last.since}</span>}
          </p>
          <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
            <Fixes code={last.code} data={data} />
            {last.since && last.code !== "trashed" && last.code !== "lost" && (
              <Button size="sm" variant={hasFix(last.code) ? "ghost" : "secondary"} disabled={isFetching} onClick={() => void refresh()}>
                <RefreshCw className={isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"} /> {t("common.retry")}
              </Button>
            )}
          </div>
        </div>
      </div>
    </Collapse>
  );
}
