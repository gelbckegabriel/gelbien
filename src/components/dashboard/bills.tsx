"use client";

import { CalendarClock, CalendarRange, Check, Trash2, TrendingUp, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { ask } from "@/lib/ask";
import { billTransaction, chargeKey, dueBills, priceRises, upcomingBills, type BillCharge, type LoggedCharge } from "@/lib/bills";
import { useMutate } from "@/lib/data/hooks";
import { useI18n, type Formatters } from "@/lib/i18n";
import { readLocalJson, writeLocal } from "@/lib/local";
import { commitments } from "@/lib/plans";
import type { Dataset, Mutation } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { addDays, cn, compare, dayOf, monthOf, round2, sum, todayISO } from "@/lib/utils";
import { CategoryIcon } from "../icons";
import { GuardedLink } from "../shell/unsaved";
import { Button } from "../ui/button";
import { Card, CardHeader } from "../ui/card";
import { FOLD_AWAY } from "@/lib/motion";

// Charges the user said not to log (paid by someone else, cancelled…). Per device is enough:
// they only matter for a few weeks, until the charge falls out of the "due" window.
const SKIPPED_KEY = "gelbien.bills.skipped";

function readSkipped(): Set<string> {
  const cutoff = addDays(todayISO(), -45);
  // each is a chargeKey: the bill's id and the date
  return new Set((readLocalJson<string[]>(SKIPPED_KEY) ?? []).filter((key) => key.split("|")[1] >= cutoff));
}

// shared, so skipping a bill on the "due" card also updates what's left to spend
const useSkipped = create<{ keys: ReadonlySet<string>; skip: (key: string) => void }>((set, get) => ({
  keys: readSkipped(),
  skip: (key) => {
    const next = new Set(get().keys).add(key);
    writeLocal(SKIPPED_KEY, [...next]);
    set({ keys: next });
  },
}));

// The charges logged a moment ago: their rows get the stamp, and one that would leave its list waits for it
const STAMPED_MS = 1100;
const useStamped = create<{ charges: readonly BillCharge[] }>(() => ({ charges: [] }));
function stamp(charges: BillCharge[]) {
  useStamped.setState((s) => ({ charges: [...s.charges, ...charges] }));
  setTimeout(() => useStamped.setState((s) => ({ charges: s.charges.filter((c) => !charges.includes(c)) })), STAMPED_MS);
}

/** Whether this charge was logged a moment ago */
const useJustPaid = (charge: BillCharge | null | undefined) => {
  const key = charge ? chargeKey(charge) : "";
  return useStamped((s) => s.charges.some((c) => chargeKey(c) === key));
};

/** "Paid", stamped on the row of a bill that was just logged (the row is `relative`): down it comes, the row gives a little, and it fades. */
export function PaidStamp({ charge, className }: { charge: BillCharge | null | undefined; className?: string }) {
  const { t } = useI18n();
  const on = useJustPaid(charge);
  // logged together, they come down one after the other
  const turn = useStamped((s) => (charge ? s.charges.findIndex((c) => chargeKey(c) === chargeKey(charge)) : -1));
  const [delay, setDelay] = useState(0);
  if (on && turn > 0 && delay !== Math.min(turn, 6) * 0.07) setDelay(Math.min(turn, 6) * 0.07);
  return (
    <AnimatePresence>
      {on && (
        <motion.span
          aria-hidden
          className={cn("paid-stamp", className)}
          style={{ ["--stamp-delay" as string]: `${delay}s` }}
          initial={{ opacity: 0, transform: "rotate(-17deg) scale(2.3)" }}
          animate={{ opacity: [0, 1, 1], transform: ["rotate(-17deg) scale(2.3)", "rotate(-8deg) scale(0.92)", "rotate(-9deg) scale(1)"] }}
          exit={{ opacity: 0, transition: { duration: 0.3 } }}
          transition={{ duration: 0.26, times: [0, 0.62, 1], ease: ["easeIn", "easeOut"], delay }}
        >
          {t("bills.paid")}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

/** Charges skipped on this device */
export const useSkippedBills = () => useSkipped((s) => s.keys);

/**
 * Logs charges as paid in one write (not one queued save per bill), with an undo. `paidOn`: paid ahead of the
 * charge (see billTransaction); `amounts`, by chargeKey: what the ones that change came to.
 */
export function useLogBills(ds: Dataset) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  return (charges: BillCharge[], paidOn?: string, amounts?: ReadonlyMap<string, number>) => {
    const txs = charges.map((c) => billTransaction(c, ds, undefined, paidOn, amounts?.get(chargeKey(c))));
    mutate.mutate(txs.length > 1 ? { op: "addTransactions", txs } : { op: "addTransaction", tx: txs[0] });
    stamp(charges);
    const total = f.money(round2(sum(txs, (x) => x.amount)));
    toast.success(txs.length > 1 ? t("bills.paidMany", { count: txs.length }) : t("bills.paidOne", { name: charges[0].sub.name }), {
      // the date too, when it isn't the charge date shown on the row
      description: paidOn && txs.length === 1 ? `${total} · ${f.dateShort(txs[0].date)}` : total,
      action: { label: t("common.undo"), onClick: () => mutate.mutate({ op: "deleteTransactions", ids: txs.map((tx) => tx.id) }) },
    });
  };
}

/** What every "log it" does: logs right away, or asks first when one of them has another amount every time. */
export function usePayBills(ds: Dataset) {
  const log = useLogBills(ds);
  const ask = useUi((s) => s.askBillAmounts);
  return (charges: BillCharge[], paidOn?: string) => (charges.some((c) => c.sub.varies) ? ask(charges, paidOn) : log(charges, paidOn));
}

/** What a charge was, or what it should be: "~" for one that changes */
export const chargeAmount = (f: Pick<Formatters, "money">, sub: BillCharge["sub"], paid?: { amount: number }) => (paid ? f.money(paid.amount) : `${sub.varies ? "~" : ""}${f.money(sub.amount)}`);

/** Takes a logged charge back: deletes the expense that paid it, after a confirm, with an undo. */
export function useUnpayBill(ds: Dataset) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  return async ({ sub, paid }: LoggedCharge) => {
    if (!paid || !(await ask({ icon: Trash2, title: t("bills.unpayConfirm"), detail: `${f.money(paid.amount)} · ${sub.name} · ${f.dateShort(paid.date)}`, body: t("bills.unpayBody"), action: t("common.delete") }))) return;
    const parts = paid.group ? ds.transactions.filter((x) => x.group === paid.group) : [];
    let undo: Mutation;
    if (parts.length > 1) {
      // one part of a split purchase: the other parts stay (a plain expense when only one is left)
      const rest = parts.filter((x) => x.id !== paid.id);
      mutate.mutate({ op: "saveTransactionGroup", group: paid.group, txs: rest.length > 1 ? rest : rest.map((x) => ({ ...x, group: "" })) });
      undo = { op: "saveTransactionGroup", group: paid.group, txs: parts };
    } else {
      mutate.mutate({ op: "deleteTransaction", id: paid.id });
      undo = { op: "addTransaction", tx: paid };
    }
    toast(t("exp.deleted"), { description: `${f.money(paid.amount)} · ${sub.name}`, action: { label: t("common.undo"), onClick: () => mutate.mutate(undo) } });
  };
}

/**
 * The ✓ beside a bill's charge. Not logged yet: logs it (dated today when paid ahead of the charge).
 * Logged: green, and on hover a red ✗ that deletes that expense, after a confirm.
 */
export function BillCheck({ ds, charge, className }: { ds: Dataset; charge: LoggedCharge; className?: string }) {
  const { t, f } = useI18n();
  const pay = usePayBills(ds);
  const unpay = useUnpayBill(ds);
  const { sub, paid } = charge;
  const base = "group grid h-8 w-8 shrink-0 place-items-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60";

  if (!paid) {
    const label = t("bills.payEarly", { name: sub.name });
    return (
      <button onClick={() => pay([charge], todayISO())} className={cn(base, "border-line text-ink-3 hover:border-good/40 hover:bg-good-soft hover:text-good", className)} aria-label={label} title={label}>
        <Check className="h-4 w-4" />
      </button>
    );
  }

  const label = t("bills.unpay", { date: f.dateShort(paid.date) });
  return (
    <button
      onClick={() => unpay(charge)}
      className={cn(base, "border-good/40 bg-good-soft text-good hover:border-bad/40 hover:bg-bad-soft hover:text-bad", className)}
      aria-label={`${sub.name}: ${label}`}
      title={label}
    >
      <Check className="h-4 w-4 group-hover:hidden group-focus-visible:hidden" />
      <X className="hidden h-4 w-4 group-hover:block group-focus-visible:block" />
    </button>
  );
}

/** "Were these paid?" — one row per bill charged recently with nothing logged for it. Hidden when there is none. */
export function DueBills({ ds, className }: { ds: Dataset; className?: string }) {
  const { t, f } = useI18n();
  const pay = usePayBills(ds);
  const skipped = useSkippedBills();
  const skipKey = useSkipped((s) => s.skip);
  const [showAll, setShowAll] = useState(false);
  const today = todayISO();
  const open = useMemo(() => dueBills(ds, today, skipped), [ds, today, skipped]);
  // one just logged stays where it was until its stamp has been seen
  const stamped = useStamped((s) => s.charges);
  const isOpen = (c: BillCharge) => open.some((x) => chargeKey(x) === chargeKey(c));
  const due = [...open, ...stamped.filter((c) => c.date <= today && !isOpen(c))].sort((a, b) => compare(a.date, b.date) || compare(a.sub.name, b.sub.name));
  const cats = new Map(ds.categories.map((c) => [c.name, c]));
  if (!due.length) return null;

  const skip = (c: BillCharge) => skipKey(chargeKey(c));
  const when = (date: string) => (date === today ? t("bills.today") : t("bills.chargedOn", { date: f.dateShort(date) }));
  const visible = showAll ? due : due.slice(0, 4);

  return (
    <Card className={cn("border-gold/25", className)}>
      <CardHeader
        title={t("bills.due.title")}
        subtitle={t("bills.due.subtitle")}
        action={
          due.length > 1 ? (
            <Button size="sm" variant="outline" disabled={!open.length} onClick={() => pay(open)}>
              <Check className="h-4 w-4" /> {t("bills.payAll")}
            </Button>
          ) : undefined
        }
      />
      {/* a divided list on phones; side-by-side tiles on wide screens, where full-width rows would be mostly gap */}
      <ul className="-mx-1 divide-y divide-line/50 lg:mx-0 lg:grid lg:grid-cols-2 lg:gap-2 lg:divide-y-0">
        <AnimatePresence initial={false}>
          {visible.map((c) => {
            const cat = cats.get(c.sub.category);
            return (
              <motion.li key={chargeKey(c)} layout exit={{ opacity: 0, height: 0, transition: FOLD_AWAY }} className="relative flex items-center gap-3 px-1 py-2.5 lg:rounded-xl lg:border lg:border-line lg:bg-surface-2/40 lg:px-3 lg:py-2">
                <CategoryIcon icon={cat?.icon ?? "Repeat"} color={cat?.color ?? "#6f7fe0"} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{c.sub.name}</span>
                  <span className="block text-xs leading-snug text-ink-3 lg:truncate">
                    {when(c.date)} · <span className="tabular">{chargeAmount(f, c.sub)}</span>
                    {/* what "Paid" logs it under */}
                    {c.sub.subcategory && ` · ${c.sub.subcategory}`}
                  </span>
                </span>
                <button onClick={() => skip(c)} disabled={!isOpen(c)} className="rounded-lg p-2 disabled:invisible text-ink-3 hover:bg-white/5 hover:text-ink" aria-label={t("bills.skip", { name: c.sub.name })} title={t("bills.skip", { name: c.sub.name })}>
                  <X className="h-4 w-4" />
                </button>
                {/* the stamp comes down where the button was */}
                <Button size="sm" variant="primary" disabled={!isOpen(c)} onClick={() => pay([c])} className="px-3 disabled:invisible">
                  <Check className="h-4 w-4" /> {t("bills.paid")}
                </Button>
                <PaidStamp charge={c} className="[--stamp-right:0.25rem] lg:[--stamp-right:0.75rem]" />
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      {due.length > 4 && (
        <button onClick={() => setShowAll((s) => !s)} className="mt-2 text-[13px] text-gold hover:underline">
          {showAll ? t("bills.showLess") : t("bills.showMore", { count: due.length - 4 })}
        </button>
      )}
    </Card>
  );
}

/** To the Budget page's list: how many of them can't be placed on a day (no billing day, no next charge), or only that it's there */
export function ManageBills({ ds, className }: { ds: Dataset; className?: string }) {
  const { t } = useI18n();
  const unscheduled = ds.subscriptions.filter((s) => s.status === "active" && !(s.cycle === "monthly" && s.billingDay) && !s.nextCharge).length;
  return (
    <GuardedLink href="/budget?side=month" className={cn("text-ink-3 hover:text-ink", className)}>
      {unscheduled > 0 ? t("bills.unscheduled", { count: unscheduled }) : t("bills.manage")} →
    </GuardedLink>
  );
}

/** What was paid for at a higher price than the list has, until the new one is saved: each goes to its bill on the Budget page, where it is */
export function PriceRises({ ds }: { ds: Dataset }) {
  const { t, f } = useI18n();
  const today = todayISO();
  const rises = useMemo(() => priceRises(ds, today).filter((r) => r.stale), [ds, today]);
  return rises.map(({ sub, from, to, yearly }) => (
    <GuardedLink key={sub.id} href={`/budget?side=month#bill-${encodeURIComponent(sub.id)}`} className="group mt-3 flex items-center gap-2 rounded-xl border border-warn/25 bg-warn-soft/60 px-3 py-2 text-xs text-ink-3 outline-none focus-visible:ring-2 focus-visible:ring-gold/60">
      <TrendingUp className="h-3.5 w-3.5 shrink-0 text-warn" />
      <span className="min-w-0 flex-1 leading-snug">
        <span className="font-medium text-warn">{t("bills.wentUp", { name: sub.name, to: f.money(to) })}</span> · {t("bills.wentUpBy", { from: f.money(from), yearly: f.money(yearly) })}
      </span>
      <span className="transition-colors group-hover:text-ink">→</span>
    </GuardedLink>
  ));
}

/** Bills charged in the next 30 days — kept short so it reads at a glance. */
export function UpcomingBills({ ds, className }: { ds: Dataset; className?: string }) {
  const { t, f } = useI18n();
  const [showAll, setShowAll] = useState(false);
  const today = todayISO();
  // paid-early ones stay, ticked green, so they can be seen (and undone)
  const items = useMemo(() => upcomingBills(ds, today, 30), [ds, today]);
  const total = round2(sum(items.filter((c) => !c.paid), (c) => c.sub.amount));
  const cats = new Map(ds.categories.map((c) => [c.name, c]));
  const visible = showAll ? items : items.slice(0, 5);
  const plansMonthly = ds.plans.length ? commitments(ds, today).thisMonth : 0;

  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader title={t("bills.upcoming.title")} subtitle={items.length ? t("bills.upcoming.subtitle", { total: f.money(total) }) : undefined} />
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-ink-3">
          <CalendarClock className="h-4 w-4 shrink-0" /> {t("bills.upcoming.none")}
        </p>
      ) : (
        <ul className="-mx-1 flex flex-1 flex-col gap-0.5">
          {visible.map((c) => {
            const cat = cats.get(c.sub.category);
            return (
              <li key={chargeKey(c)} className="relative flex max-h-16 flex-auto items-center gap-3 rounded-xl px-1 py-2">
                <span className="grid w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface-2/60 py-1 leading-none">
                  <span className="text-[15px] font-semibold text-ink">{dayOf(c.date)}</span>
                  <span className="mt-0.5 text-[10px] uppercase text-ink-3">{f.monthShort(monthOf(c.date))}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm", c.paid ? "text-ink-2" : "text-ink")}>{c.sub.name}</span>
                  {c.paid ? (
                    <span className="block truncate text-xs text-good">{t("bills.loggedOn", { date: f.dateShort(c.paid.date) })}</span>
                  ) : (
                    <span className="flex items-center gap-1.5 truncate text-xs text-ink-3">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: cat?.color ?? "#6f7fe0" }} />
                      <span className="truncate">{c.sub.subcategory ? `${c.sub.category} · ${c.sub.subcategory}` : c.sub.category}</span>
                    </span>
                  )}
                </span>
                <span className={cn("tabular shrink-0 text-sm font-medium", c.paid ? "text-ink-3" : "text-ink")}>{chargeAmount(f, c.sub, c.paid)}</span>
                <BillCheck ds={ds} charge={c} />
                <PaidStamp charge={c} />
              </li>
            );
          })}
        </ul>
      )}
      <PriceRises ds={ds} />
      {/* installments and loans, in a line: the Budget page's Commitments card has the rest */}
      {plansMonthly > 0 && (
        <GuardedLink href="/budget?side=month#plans" className="mt-3 flex items-center gap-2 rounded-xl border border-line/70 px-3 py-2 text-xs text-ink-3 transition-colors hover:text-ink">
          <CalendarRange className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 flex-1">{t("bills.plansLine", { amount: f.money(plansMonthly) })}</span>→
        </GuardedLink>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 text-[13px]">
        {items.length > 5 ? (
          <button onClick={() => setShowAll((s) => !s)} className="text-gold hover:underline">
            {showAll ? t("bills.showLess") : t("bills.showMore", { count: items.length - 5 })}
          </button>
        ) : (
          <span />
        )}
        <ManageBills ds={ds} />
      </div>
    </Card>
  );
}
