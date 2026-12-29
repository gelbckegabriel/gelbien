"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CloudOff, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorReason } from "@/lib/data/errors";
import { useDataset, useMode, useSheetTrouble } from "@/lib/data/hooks";
import { ApiError, outbox, outboxEvents, useOutbox } from "@/lib/data/sources";
import { useI18n } from "@/lib/i18n";
import { useUi } from "@/lib/ui-store";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Collapse } from "../ui/collapse";

// How soon to try again by ourselves; the phone saying it's online, or the app coming back to the front, doesn't wait
const RETRY_MS = [15_000, 30_000, 60_000, 120_000, 300_000];

/** Sends the changes this browser is keeping (outbox.ts) as soon as they can go, and says how it went. */
export function OutboxSync() {
  const { session } = useMode();
  const user = session?.user?.sub ?? null;
  const qc = useQueryClient();
  const { t } = useI18n();
  const held = useOutbox((s) => s.held);
  const why = useOutbox((s) => s.why);

  useEffect(() => {
    outboxEvents.sent = (count) => {
      toast.dismiss("sync-kept");
      toast.success(t(count === 1 ? "sync.sentOne" : "sync.sent", { n: count }), { id: "sync-sent" });
      void qc.invalidateQueries({ queryKey: ["dataset"] });
    };
    outboxEvents.refused = ({ ms }, error) => {
      // what the page shows has it still: back to what the sheet says
      void qc.invalidateQueries({ queryKey: ["dataset"] });
      // an expense, and the new recurring one it may have gone with
      const tx = ms.find((m) => m.op === "addTransaction" || m.op === "updateTransaction")?.tx;
      const bill = ms.find((m) => m.op === "upsertSubscription")?.sub;
      toast.error(t("sync.refused"), {
        description: errorReason(error, t),
        duration: Infinity,
        closeButton: true,
        action: tx ? { label: t("err.review"), onClick: () => useUi.getState().openExpense({ draft: tx, draftBill: bill }) } : undefined,
      });
    };
  }, [qc, t]);

  useEffect(() => {
    if (!user) return;
    void outbox.start(user);
    const go = () => {
      if (document.visibilityState === "visible" && outbox.pending(user).length) void outbox.flush(user);
    };
    window.addEventListener("online", go);
    window.addEventListener("focus", go);
    document.addEventListener("visibilitychange", go);
    return () => {
      window.removeEventListener("online", go);
      window.removeEventListener("focus", go);
      document.removeEventListener("visibilitychange", go);
    };
  }, [user]);

  // `why` is a new error after every try: each one that fails waits longer for the next
  const tries = useRef(0);
  useEffect(() => {
    if (!user || !held) {
      tries.current = 0;
      return;
    }
    const id = setTimeout(() => void outbox.flush(user), RETRY_MS[Math.min(tries.current++, RETRY_MS.length - 1)]);
    return () => clearTimeout(id);
  }, [user, held, why]);

  // The first one that has to wait says so where it was saved; after that the line at the top does. Also for what
  // was left from last time: that's counted before anything is tried, so there's no `why` yet
  const waiting = held > 0;
  const said = useRef(false);
  const saidLogin = useRef(false);
  useEffect(() => {
    if (!waiting) {
      said.current = saidLogin.current = false;
      return;
    }
    const first = !said.current;
    said.current = true;
    if (!why) return;
    // the login ran out, or someone else signed in: the session says so, and the shell goes to sign in
    if (why instanceof ApiError && (why.status === 401 || why.status === 409)) {
      if (saidLogin.current) return;
      saidLogin.current = true;
      toast.error(t("sync.session"), { id: "sync-kept", duration: 10_000 });
      void qc.invalidateQueries({ queryKey: ["session"] });
      return;
    }
    if (first) toast(t("sync.kept"), { id: "sync-kept", description: t(why instanceof ApiError ? "sync.keptGoogle" : "sync.keptBody"), icon: <CloudOff className="h-4 w-4 text-gold" /> });
  }, [waiting, why, qc, t]);

  return null;
}

/** "Last synced…", or how many changes are waiting to be. `failed`: what's shown is from before, the last try didn't get through */
export function useSyncText(): { text: string | undefined; held: number; failed: boolean } {
  const { t, f } = useI18n();
  const { data, isError, isPaused } = useDataset();
  const held = useOutbox((s) => s.held);
  const failed = isError || isPaused;
  if (held) return { text: t(held === 1 ? "sync.heldOne" : "sync.held", { n: held }), held, failed };
  return { text: data ? t(failed ? "sync.failedSince" : "prof.data.lastSync", { time: f.relative(data.meta.syncedAt) }) : undefined, held, failed };
}

/** At the top of every page while there are changes the sheet doesn't have yet */
export function WaitingLine() {
  const { t } = useI18n();
  const { session } = useMode();
  const { text, held } = useSyncText();
  const why = useOutbox((s) => s.why);
  const [trying, setTrying] = useState(false);
  const user = session?.user?.sub;
  const trouble = useSheetTrouble();
  // no signal is the usual; anything else needs its own words (a full Drive, say), unless they're in the banner above already
  const reason = trouble ? t("sync.heldFix") : why instanceof ApiError ? errorReason(why, t) : t("sync.heldBody");
  // it keeps its words while it folds away
  const [last, setLast] = useState({ text, reason });
  if (held && (last.text !== text || last.reason !== reason)) setLast({ text, reason });
  const retry = async () => {
    if (!user || trying) return;
    setTrying(true);
    await outbox.flush(user);
    setTrying(false);
  };
  return (
    <Collapse show={held > 0} gap="pb-4">
      <div role="status" className="flex items-center gap-3 rounded-2xl border border-gold/25 bg-gold-soft/40 py-2.5 pl-4 pr-2.5">
        <CloudOff className="h-[18px] w-[18px] shrink-0 text-gold" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">{last.text}</p>
          <p className="text-[12.5px] leading-snug text-ink-3">{last.reason}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={retry} disabled={trying} className="shrink-0 text-gold hover:text-gold-bright">
          <RefreshCw className={cn("h-4 w-4", trying && "animate-spin")} /> {t("sync.now")}
        </Button>
      </div>
    </Collapse>
  );
}
