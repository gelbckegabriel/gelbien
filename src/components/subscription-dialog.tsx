"use client";

import { Ban, Check, Gift, Pause, Receipt, Repeat, StickyNote, Trash2, TrendingUpDown } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { billPayments, withCycle, yearAhead, type YearAhead } from "@/lib/bills";
import { BRAND } from "@/lib/brand";
import { useDataset, useMutate, useSaving } from "@/lib/data/hooks";
import { knownMerchants } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { CYCLES, PRIORITIES, type Cycle, type Dataset, type Priority, type SubKind, type SubStatus, type Subscription } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { addDays, cn, parseAmount, round2, todayISO, uid } from "@/lib/utils";
import { PRIORITY_COLORS } from "./charts/kit";
import { AmountField } from "./entry/amount";
import { DateField, DayField, SelectField, TextField } from "./entry/cells";
import { SubcategoryChips } from "./entry/chips";
import { Detail, Extras, type Extra } from "./entry/extras";
import { useEntryLayout } from "./entry/layout";
import { AllPicksButton, Picker, useSettled, type StripHandle } from "./entry/picker";
import { PillPanel, PillSelect } from "./entry/pills";
import { SaveButton, Ticket } from "./entry/ticket";
import { CoinSwitch, LILAC } from "./entry-switch";
import { PaymentIcon } from "./pickers";
import { Button } from "./ui/button";
import { Calendar } from "./ui/calendar";
import { Collapse } from "./ui/collapse";
import { Textarea } from "./ui/form";
import { ColorDot, MoneyText } from "./ui/misc";
import { Sheet } from "./ui/sheet";

export function SubscriptionDialog() {
  const state = useUi((s) => s.subscription);
  const close = useUi((s) => s.closeSubscription);
  const { data } = useDataset();
  if (!data) return null;
  return <SubscriptionForm key={state.nonce} ds={data} open={state.open} editing={state.editing} onClose={close} />;
}

/**
 * A bill or a subscription, on the expense form's ticket: what it's charged and how often, and the next
 * twelve months punched where it's charged. The coin says which of the two it is.
 */
function SubscriptionForm({ ds, open, editing, onClose }: { ds: Dataset; open: boolean; editing: Subscription | null; onClose: () => void }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const [saving, run] = useSaving();
  const { wide, swipe } = useEntryLayout();
  const strip = useRef<StripHandle>(null);
  const today = todayISO();
  const shown = ds.categories.filter((c) => !c.archived || c.name === editing?.category);
  // a new subscription starts in the Subscriptions category; a new bill in the first one (housing, by default)
  const defaultCategory = (kind: SubKind) => (kind === "subscription" ? shown.find((c) => c.icon === "Repeat") : undefined)?.name ?? shown[0]?.name ?? "";
  const categoryPicked = useRef(!!editing);
  // a new bill starts essential, a new subscription important, until a priority is picked
  const defaultPriority = (kind: SubKind): Priority => (kind === "bill" ? "essential" : "important");
  const priorityPicked = useRef(!!editing);
  const [s, setS] = useState<Subscription>(
    () =>
      // (a monthly one from before it had a day goes by the date it knows: shown as its day)
      (editing && withCycle(editing, editing.cycle, today)) ?? {
        id: uid("sub"),
        name: "",
        category: defaultCategory("bill"),
        amount: 0,
        cycle: "monthly",
        billingDay: null,
        payment: ds.settings.paymentMethods[0] ?? "",
        status: "active",
        trialEnd: "",
        priority: defaultPriority("bill"),
        notes: "",
        nextCharge: "",
        kind: "bill",
        subcategory: "",
        merchant: "",
        varies: false,
      },
  );
  const merchants = useMemo(() => knownMerchants(ds.transactions).slice(0, 200), [ds.transactions]);
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [noting, setNoting] = useState(false);
  // what's missing is only said once it was tried to be saved
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<Subscription>) => setS((cur) => ({ ...cur, ...patch }));
  const value = round2(parseAmount(amount));
  const isSub = s.kind === "subscription";
  const currentCat = ds.categories.find((c) => c.name === s.category);
  const ahead = yearAhead({ ...s, amount: value }, ds.transactions, today);

  // what it has come to so far, for one that changes: a year of it, so winter doesn't count for more
  const past = useMemo(() => (editing ? billPayments(editing, ds.transactions).slice(0, 12) : []), [editing, ds.transactions]);
  const average = past.length > 1 ? round2(past.reduce((a, x) => a + x.amount, 0) / past.length) : null;

  const setKind = (kind: SubKind) =>
    set({
      kind,
      // free trials only exist for subscriptions
      ...(kind === "bill" && s.status === "trial" ? { status: "active" as const } : {}),
      ...(categoryPicked.current ? {} : { category: defaultCategory(kind), subcategory: "" }),
      ...(priorityPicked.current ? {} : { priority: defaultPriority(kind) }),
    });
  const setStatus = (status: SubStatus) => set({ status: s.status === status ? "active" : status });

  const missing = { amount: tried && !(value > 0), name: tried && !s.name.trim() };
  const save = async () => {
    if (saving) return;
    if (!s.name.trim() || !(value > 0)) return setTried(true);
    const sub = { ...s, name: s.name.trim(), merchant: s.merchant.trim(), amount: value, trialEnd: isSub && s.status === "trial" ? s.trialEnd : "" };
    if (!(await run(() => mutate.save({ op: "upsertSubscription", sub })))) return;
    toast.success(t("budget.subs.saved"));
    onClose();
  };
  const onSave = useSettled(strip, save);

  const remove = () => {
    if (!editing) return;
    mutate.mutate({ op: "deleteSubscription", id: editing.id });
    toast(t("budget.subs.deleted"), { action: { label: t("common.undo"), onClick: () => mutate.mutate({ op: "upsertSubscription", sub: editing }) } });
    onClose();
  };

  const picker = {
    items: shown.map((c) => ({ value: c.name, name: c.name, icon: c.icon, color: c.color })),
    value: s.category,
    onPick: (category: string) => {
      if (category === s.category) return;
      categoryPicked.current = true;
      set({ category, subcategory: "" });
    },
    label: t("form.category"),
  };
  const extras: Extra[] = [
    { key: "note", label: t("form.x.note"), icon: <StickyNote strokeWidth={1.8} />, on: noting || !!s.notes.trim(), onToggle: () => setNoting((n) => !n) },
    { key: "varies", label: t("rec.varies"), hint: t("rec.variesHint"), icon: <TrendingUpDown strokeWidth={1.8} />, on: s.varies, onToggle: () => set({ varies: !s.varies }) },
    ...(isSub ? [{ key: "trial", label: t("status.trial"), icon: <Gift strokeWidth={1.8} />, on: s.status === "trial", onToggle: () => setStatus("trial") }] : []),
    { key: "paused", label: t("status.paused"), hint: t("rec.pausedHint"), icon: <Pause strokeWidth={1.8} />, on: s.status === "paused", onToggle: () => setStatus("paused") },
    ...(editing ? [{ key: "cancelled", label: t("status.cancelled"), hint: t("rec.pausedHint"), icon: <Ban strokeWidth={1.8} />, on: s.status === "cancelled", onToggle: () => setStatus("cancelled") }] : []),
  ];

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && !saving && onClose()}
      title={editing ? t("budget.subs.edit") : t("budget.subs.new")}
      header={
        <CoinSwitch
          label={t("rec.kind")}
          value={s.kind}
          onChange={setKind}
          sides={[
            { value: "bill", label: t("budget.subs.kind.bill"), icon: Receipt, color: BRAND.gold },
            { value: "subscription", label: t("budget.subs.kind.subscription"), icon: Repeat, color: LILAC },
          ]}
        />
      }
      className={cn("sm:bg-bg", wide ? "max-w-[1080px]" : "sm:max-w-xl")}
      footer={
        !wide && (
          <div className="flex items-center gap-2">
            {editing && (
              <Button variant="danger" size="icon" onClick={remove} aria-label={t("common.delete")} className="h-12 w-12">
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
            <SaveButton saving={saving} disabled={saving} onClick={() => onSave()} className="flex-1" />
          </div>
        )
      }
    >
      <div data-entry style={{ ["--entry-tint" as string]: currentCat?.color }}>
        <Picker swipe={swipe} strip={strip} {...picker} moreLabel={{ more: t("form.more"), all: t("form.allCategories") }} />
        <Ticket
          wide={wide}
          name={s.category || t("form.requiredCategory")}
          nameButton={swipe ? (name) => <AllPicksButton {...picker} label={t("form.allCategories")}>{name}</AllPicksButton> : undefined}
          amount={
            <div className={cn("flex", wide ? "items-end gap-4" : "flex-col items-center gap-3")}>
              <AmountField
                aria-label={t("budget.subs.amount")}
                value={amount}
                onChange={setAmount}
                size={wide ? "4.75rem" : "3.25rem"}
                share={wide ? 0.68 : 1}
                invalid={missing.amount}
                data-autofocus={editing ? undefined : ""}
              />
              <PillSelect value={s.cycle} onChange={(v) => setS((cur) => withCycle(cur, v as Cycle, today))} label={t("budget.subs.cycle")} options={CYCLES.map((c) => ({ value: c, label: t(`rec.every.${c}`) }))} className={wide ? "mb-2" : undefined} />
            </div>
          }
          chips={<SubcategoryChips key={s.category} names={currentCat?.subcategories} value={s.subcategory} onChange={(subcategory) => set({ subcategory })} className={cn(!wide && "justify-center")} />}
          notes={
            <Collapse show={missing.amount || missing.name}>
              <div className={cn("space-y-1 text-xs text-bad", wide ? "pt-3" : "pt-2.5")}>
                {missing.amount && <p>{t("form.requiredAmount")}</p>}
                {missing.name && <p>{t("rec.needName")}</p>}
              </div>
            </Collapse>
          }
          ahead={<Punches ahead={ahead} status={s.status} />}
          words={
            <>
              <TextField wide={wide} title={t("budget.subs.name")} value={s.name} placeholder={t(`budget.subs.namePh.${s.kind}`)} aria-invalid={missing.name || undefined} onChange={(e) => set({ name: e.target.value })} maxLength={120} />
              {/* logged with every charge marked paid, instead of the name */}
              <TextField wide={wide} title={t("rec.by")} list="gelbien-sub-merchants" value={s.merchant} placeholder={t("budget.subs.merchantPh")} onChange={(e) => set({ merchant: e.target.value })} maxLength={120} />
            </>
          }
          facts={
            <>
              {/* monthly ones repeat on a day of the month; the others need one known date */}
              {s.cycle === "monthly" ? (
                <DayField wide={wide} phone={swipe} title={t("form.when")} value={s.billingDay} onChange={(billingDay) => set({ billingDay })} />
              ) : (
                <DateField wide={wide} phone={swipe} title={wide ? t("budget.subs.nextCharge") : t("form.when")} value={s.nextCharge} onChange={(nextCharge) => set({ nextCharge })} />
              )}
              <SelectField
                wide={wide}
                title={t("form.paidWith")}
                value={s.payment}
                onChange={(payment) => set({ payment })}
                options={[...new Set([...ds.settings.paymentMethods, s.payment].filter(Boolean))].map((m) => ({
                  value: m,
                  label: m,
                  icon: <PaymentIcon name={m} styles={ds.settings.paymentStyles} />,
                  fieldIcon: wide ? undefined : <PaymentIcon name={m} styles={ds.settings.paymentStyles} className="h-[18px] w-[18px] rounded-md [&_svg]:h-2.5 [&_svg]:w-2.5" />,
                }))}
              />
              {/* what every payment of it is logged as */}
              <SelectField
                wide={wide}
                title={t("form.priority")}
                value={s.priority}
                onChange={(v) => {
                  priorityPicked.current = true;
                  set({ priority: v as Priority });
                }}
                options={PRIORITIES.map((p) => ({ value: p, label: t(`priority.${p}`), icon: <ColorDot color={PRIORITY_COLORS[p]} className="h-2 w-2" /> }))}
              />
            </>
          }
          receipt={wide && <NextCharge ahead={ahead} status={s.status} amount={value} today={today} />}
          extras={<Extras wide={wide} items={extras} />}
          details={
            <>
              <Detail wide={wide} show={noting} title={t("budget.subs.notes")}>
                <Textarea value={s.notes} aria-label={t("budget.subs.notes")} placeholder={t("form.notesPh")} onChange={(e) => set({ notes: e.target.value })} maxLength={500} />
              </Detail>
              <Detail wide={wide} show={s.varies}>
                <p className="text-sm leading-relaxed text-ink-3">
                  {t("rec.variesHint")}
                  {average !== null && (
                    <>
                      {" "}
                      <span className="text-ink-2">{t("rec.average", { n: past.length, amount: f.money(average) })}</span>{" "}
                      {average !== value && (
                        <button type="button" onClick={() => setAmount(String(average))} className="rounded-md font-medium text-gold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-gold/60">
                          {t("rec.useAverage")}
                        </button>
                      )}
                    </>
                  )}
                </p>
              </Detail>
              <Detail wide={wide} show={isSub && s.status === "trial"}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-2">
                  {t("budget.subs.trialEnd")}
                  <PillPanel phone={swipe} label={t("budget.subs.trialEnd")} shown={s.trialEnd ? f.date(s.trialEnd) : t("rec.pickDate")} panelClass="w-[19rem]">
                    {(close) => (
                      <Calendar
                        value={s.trialEnd || addDays(today, 30)}
                        onPick={(trialEnd) => {
                          set({ trialEnd });
                          close();
                        }}
                      />
                    )}
                  </PillPanel>
                </div>
              </Detail>
            </>
          }
          actions={
            wide && (
              <div className="text-center">
                <SaveButton saving={saving} disabled={saving} onClick={() => onSave()} className="w-full rounded-[15px]" />
                {editing && (
                  <button type="button" onClick={remove} disabled={saving} className="mt-1 min-h-9 w-full rounded-lg px-1 text-[13px] leading-tight text-ink-3 transition-colors hover:text-bad disabled:opacity-50">
                    {t("common.delete")}
                  </button>
                )}
              </div>
            )
          }
        />
        <datalist id="gelbien-sub-merchants">
          {merchants.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </div>
    </Sheet>
  );
}

/** The next twelve months, punched where it's charged, and what that adds up to */
function Punches({ ahead, status }: { ahead: YearAhead; status: SubStatus }) {
  const { t, f } = useI18n();
  const off = status === "paused" || status === "cancelled";
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between gap-3 text-[13px] text-ink-3">
        <span>{t("rec.year")}</span>
        <span className="text-right">
          {off ? (
            t(`status.${status}`)
          ) : ahead.charges ? (
            <>
              {t(ahead.charges === 1 ? "rec.charge" : "rec.charges", { n: ahead.charges })} · <span className="tabular-nums font-medium text-ink">{f.amount(ahead.total)}</span>
            </>
          ) : (
            t("rec.noDate")
          )}
        </span>
      </div>
      <ol className="grid grid-cols-12">
        {ahead.months.map((m, i) => {
          const on = m.charges > 0;
          return (
            <li key={m.month} className="relative grid justify-items-center gap-1.5 text-center">
              {i > 0 && <span aria-hidden className="absolute left-[calc(-50%+17px)] right-[calc(50%+17px)] top-[13px] hidden border-t-[1.5px] border-dashed border-white/[0.12] sm:block" />}
              <span
                className={cn(
                  "grid h-[21px] w-[21px] place-items-center rounded-full text-[11px] font-semibold leading-none transition-colors duration-200 sm:h-7 sm:w-7 sm:text-xs",
                  !on ? "border-[1.5px] border-dashed border-white/15" : m.paid ? "bg-[color-mix(in_srgb,var(--entry-tint)_30%,var(--color-ticket))] text-[var(--entry-tint)]" : "bg-[var(--entry-tint)] text-white",
                )}
              >
                {m.paid ? <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5" strokeWidth={2.6} /> : m.charges > 1 ? m.charges : null}
              </span>
              <span className={cn("text-[10.5px] leading-tight tracking-tight sm:text-[11.5px]", on ? "text-ink-2" : "text-ink-3/60")}>{f.monthShort(m.month)}</span>
              <span className="sr-only">{m.paid ? t("rec.paid") : t(m.charges === 1 ? "rec.charge" : "rec.charges", { n: m.charges })}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** On the stub: when it's charged next */
function NextCharge({ ahead, status, amount, today }: { ahead: YearAhead; status: SubStatus; amount: number; today: string }) {
  const { t, f } = useI18n();
  const off = status === "paused" || status === "cancelled";
  const days = ahead.next ? Math.round((Date.parse(ahead.next) - Date.parse(today)) / 86400000) : 0;
  return (
    <div className="rounded-[14px] bg-white/[0.04] px-3.5 py-3">
      <p className="text-[12.5px] text-ink-3">{t("budget.subs.nextCharge")}</p>
      <p className="mt-0.5 whitespace-nowrap text-[25px] font-semibold leading-tight tracking-tight text-gold-bright">{off ? t(`status.${status}`) : ahead.next ? f.dateShort(ahead.next) : "—"}</p>
      {!off && ahead.next && (
        <p className="mt-1.5 flex items-baseline justify-between gap-2 whitespace-nowrap text-[12.5px] text-ink-3">
          {days === 0 ? t("common.today") : days === 1 ? t("rec.tomorrow") : t("rec.inDays", { n: days })}
          <span className="tabular-nums font-medium text-ink">
            <MoneyText text={f.amount(amount)} />
          </span>
        </p>
      )}
    </div>
  );
}
