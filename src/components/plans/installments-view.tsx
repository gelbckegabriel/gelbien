"use client";

import { Scale, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { ask } from "@/lib/ask";
import { useMutate } from "@/lib/data/hooks";
import { useI18n } from "@/lib/i18n";
import { installmentsOf, planStanding } from "@/lib/plans";
import type { Dataset, Plan } from "@/lib/types";
import { cn, monthOf, todayISO } from "@/lib/utils";
import { Button } from "../ui/button";
import { ToggleCard } from "../ui/form";
import { Sheet } from "../ui/sheet";

/** A saved installment plan: its parts, and cancelling what's still to come */
export function InstallmentsView({ ds, open, plan, onClose }: { ds: Dataset; open: boolean; plan: Plan; onClose: () => void }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const today = todayISO();
  const parts = installmentsOf(plan, ds.transactions);
  const standing = planStanding(plan, ds, today);
  const future = parts.filter((p) => p.date > today);

  const cancelRemaining = async () => {
    if (!(await ask({ icon: XCircle, title: t("plans.cancelConfirm"), detail: plan.name, body: t("plans.cancelBody"), action: t("plans.cancelRemaining"), cancel: t("plans.cancelKeep") }))) return;
    if (future.length) mutate.mutate({ op: "deleteTransactions", ids: future.map((p) => p.id) });
    mutate.mutate({ op: "upsertPlan", plan: { ...plan, status: "cancelled" } });
    toast(t("plans.cancelled"));
    onClose();
  };
  const remove = async () => {
    if (!(await ask({ icon: Trash2, title: t("plans.deleteInstallmentsConfirm"), detail: plan.name, body: t("plans.deleteInstallmentsBody"), action: t("common.delete") }))) return;
    if (future.length) mutate.mutate({ op: "deleteTransactions", ids: future.map((p) => p.id) });
    mutate.mutate({ op: "deletePlan", id: plan.id });
    toast(t("plans.deleted"));
    onClose();
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={plan.name}
      description={`${t("plans.kind.installments")} · ${t("plans.progress", { paid: standing.paid, count: parts.length || plan.count })}${standing.owed > 0 ? ` · ${t("plans.owed", { amount: f.amount(standing.owed) })}` : ""}`}
      footer={
        <div className="flex items-center gap-2">
          <Button variant="danger" size="icon" onClick={remove} aria-label={t("common.delete")}>
            <Trash2 className="h-4 w-4" />
          </Button>
          {plan.status === "active" && future.length > 0 && (
            <Button variant="ghost" onClick={cancelRemaining}>
              <XCircle className="h-4 w-4" /> {t("plans.cancelRemaining")}
            </Button>
          )}
          <Button variant="primary" className="ml-auto px-8" onClick={onClose}>
            {t("common.close")}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {parts.map((p, i) => {
            const paid = p.date <= today;
            return (
              <li key={p.id} className={cn("rounded-xl border px-2.5 py-2 text-xs", paid ? "border-line bg-white/[0.03] text-ink-3" : "border-gold/25 bg-gold-soft/40 text-ink-2")}>
                <span className="block">
                  {f.monthShort(monthOf(p.date))} {p.date.slice(2, 4) !== today.slice(2, 4) ? `’${p.date.slice(2, 4)}` : ""} · {i + 1}/{parts.length}
                </span>
                <span className={cn("tabular block text-[13px]", paid ? "text-ink-2" : "text-ink")}>{f.amount(p.amount)}</span>
              </li>
            );
          })}
        </ul>
        {plan.status === "active" && (
          <ToggleCard
            checked={plan.countAsDebt}
            onChange={(v) => mutate.mutate({ op: "upsertPlan", plan: { ...plan, countAsDebt: v } })}
            icon={<Scale />}
            title={t("plans.f.countAsDebt")}
            description={t("plans.f.countAsDebtHint")}
          />
        )}
      </div>
    </Sheet>
  );
}
