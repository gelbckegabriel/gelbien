"use client";

import { Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { ask } from "@/lib/ask";
import { useMutate } from "@/lib/data/hooks";
import { useI18n } from "@/lib/i18n";
import { hasPast, installmentsOf, planStanding, stopped } from "@/lib/plans";
import type { Dataset, Plan } from "@/lib/types";
import { useMediaQuery } from "@/lib/use-media";
import { cn, round2, sum, todayISO } from "@/lib/utils";
import { StepsChart } from "../charts/steps-chart";
import { CategoryIcon } from "../icons";
import { Button } from "../ui/button";
import { Collapse } from "../ui/collapse";
import { Drawer } from "../ui/drawer";
import { Switch } from "../ui/form";
import { MoneyText } from "../ui/misc";
import { Sheet } from "../ui/sheet";

/**
 * A purchase in installments, looked up: what's left to pay, going down a step a month, and what it comes to. Beside
 * what's left, whether it counts as a debt. Nothing here is filled in, so there's nothing to save: what's still to come
 * can be cancelled, or all of it deleted.
 */
export function InstallmentsView({ ds, open, plan: opened, onClose }: { ds: Dataset; open: boolean; plan: Plan; onClose: () => void }) {
  const { t, f } = useI18n();
  const phone = useMediaQuery("(max-width: 639px)");
  const mutate = useMutate();
  // as it is by now: the switch changes it
  const plan = ds.plans.find((p) => p.id === opened.id) ?? opened;
  const look = ds.categories.find((c) => c.name === plan.category);
  const color = look?.color ?? "#6b6a72";
  const today = todayISO();
  const parts = installmentsOf(plan, ds.transactions);
  const standing = planStanding(plan, ds, today);
  const future = parts.filter((p) => p.date > today);
  const paid = parts.length - future.length;
  const counts = plan.status === "active" && standing.owed > 0;
  // some paid in past months: the rest can be cancelled, and those months keep it. Before that it can go for good.
  const past = hasPast(plan, ds, today);
  const canCancel = past && plan.status === "active" && future.length > 0;

  const cancelRemaining = async () => {
    if (!(await ask({ icon: XCircle, title: t("plans.cancelConfirm"), detail: plan.name, body: t("plans.cancelBody"), action: t("plans.cancelRemaining"), cancel: t("plans.cancelKeep") }))) return;
    if (future.length) mutate.mutate({ op: "deleteTransactions", ids: future.map((p) => p.id) });
    mutate.mutate({ op: "upsertPlan", plan: stopped(plan, today) });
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

  const title = (
    <span className={cn("flex min-w-0 items-center gap-3.5", phone && "mt-4")}>
      <CategoryIcon icon={look?.icon ?? "Package"} color={color} size="lg" />
      <span className="min-w-0">
        <span className="line-clamp-2 text-lg font-semibold leading-tight tracking-tight text-ink [overflow-wrap:anywhere]">{plan.name}</span>
        <span className="block truncate text-[13px] font-normal leading-snug tracking-normal text-ink-3">{[plan.category, plan.payment].filter(Boolean).join(" · ")}</span>
      </span>
    </span>
  );
  const footer = canCancel ? (
    <Button variant="ghost" className="-ml-2 px-2.5" onClick={cancelRemaining}>
      <XCircle className="h-4 w-4" /> {t("plans.cancelRemaining")}
    </Button>
  ) : past ? undefined : (
    <Button variant="ghost" className="-ml-2 px-2.5 text-bad hover:text-bad" onClick={remove}>
      <Trash2 className="h-4 w-4" /> {t("common.delete")}
    </Button>
  );
  const body = (
    <>
      <div className="flex min-h-6 items-center justify-between gap-4">
        <p className="text-[13px] text-ink-3">{t("plans.v.left")}</p>
        {counts && <Switch small checked={plan.countAsDebt} label={t("plans.x.debt")} title={t("plans.f.countAsDebtHint")} onChange={(countAsDebt) => mutate.mutate({ op: "upsertPlan", plan: { ...plan, countAsDebt } })} />}
      </div>
      <p className="tabular text-[38px] font-semibold leading-tight tracking-[-0.035em] text-ink sm:text-[42px]">
        <MoneyText text={f.money(standing.owed)} />
      </p>
      <Collapse show={counts && !plan.countAsDebt}>
        <p className="pt-1 text-[13px] text-ink-3">{t("plans.v.notCounted")}</p>
      </Collapse>
      {parts.length > 0 && (
        <>
          <StepsChart
            parts={parts}
            paid={paid}
            color={color}
            ariaLabel={t("plans.v.aria", { name: plan.name, total: f.amount(round2(sum(parts, (p) => p.amount))), from: f.monthYear(standing.start), to: f.monthYear(standing.end) })}
            className="-mx-[7px] mt-2.5 h-[116px] w-[calc(100%+14px)] sm:h-[146px]"
          />
          <div aria-hidden className="relative mt-1 flex justify-between text-[12.5px] text-ink-3">
            {/* one that today would lie over gives way */}
            <span className={cn(paid / parts.length < 0.3 && "invisible")}>{f.monthYear(standing.start)}</span>
            <span className={cn("absolute text-gold-bright", paid === 0 ? "left-0" : paid === parts.length ? "right-0" : "-translate-x-1/2")} style={paid > 0 && paid < parts.length ? { left: `${Math.min(94, Math.max(6, (paid / parts.length) * 100))}%` } : undefined}>
              {t("common.today")}
            </span>
            <span className={cn(paid / parts.length > 0.7 && "invisible")}>{f.monthYear(standing.end)}</span>
          </div>
        </>
      )}
      <dl className="mt-4 grid grid-cols-[1fr_1.3fr_1fr] border-t border-line pt-3.5 [&>*+*]:border-l [&>*+*]:border-line [&>*+*]:pl-3 sm:[&>*+*]:pl-5">
        <Fact label={t("common.total")} value={f.amount(round2(sum(parts, (p) => p.amount)) || plan.price)} />
        <Fact label={t("plans.f.installments")} value={parts.length || plan.count} note={parts[0] && `× ${f.amount(parts[0].amount)}`} />
        <Fact label={t("plans.v.paid")} value={paid} note={paid > 0 ? f.amount(round2(sum(parts.slice(0, paid), (p) => p.amount))) : undefined} />
      </dl>
    </>
  );

  if (phone)
    return (
      <Drawer open={open} onOpenChange={(o) => !o && onClose()} title={title} footer={footer}>
        <div className="pt-6">{body}</div>
      </Drawer>
    );
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title={title} footer={footer} className="max-w-[540px]">
      <div className="pt-2">{body}</div>
    </Sheet>
  );
}

function Fact({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[12.5px] text-ink-3 sm:text-[13px]">{label}</dt>
      <dd className="tabular flex flex-wrap items-baseline gap-x-1.5 text-[15px] font-semibold tracking-tight text-ink sm:text-base">
        {value}
        {note && <span className="text-[12px] font-normal tracking-normal text-ink-3 sm:text-[13px]">{note}</span>}
      </dd>
    </div>
  );
}
