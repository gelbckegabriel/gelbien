"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useMutate, useSaving } from "@/lib/data/hooks";
import { CATEGORY_COLORS, INSTITUTIONS } from "@/lib/defaults";
import { estimatedValue, latestBalances, netWorth, signedBalance } from "@/lib/goals";
import { owedOn } from "@/lib/plans";
import { useI18n } from "@/lib/i18n";
import { ACCOUNT_TYPES, DEBT_TYPES, isDebt, type Account, type AccountType, type BalanceSnapshot, type Dataset, type Goal } from "@/lib/types";
import { cn, isValidISODate, parseAmount, round2, todayISO, uid } from "@/lib/utils";
import { ACCOUNT_TYPE_ICON, CategoryIcon } from "../icons";
import { Button } from "../ui/button";
import { Field, Input, MoneyInput, Select, Switch, Textarea } from "../ui/form";
import { ColorPicker } from "../ui/color-picker";
import { Sheet } from "../ui/sheet";

// ---------------------------------------------------------------------------
// Add money (goals tracked by hand)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------

export function AccountDialog({ ds, open, account, onClose }: { ds: Dataset; open: boolean; account: Account | null; onClose: () => void }) {
  const { t } = useI18n();
  const mutate = useMutate();
  const [saving, run] = useSaving();
  const last = account ? latestBalances(ds.balances).get(account.id) : undefined;
  const [name, setName] = useState(account?.name ?? "");
  const [institution, setInstitution] = useState(account?.institution ?? "");
  const [type, setType] = useState<AccountType>(account?.type ?? "savings");
  const [color, setColor] = useState(account?.color ?? CATEGORY_COLORS[(ds.accounts.length + 2) % 8]);
  const [balance, setBalance] = useState(last ? String(last.balance) : "");
  const [archived, setArchived] = useState(account?.archived ?? false);
  const [notes, setNotes] = useState(account?.notes ?? "");
  const [depreciation, setDepreciation] = useState(account?.depreciation ? String(account.depreciation) : "");
  const valid = name.trim().length > 0;

  const save = async () => {
    if (!valid || saving) return;
    const next: Account = {
      id: account?.id ?? uid("acc"),
      name: name.trim(),
      institution: institution.trim(),
      type,
      color,
      archived,
      notes: notes.trim(),
      // only something you own can lose value (a car); anything else keeps what's recorded
      depreciation: type === "property" ? Math.max(0, Math.min(100, round2(parseAmount(depreciation)))) : 0,
    };
    const writes = [mutate.save({ op: "upsertAccount", account: next })];
    const value = round2(parseAmount(balance));
    const closing = archived && !account?.archived;
    // A closed account drops to zero so it stops counting toward net worth from now on.
    if (closing) writes.push(mutate.save({ op: "saveBalances", balances: [{ accountId: next.id, date: todayISO(), balance: 0 }] }));
    else if (balance.trim() !== "" && (!last || last.balance !== value)) {
      writes.push(mutate.save({ op: "saveBalances", balances: [{ accountId: next.id, date: todayISO(), balance: value }] }));
    }
    if (!(await run(() => Promise.all(writes)))) return;
    toast.success(t("acc.saved"));
    onClose();
  };

  const remove = async () => {
    if (!account || saving) return;
    // With balances from before today it's closed instead, like a category in use: deleting would take
    // its balances out of every past month's net worth. Once closed, deleting erases it for good.
    if (!account.archived && ds.balances.some((b) => b.accountId === account.id && b.date < todayISO())) {
      if (!window.confirm(t("acc.closeInstead"))) return;
      const writes = [
        mutate.save({ op: "upsertAccount", account: { ...account, archived: true } }),
        mutate.save({ op: "saveBalances", balances: [{ accountId: account.id, date: todayISO(), balance: 0 }] }),
      ];
      if (!(await run(() => Promise.all(writes)))) return;
      toast.success(t("acc.closed"));
      onClose();
      return;
    }
    if (!window.confirm(t("acc.deleteConfirm"))) return;
    mutate.mutate({ op: "deleteAccount", id: account.id });
    toast(t("acc.deleted"));
    onClose();
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && !saving && onClose()}
      title={account ? t("acc.edit") : t("acc.add")}
      footer={
        <div className="flex items-center gap-2">
          {account && (
            <Button variant="danger" size="icon" onClick={remove} aria-label={t("common.delete")}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          <Button variant="ghost" className="ml-auto" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" className="px-8" onClick={save} disabled={!valid || saving}>
            {saving ? t("common.saving") : t("common.save")}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("acc.name")}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("acc.namePh")} data-autofocus={account ? undefined : ""} maxLength={80} />
        </Field>
        <Field label={t("acc.institution")}>
          <Input list="gelbien-institutions" value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Neo Financial" maxLength={80} />
          <datalist id="gelbien-institutions">
            {INSTITUTIONS.map((i) => (
              <option key={i} value={i} />
            ))}
          </datalist>
        </Field>
        <Field label={t("acc.type")}>
          <Select value={type} onChange={(e) => setType(e.target.value as AccountType)}>
            {/* what you have, then what you owe */}
            <optgroup label={t("nw.assets")}>
              {ACCOUNT_TYPES.filter((ty) => !isDebt(ty)).map((ty) => (
                <option key={ty} value={ty}>
                  {t(`acc.type.${ty}`)}
                </option>
              ))}
            </optgroup>
            <optgroup label={t("nw.debts")}>
              {DEBT_TYPES.map((ty) => (
                <option key={ty} value={ty}>
                  {t(`acc.type.${ty}`)}
                </option>
              ))}
            </optgroup>
          </Select>
        </Field>
        <Field label={isDebt(type) ? t("acc.owed") : t("acc.balance")}>
          <MoneyInput value={balance} onChange={setBalance} placeholder="0.00" className={cn(isDebt(type) && "text-bad")} />
        </Field>
        {type === "property" && (
          <Field label={t("acc.depreciation")} className="sm:col-span-2">
            <div className="relative sm:max-w-[calc(50%-0.5rem)]">
              <Input inputMode="decimal" value={depreciation} onChange={(e) => setDepreciation(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="0" className="pr-24" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-3">{t("plans.f.rateUnit")}</span>
            </div>
            <p className="mt-1.5 text-xs text-ink-3">{t("acc.depreciationHint")}</p>
          </Field>
        )}
        <Field label={t("cfg.color")} className="sm:col-span-2">
          <ColorPicker value={color} onChange={setColor} />
        </Field>
        <Field label={t("goals.f.notes")} className="sm:col-span-2">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} className="min-h-16" />
        </Field>
        {account && (
          <div className="sm:col-span-2">
            <Switch checked={archived} onChange={setArchived} label={t("acc.archived")} />
          </div>
        )}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Monthly check-in
// ---------------------------------------------------------------------------

export function CheckInDialog({ ds, open, onClose }: { ds: Dataset; open: boolean; onClose: () => void }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const [saving, run] = useSaving();
  const active = ds.accounts.filter((a) => !a.archived);
  const latest = latestBalances(ds.balances);
  const [date, setDate] = useState(todayISO());
  // a loan or mortgage with a payment plan: what the plan says is owed by now, unless it was updated this month
  const plans = new Map(ds.plans.filter((p) => p.accountId && p.status === "active" && p.kind !== "installments").map((p) => [p.accountId, p]));
  const estimated = (id: string) => {
    const plan = plans.get(id);
    const last = latest.get(id);
    return plan && (!last || last.date.slice(0, 7) < date.slice(0, 7)) ? plan : null;
  };
  // something that loses value (a car) starts from its last value less the time since
  const depreciating = (a: Account) => {
    const last = latest.get(a.id);
    return a.depreciation > 0 && last && last.date < date ? last : null;
  };
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      active.map((a) => {
        const plan = estimated(a.id);
        const last = latest.get(a.id);
        return [a.id, plan ? String(owedOn(plan, ds, date)) : last ? String(estimatedValue(a, last, date)) : ""];
      }),
    ),
  );

  const draft: BalanceSnapshot[] = active
    .filter((a) => values[a.id]?.trim())
    .map((a) => ({ accountId: a.id, date, balance: round2(parseAmount(values[a.id])) }));
  const before = netWorth(ds).total;
  const after = netWorth({ accounts: ds.accounts, balances: [...ds.balances.filter((b) => b.date !== date || !draft.some((d) => d.accountId === b.accountId)), ...draft] }, date).total;

  const save = async () => {
    if (!draft.length || !isValidISODate(date) || saving) return;
    if (!(await run(() => mutate.save({ op: "saveBalances", balances: draft })))) return;
    toast.success(t("ci.saved"), { description: `${t("nw.total")}: ${f.amount(after)}` });
    onClose();
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && !saving && onClose()}
      title={t("ci.title")}
      description={t("ci.subtitle")}
      wide
      footer={
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-sm">
            <span className="text-ink-3">{t("ci.preview")}: </span>
            <span className={cn("tabular font-semibold", after < 0 ? "text-bad" : "text-ink")}>{f.amount(after)}</span>{" "}
            <span className={cn("tabular text-xs", after >= before ? "text-good" : "text-bad")}>
              ({after >= before ? "+" : "−"}
              {f.amount(Math.abs(after - before))})
            </span>
          </div>
          <Button variant="ghost" className="ml-auto" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" className="px-8" onClick={save} disabled={!draft.length || saving}>
            {saving ? t("common.saving") : t("ci.save")}
          </Button>
        </div>
      }
    >
      <div className="mb-4 max-w-48">
        <Field label={t("ci.date")}>
          <Input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <ul className="grid gap-x-8 gap-y-1 md:grid-cols-2">
        {active.map((a) => {
          const prev = latest.get(a.id);
          return (
            <li key={a.id} className="flex items-center gap-3 border-b border-line/50 py-3">
              <CategoryIcon icon={ACCOUNT_TYPE_ICON[a.type]} color={a.color} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-ink">{a.name}</p>
                <p className="truncate text-[11px] text-ink-3">
                  {estimated(a.id)
                    ? t("ci.fromPlan", { name: estimated(a.id)!.name })
                    : depreciating(a) && prev
                      ? t("ci.depreciated", { amount: f.amount(prev.balance), date: f.dateShort(prev.date), pct: f.rate(a.depreciation) })
                      : prev
                        ? t("ci.lastValue", { amount: f.amount(signedBalance(a, prev.balance)), date: f.dateShort(prev.date) })
                        : a.institution}
                </p>
              </div>
              <div className="w-32 shrink-0">
                <MoneyInput
                  value={values[a.id] ?? ""}
                  onChange={(v) => setValues((cur) => ({ ...cur, [a.id]: v }))}
                  placeholder="0.00"
                  aria-label={a.name}
                  className={cn("h-10 text-right", isDebt(a.type) && "text-bad")}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
