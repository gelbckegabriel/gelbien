"use client";

import { Check, Copy } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { ENTRY_PATH } from "@/lib/entry-link";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** What automations are made with, to copy into them: this app's own address, and the text with the words to replace */
export function AutomationLink() {
  const { t } = useI18n();
  return (
    <dl className="mt-5 divide-y divide-line/70 rounded-2xl border border-line bg-surface-2/50">
      <CopyRow label={t("guide.link.address")} text={`${window.location.origin}${ENTRY_PATH}#`} />
      <CopyRow label={t("guide.link.text")} text="amount=AMOUNT&card=CARD&merchant=MERCHANT" />
    </dl>
  );
}

function CopyRow({ label, text }: { label: string; text: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(id);
  }, [copied]);
  return (
    <div className="flex items-center gap-3 py-2.5 pl-4 pr-2.5">
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-ink-3">{label}</dt>
        {/* selectable, for where copying isn't allowed */}
        <dd className="mt-0.5 select-all font-mono [overflow-wrap:anywhere] text-[13px] leading-snug text-ink">
          {/* breaks before an "&" rather than inside a word */}
          {text.split(/([A-Z]{4,}|(?=&))/).filter(Boolean).map((part, i) => (
            <Fragment key={i}>
              {part.startsWith("&") && <wbr />}
              <span className={cn(/^[A-Z]{4,}$/.test(part) && "text-gold-bright")}>{part}</span>
            </Fragment>
          ))}
        </dd>
      </div>
      <button
        type="button"
        onClick={() => void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined)}
        className={cn(
          "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-gold/60",
          copied ? "border-good/40 text-good" : "border-line text-ink-2 hover:text-ink",
        )}
        aria-label={`${t(copied ? "guide.copied" : "guide.copy")}: ${label}`}
      >
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {t(copied ? "guide.copied" : "guide.copy")}
      </button>
    </div>
  );
}
