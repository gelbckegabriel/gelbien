"use client";

import { Camera, ExternalLink, FileText, Sparkles, X } from "lucide-react";
import type { PreparedReceipt } from "@/lib/files";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { GuardedLink } from "../shell/unsaved";
import { Collapse } from "../ui/collapse";
import { Switch } from "../ui/form";

export interface ReceiptNote {
  tone: "gold" | "bad" | "muted";
  text: string;
}

/** First on the ticket's stub, since a receipt can fill in the rest. Lights up while a file is dragged over the form. */
export function AddReceipt({ dragging, onPick }: { dragging: boolean; onPick: () => void }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onPick}
      className={cn(
        "flex min-h-[60px] w-full items-center gap-3 rounded-[14px] border border-dashed px-3 py-2 text-left outline-none transition-[background-color,border-color,scale] duration-200 focus-visible:ring-2 focus-visible:ring-gold/60",
        dragging ? "scale-[1.03] border-gold bg-gold-soft" : "border-gold/45 hover:bg-gold-soft/60",
      )}
    >
      <Camera className="h-5 w-5 shrink-0 text-gold-bright" strokeWidth={1.8} />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-gold-bright">{t("form.receipt.add")}</span>
        <span className="mt-0.5 block text-[11.5px] leading-tight text-ink-3">{t("form.receipt.how")}</span>
      </span>
    </button>
  );
}

/** The receipt once there's one: its picture, whether it's being read, what was read, and whether to keep it. */
export function ReceiptCard({
  receipt,
  reading,
  note,
  existingUrl,
  keep,
  onRemove,
  onLeave,
}: {
  receipt: PreparedReceipt | null;
  reading: boolean;
  note: ReceiptNote | null;
  /** one saved before */
  existingUrl: string;
  keep?: { checked: boolean; onChange: (v: boolean) => void };
  onRemove: () => void;
  /** following the link to the profile */
  onLeave: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="rounded-[14px] border border-gold/25 bg-gold-soft/50 p-2.5">
      <div className="flex items-center gap-3">
        <span className="relative grid h-12 w-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-surface-2 text-gold">
          {receipt?.previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
            <img src={receipt.previewUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <FileText className="h-5 w-5" />
          )}
          {reading && <span aria-hidden className="receipt-scan" />}
        </span>
        <div className="min-w-0 flex-1 text-[13px] leading-snug">
          {receipt ? (
            <>
              <p className="truncate font-medium text-ink">{receipt.name}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3">
                {reading ? (
                  <span className="text-gold-bright">{t("form.receipt.reading")}</span>
                ) : (
                  `${(receipt.blob.size / 1024).toFixed(0)} KB`
                )}
              </p>
            </>
          ) : !/^https:\/\//i.test(existingUrl) ? (
            // something else typed in the sheet, not a link the app made
            <p className="text-ink-2 [overflow-wrap:anywhere]">{existingUrl}</p>
          ) : (
            <a href={existingUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-medium text-gold-bright hover:underline">
              {t("form.receipt.view")} <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
        {receipt && (
          <button type="button" onClick={onRemove} className="shrink-0 rounded-lg p-1.5 text-ink-3 hover:bg-white/5 hover:text-ink" aria-label={t("form.receipt.remove")}>
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <Collapse show={!!receipt && !!note}>
        {note && (
          <p className={cn("flex items-start gap-1.5 pt-2.5 text-xs leading-relaxed", note.tone === "gold" ? "text-gold-bright" : note.tone === "bad" ? "text-bad" : "text-ink-3")}>
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {note.text}{" "}
              {note.tone === "muted" && (
                <GuardedLink href="/profile" onClick={onLeave} className="underline underline-offset-2">
                  {t("nav.profile")}
                </GuardedLink>
              )}
            </span>
          </p>
        )}
      </Collapse>
      {receipt && keep && (
        <div className="pt-2.5">
          <Switch checked={keep.checked} onChange={keep.onChange} label={<span className="text-xs">{t("form.receipt.keep")}</span>} />
        </div>
      )}
    </div>
  );
}
