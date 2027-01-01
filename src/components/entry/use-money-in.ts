"use client";

import { Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ask } from "@/lib/ask";
import { useMutate } from "@/lib/data/hooks";
import type { EntryPrefill } from "@/lib/entry-link";
import { useI18n } from "@/lib/i18n";
import { goesDraft, goesOf, NO_GOES, shareOut, type GoesDraft } from "@/lib/money-goes";
import { keptPrices, pricesOf } from "@/lib/split";
import type { MoneyIn, MoneyInKind } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { amountText, isValidISODate, parseAmount, round2, todayISO, uid } from "@/lib/utils";
import { GOES_OVER } from "./goes-to";
import { unshredTicket } from "./shredder";

export interface MoneyInDraft {
  amount: string;
  /** what it was added up from, when it was */
  prices: number[];
  date: string;
  kind: MoneyInKind;
  from: string;
  description: string;
  notes: string;
  goes: GoesDraft;
}

function moneyInDraft(entry: MoneyIn | null, prefill: EntryPrefill | null): MoneyInDraft {
  if (entry) return { amount: amountText(entry.amount), prices: keptPrices(pricesOf(entry)), date: entry.date, kind: entry.kind, from: entry.from, description: entry.description, notes: entry.notes, goes: goesDraft(entry) };
  const blank: MoneyInDraft = { amount: "", prices: [], date: todayISO(), kind: "gift", from: "", description: "", notes: "", goes: NO_GOES };
  return prefill?.moneyIn ? { ...blank, amount: prefill.amount, date: prefill.date, from: prefill.merchant } : blank;
}

/** Money in on the add sheet: what's typed, and saving or deleting it. Not an expense at all (see MoneyIn), so it has its own fields. */
export function useMoneyIn({ editing, draft, prefill }: {
  editing: MoneyIn | null;
  /** typed before a save that failed (same id, so retrying can't add it twice) */
  draft: MoneyIn | null;
  prefill: EntryPrefill | null;
}) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const [value, setValue] = useState(() => moneyInDraft(draft ?? editing, prefill));
  const [error, setError] = useState<string | undefined>();
  const amountRef = useRef<HTMLInputElement>(null);
  const describe = (m: MoneyIn) => `+${f.money(m.amount)} · ${m.description || m.from || t(`in.kind.${m.kind}`)}`;

  return {
    value,
    error,
    amountRef,
    /** the entry it's about: its old amount isn't counted twice in the preview */
    id: editing?.id ?? draft?.id,
    change: (patch: Partial<MoneyInDraft>) => {
      setValue((v) => ({ ...v, ...("amount" in patch && { prices: [] }), ...patch }));
      if (patch.amount !== undefined) setError(undefined);
    },
    /** its id, or null when there's something missing */
    save: (): string | null => {
      const amount = round2(parseAmount(value.amount));
      if (!(amount > 0)) {
        setError(t("form.requiredAmount"));
        amountRef.current?.focus();
        return null;
      }
      // more to the categories than came in: it says so under them already
      if (value.goes.to === "categories" && shareOut(value.goes.lines, amount).over > 0) {
        document.getElementById(GOES_OVER)?.scrollIntoView({ block: "center", behavior: "smooth" });
        return null;
      }
      const now = new Date().toISOString();
      const entry: MoneyIn = {
        id: editing?.id ?? draft?.id ?? uid("in"),
        date: isValidISODate(value.date) ? value.date : todayISO(),
        amount,
        kind: value.kind,
        from: value.from.trim(),
        description: value.description.trim(),
        notes: value.notes.trim(),
        createdAt: editing?.createdAt || draft?.createdAt || now,
        updatedAt: now,
        goes: goesOf(value.goes, amount),
        prices: keptPrices(value.prices),
      };
      mutate.mutate({ op: "upsertMoneyIn", entry }, { onFailure: () => reopenAfterFailure(t("err.review"), (open) => open({ editingIn: editing, draftIn: entry })) });
      toast.success(editing ? t("in.updated") : t("in.saved"), {
        description: describe(entry),
        action: { label: t("common.undo"), onClick: () => mutate.mutate(editing ? { op: "upsertMoneyIn", entry: editing } : { op: "deleteMoneyIn", id: entry.id }) },
      });
      return entry.id;
    },
    /** false when it was left there after all */
    remove: async (): Promise<boolean> => {
      if (!editing || !(await ask({ icon: Trash2, title: t("in.deleteConfirm"), detail: describe(editing), action: t("common.delete") }))) return false;
      mutate.mutate({ op: "deleteMoneyIn", id: editing.id });
      toast(t("in.deleted"), {
        description: describe(editing),
        action: {
          label: t("common.undo"),
          onClick: () => {
            mutate.mutate({ op: "upsertMoneyIn", entry: editing });
            unshredTicket(editing.id);
          },
        },
      });
      return true;
    },
  };
}

/**
 * A save failed after its form had closed: it opens again with what was typed. If the user is already
 * entering the next one, that isn't clobbered: the error offers "Review" instead.
 */
export function reopenAfterFailure(review: string, reopen: (open: ReturnType<typeof useUi.getState>["openExpense"]) => void) {
  const ui = useUi.getState();
  const again = () => reopen(ui.openExpense);
  if (!ui.expense.open) return again();
  return { label: review, onClick: again };
}
