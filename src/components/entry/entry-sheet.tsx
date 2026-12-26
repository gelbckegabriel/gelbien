"use client";

import { Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Sheet } from "../ui/sheet";
import { SaveButton } from "./ticket";

/** What can be done with what's on the ticket */
export interface EntryActions {
  onSave: () => void;
  /** for something that's saved already */
  onRemove?: () => void;
  saving: boolean;
  /** nothing can be pressed (by default, while it's saving) */
  disabled?: boolean;
  /** money in: the buttons go green */
  green?: boolean;
}

/** The window every ticket opens in. Phones save and delete at the bottom of it; larger screens on the ticket's stub (StubActions). */
export function EntrySheet({
  wide,
  open,
  onClose,
  keepOpen,
  title,
  header,
  actions,
  saveLabel,
  children,
}: {
  wide: boolean;
  open: boolean;
  onClose: () => void;
  /** closing it does nothing for now (it's saving) */
  keepOpen?: boolean;
  title: string;
  header: React.ReactNode;
  actions: EntryActions;
  /** instead of "Save", at the bottom of phones */
  saveLabel?: string;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const { onSave, onRemove, saving, disabled = saving, green } = actions;
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && !keepOpen && onClose()}
      title={title}
      header={header}
      className={cn("sm:bg-bg", wide ? "max-w-[1080px]" : "sm:max-w-xl")}
      footer={
        !wide && (
          <div className="flex items-center gap-2">
            {onRemove && (
              <Button variant="danger" size="icon" onClick={onRemove} aria-label={t("common.delete")} className="h-12 w-12">
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
            <SaveButton green={green} saving={saving} disabled={disabled} onClick={onSave} className="flex-1">
              {saveLabel}
            </SaveButton>
          </div>
        )
      }
    >
      {children}
    </Sheet>
  );
}

/** Save, on the stub of a wide ticket, with delete under it — or, for something new, whatever `second` does. */
export function StubActions({ onSave, onRemove, saving, disabled = saving, green, second }: EntryActions & { second?: { label: string; onClick: () => void } }) {
  const { t } = useI18n();
  const under = onRemove ? { label: t("common.delete"), onClick: onRemove } : second;
  return (
    <div className="text-center">
      <SaveButton green={green} saving={saving} disabled={disabled} onClick={onSave} className="w-full rounded-[15px]" />
      {under && (
        <button
          type="button"
          onClick={under.onClick}
          disabled={disabled}
          className={cn("mt-1 min-h-9 w-full rounded-lg px-1 text-[13px] leading-tight text-ink-3 transition-colors disabled:opacity-50", onRemove ? "hover:text-bad" : "hover:text-ink")}
        >
          {under.label}
        </button>
      )}
    </div>
  );
}
