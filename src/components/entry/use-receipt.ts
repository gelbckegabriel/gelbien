"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { parseReceipt, type ReceiptResult } from "@/lib/ai/client";
import { useActiveAi } from "@/lib/ai/config";
import { aiErrorReason } from "@/lib/ai/errors";
import { errorReason } from "@/lib/data/errors";
import { MOST_RECEIPT_BYTES } from "@/lib/defaults";
import { useMode } from "@/lib/data/hooks";
import { uploadReceiptFile } from "@/lib/data/sources";
import { prepareReceipt, type PreparedReceipt } from "@/lib/files";
import { useI18n } from "@/lib/i18n";
import { readLocal, writeLocal } from "@/lib/local";
import type { Dataset } from "@/lib/types";
import { useFileDrop, useFilePaste } from "@/lib/use-file-drop";
import type { ReceiptNote } from "./receipt";

/** Whether an attached receipt is also uploaded to Drive — remembered from the last expense. */
const KEEP_KEY = "gelbien.keepReceipt";

/**
 * The receipt on the expense form: picked, pasted or dropped anywhere (while `active`), read by the user's AI
 * when there's one, and uploaded to their Drive on saving.
 */
export function useReceipt({ ds, active, initialFile, onAttached, onRead }: {
  ds: Dataset;
  active: boolean;
  /** one handed over from a paste or drop outside the form */
  initialFile: File | null;
  onAttached: () => void;
  /** fills in the form with what was read; returns how many fields that was */
  onRead: (read: ReceiptResult) => number;
}) {
  const { t, locale } = useI18n();
  const ai = useActiveAi();
  const { mode, session } = useMode();
  const [receipt, setReceipt] = useState<PreparedReceipt | null>(null);
  const [keep, setKeep] = useState(() => readLocal(KEEP_KEY) !== "0");
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState<ReceiptNote | null>(null);
  // they're numbered as they're picked, and `latest` is the one that's attached: what's read of one before it isn't about
  // this expense any more
  const picked = useRef(0);
  const latest = useRef(0);

  const attach = async (file: File) => {
    const mine = ++picked.current;
    let prepared: PreparedReceipt;
    try {
      prepared = await prepareReceipt(file);
    } catch (err) {
      toast.error((err as Error).message === "tooBig" ? t("form.receipt.tooBig") : t("form.receipt.badType"));
      return;
    }
    // a smaller one picked after it was ready first
    if (mine < latest.current) {
      if (prepared.previewUrl) URL.revokeObjectURL(prepared.previewUrl);
      return;
    }
    latest.current = mine;
    setReceipt(prepared);
    onAttached();
    if (!ai) return setNote({ tone: "muted", text: t("form.receipt.noAi") });
    setReading(true);
    setNote(null);
    try {
      const read = await parseReceipt(ai, prepared.ai, ds, locale);
      if (mine !== latest.current) return;
      const count = onRead(read);
      const foreign = read.currency && read.currency.toUpperCase() !== ds.settings.currency.toUpperCase() ? ` (${read.currency})` : "";
      setNote({ tone: "gold", text: t("form.receipt.filled", { count }) + foreign });
    } catch (err) {
      if (mine !== latest.current) return;
      setNote({ tone: "bad", text: t("form.receipt.failed", { error: aiErrorReason(err, t) }) });
    } finally {
      if (mine === latest.current) setReading(false);
    }
  };

  const attachFirst = useEffectEvent((file: File) => void attach(file));
  const handedOver = useRef(false);
  useEffect(() => {
    if (!initialFile || handedOver.current) return;
    handedOver.current = true;
    attachFirst(initialFile);
  }, [initialFile]);
  useFilePaste(active, (file) => void attach(file));
  const dragging = useFileDrop(active, (file) => void attach(file));

  // the preview is let go once another takes its place, or the form is gone
  useEffect(() => () => {
    if (receipt?.previewUrl) URL.revokeObjectURL(receipt.previewUrl);
  }, [receipt]);

  // Receipts only go to Drive when signed in with Google. Otherwise one only fills in the form (and goes to the AI provider, if any).
  const canKeep = mode === "google";
  return {
    receipt,
    reading,
    note,
    dragging,
    attach,
    /** "Save to my Drive", when that's possible */
    keep: canKeep ? { checked: keep, onChange: setKeep } : undefined,
    remove: () => {
      latest.current = ++picked.current;
      setReading(false);
      setReceipt(null);
      setNote(null);
    },
    /** Uploads it when it's to be kept, and gives back its link. A failed upload doesn't stop the expense: it says so and gives null, like when there's nothing to upload. */
    upload: async (name: string): Promise<string | null> => {
      if (!receipt) return null;
      writeLocal(KEEP_KEY, keep ? "1" : "0");
      if (!canKeep || !keep) return null;
      if (receipt.blob.size > MOST_RECEIPT_BYTES) {
        toast.error(t("err.receipt"), { description: t("err.receipt.tooBig") });
        return null;
      }
      const id = "receipt-upload";
      toast.loading(t("form.receipt.uploading"), { id });
      try {
        const { url } = await uploadReceiptFile(receipt.blob, name, session?.user?.sub);
        toast.dismiss(id);
        return url;
      } catch (err) {
        toast.dismiss(id);
        toast.error(t("err.receipt"), { description: errorReason(err, t) });
        return null;
      }
    },
  };
}
