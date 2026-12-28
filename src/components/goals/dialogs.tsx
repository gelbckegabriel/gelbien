"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useMutate, useSaving } from "@/lib/data/hooks";
import { useI18n } from "@/lib/i18n";
import type { Goal } from "@/lib/types";
import { parseAmount, round2 } from "@/lib/utils";
import { Button } from "../ui/button";
import { MoneyInput } from "../ui/form";
import { Sheet } from "../ui/sheet";

/** Money added to a goal tracked by hand */
export function AddMoneyDialog({ open, goal, onClose }: { open: boolean; goal: Goal | null; onClose: () => void }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const [saving, run] = useSaving();
  const [amount, setAmount] = useState("");
  const value = parseAmount(amount);
  if (!goal) return null;
  const save = async () => {
    if (!value || saving) return;
    if (!(await run(() => mutate.save({ op: "upsertGoal", goal: { ...goal, saved: round2(goal.saved + value) } })))) return;
    toast.success(`${goal.name}: ${f.amount(goal.saved + value)}`);
    onClose();
  };
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && !saving && onClose()}
      title={t("goals.addMoneyTitle", { name: goal.name })}
      description={t("goals.addMoneyHint")}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" onClick={save} disabled={!value || saving} className="px-8">
            {saving ? t("common.saving") : t("common.save")}
          </Button>
        </div>
      }
    >
      <MoneyInput value={amount} onChange={setAmount} placeholder="0.00" data-autofocus className="h-14 text-2xl font-semibold" />
      <p className="mt-2 text-sm text-ink-3">
        {f.amount(goal.saved)} → <span className="text-ink">{f.amount(goal.saved + value)}</span> {t("goals.of", { target: f.amount(goal.target) })}
      </p>
    </Sheet>
  );
}
