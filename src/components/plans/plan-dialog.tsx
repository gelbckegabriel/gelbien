"use client";

import { Archive, CalendarDays, CalendarRange, Landmark, Percent, Route, Scale, StickyNote, Trash2, TrendingDown } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ask } from "@/lib/ask";
import { BRAND } from "@/lib/brand";
import { useMutate, useNewIds, useSaving } from "@/lib/data/hooks";
import { summarizeMonth } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { readLocalJson, writeLocal } from "@/lib/local";
import { compareLoans, loanCourse, payingMore, plannedDate, type PayMore } from "@/lib/plan-sim";
import { extraIn, financed, hasPast, owedOn, planSchedule, planStanding, shiftDate, stopped, yearlySplit } from "@/lib/plans";
import { LOAN_KINDS, type Amortization, type Dataset, type Mutation, type Plan, type PlanKind, type PrepayMode } from "@/lib/types";
import { useView } from "@/lib/ui-store";
import { addMonths, amountText, clamp, cn, currentMonth, monthOf, monthsBetween, parseAmount, parseRate, round2, todayISO } from "@/lib/utils";
import { DataTable, GOLD } from "../charts/kit";
import { CourseSpark, INTEREST_COLOR, PRINCIPAL_COLOR, WAS_COLOR, type CourseMark } from "../charts/plan-charts";
import { AmountField } from "../entry/amount";
import { CategoryPill } from "../entry/category-pill";
import { NumberField, PanelField, SelectField, TextField } from "../entry/cells";
import { SubcategoryChips } from "../entry/chips";
import { EntrySheet, StubActions } from "../entry/entry-sheet";
import { Detail, type Extra } from "../entry/extras";
import { useEntryLayout } from "../entry/layout";
import type { PlanPath } from "../entry/path";
import { PathTicket } from "../entry/path-ticket";
import { AllPicksButton, Picker, useSettled, type StripHandle } from "../entry/picker";
import { PillPanel, PillSelect } from "../entry/pills";
import { shredTicket, unshredTicket } from "../entry/shredder";
import { CoinSwitch, LILAC } from "../entry-switch";
import { paymentOptions } from "../pickers";
import { Calendar } from "../ui/calendar";
import { Collapse } from "../ui/collapse";
import { Field, Input, MoneyInput, Textarea } from "../ui/form";
import { MoneyText } from "../ui/misc";
import { Slider, sliderMax } from "../ui/slider";
import { dropExtraPayments, extraPaymentExpense, hasAccounts, installmentChanges, withAccounts } from "./changes";
import { InstallmentsView } from "./installments-view";
import { useStops, useWithOthers } from "./with-others";
import { CATEGORY_ICON, DOWN, NO_DOWN, PLAN_LOOK, TERMS, termText } from "./kinds";
import { AlongTheLoan, InterestChart, OneTimeSlider, OwedChart, type PaidFrom } from "./loan-simulation";

const PART_COUNTS = Array.from({ length: 47 }, (_, i) => i + 2);

/** The last loan tried without saving it: there again next time (this browser only) */
const TRIED_KEY = "gelbien.loanCalc";
interface Tried {
  kind: PlanKind;
  price: string;
  down: string;
  rate: string;
  count: number;
  amortization: Amortization;
  start: string;
  extra: number;
  /** only the payment is known, and how much it is */
  know: boolean;
  monthly: string;
}
/**
 * Adds or edits a commitment, on a ticket: a loan (down payment, rate, term — or just the payment) or
 * installments (split into equal parts, logged as an expense each month at once). A loan's ticket turns over
 * to simulate it: what's owed and where the money goes, and what paying more does. Saved installments can be
 * cancelled (what's still to come is deleted).
 */
export function PlanDialog({ ds, open, plan, simulate, onClose }: { ds: Dataset; open: boolean; /** the plan to edit; null for a new one */ plan: Plan | null; /** opened to try a loan (the calculator): its details first, starting from the last one tried */ simulate?: boolean; onClose: () => void }) {
  if (plan?.kind === "installments") return <InstallmentsView ds={ds} open={open} plan={plan} onClose={onClose} />;
  return <PlanForm ds={ds} open={open} plan={plan} simulate={simulate} onClose={onClose} />;
}

/**
 * The commitment's window for a page: `edit` opens it (null: a new one; `simulate`: to try a loan), and
 * `dialog` goes at the end of the page.
 */
export function usePlanDialog(ds: Dataset) {
  // kept mounted while it closes, so the sheet can animate out; the nonce starts a fresh form each time
  const [state, setState] = useState<{ plan: Plan | null; simulate: boolean; nonce: number; open: boolean }>({ plan: null, simulate: false, nonce: 0, open: false });
  return {
    edit: (plan: Plan | null, simulate = false) => setState({ plan, simulate, nonce: Date.now(), open: true }),
    dialog: <PlanDialog key={`plan-${state.nonce}`} ds={ds} open={state.open} plan={state.plan} simulate={state.simulate} onClose={() => setState((s) => ({ ...s, open: false }))} />,
  };
}

function PlanForm({ ds, open, plan, simulate = false, onClose }: { ds: Dataset; open: boolean; plan: Plan | null; simulate?: boolean; onClose: () => void }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const [saving, run] = useSaving();
  const newId = useNewIds();
  const { wide, swipe } = useEntryLayout();
  const strip = useRef<StripHandle>(null);
  const today = todayISO();
  const currency = ds.settings.currency;
  const shown = ds.categories.filter((c) => !c.archived || c.name === plan?.category);
  const categoryFor = (k: PlanKind) => shown.find((c) => CATEGORY_ICON[k]?.includes(c.icon))?.name ?? shown[0]?.name ?? "";
  const [was] = useState(() => (simulate && !plan ? readLocalJson<Partial<Tried>>(TRIED_KEY) : null));

  const [mode, setMode] = useState<"loan" | "installments">("loan");
  const [kind, setKind] = useState<PlanKind>(plan?.kind ?? was?.kind ?? "mortgage");
  const [name, setName] = useState(plan?.name ?? "");
  const [category, setCategory] = useState(plan?.category ?? categoryFor(was?.kind ?? "mortgage"));
  const [subcategory, setSubcategory] = useState(plan?.subcategory ?? "");
  const [merchant, setMerchant] = useState(plan?.merchant ?? "");
  const [payment, setPayment] = useState(plan?.payment ?? ds.settings.paymentMethods[0] ?? "");
  // a lease, say: only the monthly payment is known (stored as interest-free payments adding up to the price)
  const [knowPayment, setKnowPayment] = useState(plan ? plan.rate === 0 : (was?.know ?? was?.kind === "lease"));
  const [price, setPrice] = useState(plan ? amountText(plan.price) : (was?.price ?? ""));
  const [down, setDown] = useState(plan ? (plan.downPayment ? amountText(plan.downPayment) : "") : (was?.down ?? ""));
  // the payment as the form shows it at first: unchanged (with the term and down payment), the price stays
  // exactly as saved — worked back from a rounded payment, it would drift by cents
  const [startMonthly] = useState(() => (plan && plan.rate === 0 ? amountText((plan.price - plan.downPayment) / plan.count) : ""));
  const [monthlyIn, setMonthlyIn] = useState(startMonthly || (was?.monthly ?? ""));
  const [rate, setRate] = useState(plan ? String(plan.rate) : (was?.rate ?? ""));
  const [count, setCount] = useState(plan?.count ?? was?.count ?? 300);
  const [firstDate, setFirstDate] = useState(plan?.firstDate ?? `${was?.start && was.start >= currentMonth() ? was.start : addMonths(currentMonth(), 1)}-01`);
  const [amortization, setAmortization] = useState<Amortization>(plan?.amortization ?? was?.amortization ?? "price");
  const [addAccounts, setAddAccounts] = useState(!plan);
  // what the car loses a year, until typed: about 15%
  const [lossIn, setLossIn] = useState<string | null>(null);
  const lossText = lossIn ?? (kind === "carLoan" ? "15" : "0");
  const loss = clamp(parseRate(lossText), 0, 100);
  const [notes, setNotes] = useState(plan?.notes ?? "");
  // installments started from here (an expense can be one too)
  const [instPrice, setInstPrice] = useState("");
  const [parts, setParts] = useState(12);
  const [firstPart, setFirstPart] = useState<"this" | "next">("this");
  const [countAsDebt, setCountAsDebt] = useState(true);
  const [withInterest, setWithInterest] = useState(false);
  const [totalIn, setTotalIn] = useState("");
  // extra payments made or planned, what's added to every payment from a month on, and new rates along the way:
  // taken off here, gone on save
  const [prepayments, setPrepayments] = useState(plan?.prepayments ?? []);
  const [extras, setExtras] = useState(plan?.extras ?? []);
  const [rateChanges, setRateChanges] = useState(plan?.rateChanges ?? []);
  // details that only show once asked for
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) =>
    setOpened((cur) => {
      const next = new Set(cur);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const [tried, setTried] = useState(false);

  const isInst = !plan && mode === "installments";
  const pickKind = (k: PlanKind) => {
    if (k === kind) return;
    setKind(k);
    if (plan) return;
    setCount(k === "mortgage" ? 300 : (TERMS[k]?.[TERMS[k]!.length - 2] ?? 36));
    setCategory(categoryFor(k));
    setSubcategory("");
    setKnowPayment(k === "lease");
    setAddAccounts(hasAccounts(k));
    if (NO_DOWN.includes(k)) setDown("");
  };
  const pickMode = (m: typeof mode) => {
    setMode(m);
    // the other one from its details, whatever was being tried on this one
    setTurned(false);
    setSubcategory("");
    setCategory(m === "loan" ? categoryFor(kind) : (shown.find((c) => c.name === category)?.name ?? shown[0]?.name ?? ""));
  };

  const priceValue = parseAmount(isInst ? instPrice : price);
  // with only the payment known there's no price to cap it at: the down payment is as typed
  const downValue = NO_DOWN.includes(kind) ? 0 : knowPayment ? parseAmount(down) : Math.min(parseAmount(down), priceValue);
  const currentCat = ds.categories.find((c) => c.name === category);
  // with no name typed it's called what it is
  const fallback = isInst ? subcategory || category : t(`plans.kind.${kind}`);

  const draft: Plan = useMemo(() => {
    const base = {
      id: plan?.id ?? "draft",
      name: name.trim() || fallback,
      category,
      subcategory,
      merchant: merchant.trim(),
      payment,
      extras,
      prepayments,
      rateChanges,
      accountId: plan?.accountId ?? "",
      status: plan?.status ?? ("active" as const),
      notes: notes.trim(),
      createdAt: plan?.createdAt || new Date().toISOString(),
      endedOn: plan?.endedOn ?? "",
    };
    if (isInst) {
      const total = withInterest && parseAmount(totalIn) > priceValue ? parseAmount(totalIn) : priceValue;
      return { ...base, kind: "installments", price: round2(total), downPayment: 0, rate: 0, count: parts, amortization: "price", firstDate: shiftDate(today, firstPart === "next" ? 1 : 0), countAsDebt };
    }
    const monthly = parseAmount(monthlyIn);
    return {
      ...base,
      kind,
      // only the payment known: payments with no interest that add up to the price
      price: knowPayment
        ? plan && plan.rate === 0 && monthlyIn === startMonthly && count === plan.count && round2(downValue) === plan.downPayment
          ? plan.price
          : round2(monthly * count + downValue)
        : round2(priceValue),
      downPayment: round2(downValue),
      rate: knowPayment ? 0 : clamp(parseRate(rate), 0, 100),
      count,
      amortization: knowPayment ? "price" : amortization,
      firstDate,
      countAsDebt: true,
    };
  }, [plan, name, fallback, category, subcategory, merchant, payment, notes, prepayments, extras, rateChanges, isInst, priceValue, withInterest, totalIn, parts, firstPart, countAsDebt, today, monthlyIn, startMonthly, kind, knowPayment, count, downValue, rate, amortization, firstDate]);

  const base = planSchedule(draft, currency);
  const standing = planStanding(draft, ds, today);
  const firstMonth = monthOf(draft.firstDate);
  // what's tried starts with the next payment: the first not made yet
  const from = !plan ? firstMonth : standing.next ? monthOf(standing.next.date) : addMonths(currentMonth(), 1);
  const extraNow = extraIn(extras, from);
  const [tryExtra, setTryExtra] = useState<number | null>(was?.extra || null);
  const [oneTime, setOneTime] = useState(0);
  const [oneDate, setOneDate] = useState<string | null>(null);
  const [oneMode, setOneMode] = useState<PrepayMode>("shorten");
  // money paid already: out of savings it's only the loan's; out of the month's money it's an expense too
  const [source, setSource] = useState<PaidFrom>("budget");
  // (worked out from the form until it's picked: the first payment can still move)
  const when = oneDate && monthOf(oneDate) >= firstMonth ? oneDate : plan ? plannedDate(from, today) : `${addMonths(firstMonth, 12)}-01`;
  const paidAlready = !!plan && when <= today;
  const owedThen = plan ? (when > today ? standing.owed : owedOn(draft, ds, when, today)) : financed(draft);
  const more: PayMore = { extra: tryExtra ?? extraNow, oneTime: Math.min(oneTime, owedThen), date: when, mode: oneMode };
  const next = isInst ? draft : payingMore(draft, more, from);
  const changed = next !== draft;
  const schedule = changed ? planSchedule(next, currency) : base;
  const c = compareLoans(base, schedule, more, plan ? (standing.next?.seq ?? Infinity) : 1);
  // the payment to come: none on a loan that's been paid off
  const over = !!plan && !standing.next;
  const pay = over ? null : ((plan ? schedule.find((p) => p.seq >= standing.next!.seq) : schedule[0]) ?? null);
  const last = schedule.at(-1) ?? null;
  const valid = financed(draft) > 0 && base.length > 0 && !!draft.category;

  // the loan's own terms changed while it's running: that rewrites it from the first payment, made ones too
  const rewrites =
    !!plan && standing.made.some(Boolean) && (draft.price !== plan.price || draft.downPayment !== plan.downPayment || draft.rate !== plan.rate || draft.count !== plan.count || draft.amortization !== plan.amortization || draft.firstDate !== plan.firstDate);

  // the details first, even to simulate: what's typed there is what the other side draws, so it's turned over from there
  const [turned, setTurned] = useState(false);
  const [chart, setChart] = useView("plans.chart", "owed", ["owed", "split", "others"] as const);
  const [asTable, setAsTable] = useView("plans.chart.table", "chart", ["chart", "table"] as const);

  // a loan being tried is kept as it changes
  useEffect(() => {
    if (!simulate || plan) return;
    writeLocal(TRIED_KEY, { kind, price, down, rate, count, amortization, start: monthOf(firstDate), extra: tryExtra ?? 0, know: knowPayment, monthly: monthlyIn } satisfies Tried);
  }, [simulate, plan, kind, price, down, rate, count, amortization, firstDate, tryExtra, knowPayment, monthlyIn]);

  // what it's worth and what's owed can go in Goals too, for a new loan
  const canAccounts = !plan && !isInst && hasAccounts(kind);
  const save = async () => {
    if (saving) return;
    if (!valid) {
      setTurned(false);
      return setTried(true);
    }
    let out: Plan = { ...next, id: plan?.id ?? newId("plan") };
    const changes: Mutation[] = [];
    if (isInst) {
      changes.push(...installmentChanges(out, newId));
    } else {
      if (canAccounts && addAccounts) {
        const debtName = t(kind === "mortgage" ? "plans.debtName.mortgage" : "plans.debtName.loan", { name: out.name });
        const linked = withAccounts(out, ds, { debtName, owed: standing.owed, loss, today, newId });
        out = linked.plan;
        changes.push(...linked.changes);
      }
      changes.push({ op: "upsertPlan", plan: out });
      const removed = (plan?.prepayments ?? []).filter((x) => !prepayments.includes(x));
      changes.push(...dropExtraPayments(out.id, removed, ds.transactions));
      if (more.oneTime > 0 && paidAlready && source === "budget") changes.push(extraPaymentExpense(out, { date: when, amount: more.oneTime, label: t("plans.extra.label"), newId }));
    }
    if (!(await run(() => mutate.save(changes)))) return;
    // tried, and taken on: the next one starts anew
    if (simulate && !plan) localStorage.removeItem(TRIED_KEY);
    if (more.oneTime > 0 && paidAlready) toast.success(t("plans.extra.saved"), { description: `${f.amount(more.oneTime)} · ${out.name}` });
    else toast.success(t("plans.saved"));
    onClose();
  };
  const onSave = useSettled(strip, save);

  const remove = async () => {
    if (!plan) return;
    // with payments from past months it's stopped instead, like an account that's closed: deleted, it would leave those
    // months' plans, and its payments would look like overspending in their category
    if (hasPast(plan, ds)) {
      const body = `${t("plans.stopBody")}${ds.accounts.some((a) => a.id === plan.accountId && !a.archived) ? ` ${t("plans.stopAccount")}` : ""}`;
      if (!(await ask({ icon: Archive, tone: "gold", title: t("plans.stopConfirm"), detail: plan.name, body, action: t("plans.stop") }))) return;
      mutate.mutate({ op: "upsertPlan", plan: stopped(plan) });
      toast(t("plans.stopped"), { action: { label: t("common.undo"), onClick: () => mutate.mutate({ op: "upsertPlan", plan }) } });
      onClose();
      return;
    }
    if (!(await ask({ icon: Trash2, title: t("plans.deleteConfirm"), detail: plan.name, body: t("plans.deleteBody"), action: t("common.delete") }))) return;
    mutate.mutate({ op: "deletePlan", id: plan.id });
    toast(t("plans.deleted"), {
      action: {
        label: t("common.undo"),
        onClick: () => {
          mutate.mutate({ op: "upsertPlan", plan });
          unshredTicket(plan.id);
        },
      },
    });
    shredTicket();
    onClose();
  };

  // ——— what's read and what's typed ———
  const look = PLAN_LOOK[kind];
  const missing = tried && !(financed(draft) > 0);
  const paidWith = <SelectField line wide={wide} title={t("form.paidWith")} value={payment} onChange={setPayment} options={paymentOptions(ds.settings, payment, wide)} />;

  const categoryItems = shown.map((x) => ({ value: x.name, name: x.name, icon: x.icon, color: x.color }));
  const picker = isInst
    ? {
        items: categoryItems,
        value: category,
        onPick: (v: string) => {
          if (v === category) return;
          setCategory(v);
          setSubcategory("");
        },
        label: t("form.category"),
      }
    : {
        // a saved loan stays the kind it is: its accounts and interest go by it
        items: (plan ? [kind] : LOAN_KINDS).map((k) => ({ value: k, name: t(`plans.kind.${k}`), icon: PLAN_LOOK[k].name, color: PLAN_LOOK[k].color })),
        value: kind as string,
        onPick: (v: string) => pickKind(v as PlanKind),
        label: t("plans.kindLabel"),
      };
  const tint = isInst ? currentCat?.color : look.color;

  const note = (() => {
    if (isInst) return last && base[0] && last.amount !== base[0].amount ? { text: t("plans.path.lastOne", { amount: f.amount(last.amount) }) } : undefined;
    if (!valid) return undefined;
    if (over) return { text: t("plans.note.over"), tone: "good" as const };
    const less = round2(c.interestBase - c.interestNext);
    if (!changed) return { text: c.interestBase > 0 ? t(plan ? "plans.note.left" : "plans.note.interest", { amount: f.amount(c.interestBase) }) : knowPayment ? t("plans.note.payments", { n: base.length }) : t("plans.note.none") };
    const said = [
      c.sooner > 0 && t("plans.note.sooner", { time: termText(t, c.sooner) }),
      c.sooner < 0 && t("plans.note.later", { time: termText(t, -c.sooner) }),
      c.lowered && t("plans.note.lowered", { amount: f.amount(c.lowered.amount) }),
      less > 0.005 && t("plans.note.less", { amount: f.amount(less) }),
      less < -0.005 && t("plans.note.more", { amount: f.amount(-less) }),
    ].filter(Boolean);
    return { text: said.join(", "), tone: c.sooner < 0 || less < -0.005 ? ("warn" as const) : ("good" as const) };
  })();

  const none = "—";
  const path: PlanPath = isInst
    ? {
        icon: CalendarRange,
        start: {
          label: (
            <PillSelect
              size="label"
              value={firstPart}
              onChange={(v) => setFirstPart(v as "this" | "next")}
              label={t("plans.path.firstPart")}
              options={[
                { value: "this", label: t("plans.path.startsThis") },
                { value: "next", label: t("plans.path.startsNext") },
              ]}
            />
          ),
          value: f.monthYear(firstMonth),
          // three side by side: there's no room to choose there
          plain: { label: t("plans.with.first"), value: f.monthYear(firstMonth) },
        },
        each: { label: t("plans.path.parts", { n: parts }), value: base[0] ? <MoneyText text={f.amount(base[0].amount)} /> : none },
        end: { label: t("plans.path.done"), value: last ? f.monthYear(monthOf(last.date)) : none },
        note,
      }
    : {
        icon: look.icon,
        start: plan
          ? { label: t("plans.path.owedNow"), value: f.amount(standing.owed) }
          : {
              label: (
                <PillPanel size="label" phone={swipe} label={t("plans.f.first")} shown={t("plans.path.owed", { month: f.monthYear(firstMonth) })} align="end" panelClass="w-[19rem]">
                  {(close) => (
                    <Calendar
                      value={firstDate}
                      onPick={(d) => {
                        setFirstDate(d);
                        close();
                      }}
                    />
                  )}
                </PillPanel>
              ),
              value: valid ? f.amount(financed(draft)) : none,
              plain: { label: t("plans.path.owedPlain"), value: valid ? f.amount(financed(draft)) : none },
            },
        each: {
          label: `${draft.amortization === "sac" && !plan ? t("plans.path.first") : t("plans.path.each")}${more.extra > 0 ? `, +${f.amount(more.extra)}` : ""}`,
          value: pay ? <MoneyText text={f.amount(pay.amount)} /> : none,
          plain: { label: draft.amortization === "sac" && !plan ? t("plans.path.first") : t("plans.path.each"), value: pay ? <MoneyText text={f.amount(pay.amount)} /> : none },
        },
        end: { label: t("plans.path.paidOff"), value: last ? f.monthYear(monthOf(last.date)) : none },
        note,
      };

  const shares = (DOWN[kind] ?? []).map((x) => ({ label: f.pct(x), value: amountText(priceValue * x), on: priceValue > 0 && Math.abs(downValue - priceValue * x) < 0.01 }));
  const facts = isInst ? (
    wide && (
      <>
        <TextField wide title={t("form.what")} value={name} placeholder={fallback} onChange={(e) => setName(e.target.value)} maxLength={120} />
        <TextField wide title={t("form.where")} value={merchant} placeholder={t("form.merchantPh")} onChange={(e) => setMerchant(e.target.value)} maxLength={120} />
        {paidWith}
      </>
    )
  ) : (
    <>
      {!NO_DOWN.includes(kind) && (
        <NumberField
          wide={wide}
          title={t("plans.f.down")}
          value={down}
          onChange={setDown}
          written={f.amount(downValue)}
          side={!knowPayment && priceValue > 0 && downValue > 0 ? f.pct(downValue / priceValue) : undefined}
          quick={knowPayment || !(priceValue > 0) ? undefined : shares}
        />
      )}
      {!knowPayment && <NumberField wide={wide} title={t("plans.split.interest")} value={rate} onChange={setRate} written={rate.trim() ? f.rate(parseRate(rate)) : "0"} unit={wide ? t("plans.f.rateUnit") : "%"} />}
      <TermField wide={wide} phone={swipe} kind={kind} count={count} onCount={setCount} firstDate={firstDate} onFirstDate={setFirstDate} />
    </>
  );
  const words = isInst ? (
    wide ? null : (
      <>
        <TextField title={t("form.what")} value={name} placeholder={fallback} onChange={(e) => setName(e.target.value)} maxLength={120} />
        <TextField title={t("form.where")} value={merchant} placeholder={t("form.merchantPh")} onChange={(e) => setMerchant(e.target.value)} maxLength={120} />
        {paidWith}
      </>
    )
  ) : (
    <>
      <TextField wide={wide} title={t("plans.f.name")} value={name} placeholder={fallback} onChange={(e) => setName(e.target.value)} maxLength={120} />
      {paidWith}
    </>
  );

  const lenderLabel = t(kind === "lease" ? "plans.f.lessor" : "plans.f.lender");
  const canSac = !isInst && !knowPayment && draft.rate > 0;
  const extraItems: Extra[] = [
    ...(isInst ? [] : [{ key: "lender", label: lenderLabel, icon: <Landmark strokeWidth={1.8} />, on: opened.has("lender") || !!merchant.trim(), onToggle: () => toggle("lender") }]),
    { key: "note", label: t("form.x.note"), icon: <StickyNote strokeWidth={1.8} />, on: opened.has("note") || !!notes.trim(), onToggle: () => toggle("note") },
    ...(isInst
      ? [
          { key: "interest", label: t("plans.split.interest"), hint: t("plans.inst.interest"), icon: <Percent strokeWidth={1.8} />, on: withInterest, onToggle: () => setWithInterest((v) => !v) },
          { key: "debt", label: t("plans.x.debt"), hint: t("plans.f.countAsDebtHint"), icon: <Scale strokeWidth={1.8} />, on: countAsDebt, onToggle: () => setCountAsDebt((v) => !v) },
        ]
      : []),
    ...(canAccounts ? [{ key: "worth", label: t("plans.x.worth"), hint: t("plans.f.netWorthDesc"), icon: <Scale strokeWidth={1.8} />, on: addAccounts, onToggle: () => setAddAccounts((v) => !v) }] : []),
    ...(canSac ? [{ key: "sac", label: t("plans.x.decreasing"), hint: t("plans.amort.sacHint"), icon: <TrendingDown strokeWidth={1.8} />, on: amortization === "sac", onToggle: () => setAmortization((a) => (a === "sac" ? "price" : "sac")) }] : []),
  ];
  const details = (
    <>
      <Detail wide={wide} show={!isInst && opened.has("lender")} title={lenderLabel}>
        <Input value={merchant} aria-label={lenderLabel} onChange={(e) => setMerchant(e.target.value)} maxLength={120} />
      </Detail>
      <Detail wide={wide} show={opened.has("note")} title={t("form.notes")}>
        <Textarea value={notes} aria-label={t("form.notes")} placeholder={t("form.notesPh")} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
      </Detail>
      <Detail wide={wide} show={isInst && withInterest} title={t("plans.inst.totalWith")}>
        <MoneyInput value={totalIn} onChange={setTotalIn} placeholder="0.00" aria-label={t("plans.inst.totalWith")} className="max-w-64" />
      </Detail>
      <Detail wide={wide} show={canAccounts && addAccounts && kind === "carLoan"} onItsOwn>
        <label className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-2">
          {t("plans.f.loses")}
          <Input inputMode="decimal" value={lossText} onChange={(e) => setLossIn(e.target.value.replace(/[^\d.,]/g, "").slice(0, 5))} aria-label={t("acc.depreciation")} className="h-9 w-16 text-right" />
          {t("plans.f.rateUnit")}
        </label>
      </Detail>
      <Detail wide={wide} show={canSac && amortization === "sac"}>
        <p className="text-[13px] leading-relaxed text-ink-3">{t("plans.amort.sacHint")}</p>
      </Detail>
      <Detail wide={wide} show={rewrites} onItsOwn>
        <p className="text-xs leading-relaxed text-warn">{t("plans.f.rewrites")}</p>
      </Detail>
    </>
  );

  // ——— the other side: the loan over time, and paying more ———
  const course = loanCourse(draft, currency);
  const courseNext = changed ? loanCourse(next, currency) : course;
  const start = addMonths(firstMonth, -1);
  const at = (date: string) => monthsBetween(start, date);
  const marks: CourseMark[] = [
    ...(plan && at(currentMonth()) > 0 && at(currentMonth()) < base.length ? [{ at: at(currentMonth()), label: t("common.today"), low: true }] : []),
    ...(more.oneTime > 0 && at(when) !== at(currentMonth()) && at(when) <= schedule.length ? [{ at: at(when), label: f.amount(more.oneTime) }] : []),
  ];
  const planLabel = plan ? t("plans.sim.current") : t("calc.without");
  const years = yearlySplit(base);
  const nextYears = changed ? yearlySplit(schedule) : years;
  // what this year looks like (a loan already running: from its next payment)
  const ahead = yearlySplit(schedule.filter((p) => !pay || p.seq >= pay.seq))[0];
  const share = ahead && ahead.principal + ahead.interest > 0 ? ahead.interest / (ahead.principal + ahead.interest) : 0;
  const net = useMemo(() => summarizeMonth(ds, currentMonth()).income.net, [ds]);
  const regular = pay ? round2(pay.amount - more.extra) : 0;

  // beside the ones already under way: nothing to say without any
  const others = useStops(ds, plan?.id);
  const together = useWithOthers({
    ds,
    others,
    plan: next,
    was: draft,
    saved: !!plan,
    look: { icon: (isInst ? currentCat?.icon : look.name) ?? "Package", color: tint ?? "#6b6a72", paid: standing.schedule.length ? standing.paid / standing.schedule.length : 0 },
    owed: isInst ? undefined : standing.owed,
    net,
  });
  const view = chart === "others" && !together ? "owed" : chart;

  const simulation = isInst
    ? together && valid
      ? {
          on: turned,
          onTurn: setTurned,
          ready: true,
          label: t("plans.with.title"),
          icon: Route,
          spark: together.spark,
          hint: together.said,
          lead: together.lead,
          chart: together.chart(!wide),
          under: together.names,
          table: together.table,
          asTable: asTable === "table",
          onTable: (on: boolean) => setAsTable(on ? "table" : "chart"),
          legend: [],
          changed: false,
          onReset: () => {},
          sliders: [],
          facts: together.facts,
        }
      : undefined
    : {
        on: turned && valid && !over,
        onTurn: setTurned,
        ready: valid && !over,
        spark: <CourseSpark now={courseNext} was={changed ? course : undefined} className="w-full" />,
        lead: view === "others" ? together?.lead : undefined,
        under: view === "others" ? together?.names : undefined,
        chart:
          view === "others" && together ? (
            together.chart(!wide)
          ) : view === "owed" ? (
            <OwedChart plan={draft} start={start} course={course} next={changed ? courseNext : null} marks={marks} wasLabel={planLabel} lastPayment={last} />
          ) : (
            <InterestChart years={nextYears} was={years} />
          ),
        table: view === "others" && together ? together.table : <DataTable headClass="bg-ticket" head={[t("plans.split.year"), t("plans.split.principal"), t("plans.split.interest"), t("plans.split.owedEnd")]} rows={nextYears.map((y) => [y.year, f.money(y.principal), f.money(y.interest), f.money(y.balance)])} />,
        asTable: asTable === "table",
        onTable: (on: boolean) => setAsTable(on ? "table" : "chart"),
        views: {
          value: view,
          onChange: (v: string) => {
            setChart(v as typeof chart);
            setAsTable("chart");
          },
          options: [
            { value: "owed", label: t("plans.chart.owed") },
            { value: "split", label: t("plans.chart.split") },
            ...(together ? [{ value: "others", label: t("plans.with.title") }] : []),
          ],
        },
        legend:
          view === "split"
            ? [
                { label: t("plans.split.principal"), color: PRINCIPAL_COLOR, kind: "rect" as const },
                { label: t("plans.split.interest"), color: INTEREST_COLOR, kind: "rect" as const },
              ]
            : changed
              ? [
                  { label: t("plans.chart.payingMore"), color: GOLD, kind: "line" as const },
                  { label: planLabel, color: WAS_COLOR, kind: "line" as const },
                ]
              : [],
        legendNote:
          asTable === "table" ? (
            t("plans.chart.byYear")
          ) : view === "split" ? (
            <span className="block text-right">{share > 0 && ahead ? t(wide ? "plans.chart.share" : "plans.chart.shareShort", { year: ahead.year, pct: f.pct(share) }) : t("plans.note.none")}</span>
          ) : changed ? undefined : (
            t("plans.chart.hint")
          ),
        changed,
        onReset: () => {
          setTryExtra(null);
          setOneTime(0);
          setOneDate(null);
          setOneMode("shorten");
        },
        // it's only to compare: what paying more does is on the other two, and still counts here
        facts: view === "others" ? together?.facts : undefined,
        sliders: view === "others" ? [] : [
          <div key="extra">
            <Slider label={t("plans.sim.extra")} value={more.extra} min={0} max={sliderMax(Math.max(regular, 500), 100)} step={10} onChange={setTryExtra} prefix={f.currencySymbol} />
            <p className="min-h-5 text-[12.5px] leading-5 text-ink-3">{pay && (net > 0 ? t("plans.sim.ofIncome", { amount: f.amount(pay.amount), pct: f.pct(pay.amount / net) }) : t("plans.sim.perMonth", { amount: f.amount(pay.amount) }))}</p>
          </div>,
          <OneTimeSlider
            key="one"
            plan={draft}
            saved={!!plan}
            phone={swipe}
            more={more}
            max={owedThen}
            last={base.at(-1)?.date}
            paidAlready={paidAlready}
            onAmount={setOneTime}
            onDate={setOneDate}
            source={source}
            onSource={setSource}
            onMode={setOneMode}
          />,
        ],
        // the split's own line says where this year's payments go
        caution: more.oneTime > 0 && view !== "others" && (!wide || view === "owed") ? t("plans.sim.limits") : undefined,
        row: plan && view !== "others" && (
          <AlongTheLoan
            plan={draft}
            currency={currency}
            phone={swipe}
            from={from}
            hasRate={!knowPayment}
            onChange={(patch) => {
              if (patch.prepayments) setPrepayments(patch.prepayments);
              if (patch.extras) setExtras(patch.extras);
              if (patch.rateChanges) setRateChanges(patch.rateChanges);
            }}
          />
        ),
      };
  // showing its details, whatever the reason (nothing to simulate yet): then it's on them, and doesn't turn over by
  // itself as soon as there is something
  if (turned && !simulation?.on) setTurned(false);

  const actions = { onSave: () => onSave(), onRemove: plan ? remove : undefined, saving };
  return (
    <EntrySheet
      wide={wide}
      open={open}
      onClose={onClose}
      keepOpen={saving}
      title={plan ? plan.name : t("plans.new")}
      header={
        plan ? (
          <p className="truncate text-center text-[17px] font-semibold tracking-tight text-ink">{t("plans.edit")}</p>
        ) : (
          <CoinSwitch
            label={t("plans.new")}
            value={mode}
            onChange={pickMode}
            sides={[
              { value: "installments", label: t("plans.mode.installments"), icon: CalendarRange, color: BRAND.gold },
              { value: "loan", label: t("plans.mode.loanShort"), icon: Landmark, color: LILAC },
            ]}
          />
        )
      }
      actions={actions}
      saveLabel={isInst ? t("plans.saveInstallments", { n: parts }) : undefined}
    >
      <div key={mode} data-entry style={{ ["--entry-tint" as string]: tint }}>
        <Picker swipe={swipe} strip={strip} {...picker} moreLabel={{ more: t("form.more"), all: isInst ? t("form.allCategories") : t("plans.kindLabel") }} />
        <PathTicket
          wide={wide}
          name={isInst ? category : t(`plans.kind.${kind}`)}
          nameButton={
            isInst && swipe
              ? (n) => (
                  <AllPicksButton {...picker} label={t("form.allCategories")}>
                    {n}
                  </AllPicksButton>
                )
              : undefined
          }
          beside={
            isInst ? undefined : (
              <CategoryPill
                categories={shown}
                category={category}
                subcategory={subcategory}
                phone={swipe}
                onChange={(cat, sub) => {
                  setCategory(cat);
                  setSubcategory(sub);
                }}
              />
            )
          }
          amountLabel={
            isInst ? undefined : (
              <PillSelect
                size="label"
                value={knowPayment ? "payment" : "price"}
                onChange={(v) => {
                  const know = v === "payment";
                  // the payment worked out so far is where it starts from
                  if (know && !monthlyIn && base[0]) setMonthlyIn(amountText(base[0].amount));
                  setKnowPayment(know);
                }}
                label={t("plans.f.knowPayment")}
                options={[
                  { value: "price", label: t(`plans.f.price.${kind}`) },
                  { value: "payment", label: t("plans.f.monthly") },
                ]}
              />
            )
          }
          amount={
            <div className={cn("flex", isInst && (wide ? "items-end gap-4" : "flex-col items-center gap-3"), !wide && !isInst && "justify-center")}>
              <AmountField
                aria-label={isInst ? t("plans.f.total") : knowPayment ? t("plans.f.monthly") : t(`plans.f.price.${kind}`)}
                value={isInst ? instPrice : knowPayment ? monthlyIn : price}
                onChange={isInst ? setInstPrice : knowPayment ? setMonthlyIn : setPrice}
                size={wide ? "4.75rem" : "3.25rem"}
                share={isInst && wide ? 0.7 : 1}
                invalid={missing}
                data-autofocus={plan || turned ? undefined : ""}
              />
              {isInst && <PillSelect value={String(parts)} onChange={(v) => setParts(Number(v))} label={t("plans.f.installments")} options={PART_COUNTS.map((n) => ({ value: String(n), label: t("plans.inParts", { n }) }))} className={wide ? "mb-1.5" : undefined} />}
            </div>
          }
          chips={isInst ? <SubcategoryChips key={category} names={currentCat?.subcategories} value={subcategory} onChange={setSubcategory} className={cn(!wide && "justify-center")} /> : undefined}
          notes={
            <Collapse show={missing}>
              <p className="pt-2.5 text-xs text-bad">{t("form.requiredAmount")}</p>
            </Collapse>
          }
          facts={facts || undefined}
          words={words}
          extras={extraItems}
          details={details}
          path={path}
          simulate={simulation}
          actions={<StubActions {...actions} />}
        />
      </div>
    </EntrySheet>
  );
}

/** How long it runs: the usual terms, any number of payments, and the day of the first one */
function TermField({ wide, phone, kind, count, onCount, firstDate, onFirstDate }: { wide: boolean; phone: boolean; kind: PlanKind; count: number; onCount: (n: number) => void; firstDate: string; onFirstDate: (d: string) => void }) {
  const { t, f } = useI18n();
  // typed, it can be emptied on the way to a new number (the term keeps the last one that works)
  const [text, setText] = useState<string | null>(null);
  // the calendar takes the panel's place while a day is picked
  const [dating, setDating] = useState(false);
  return (
    <PanelField wide={wide} phone={phone} title={t("plans.f.term")} value={termText(t, count)} className="w-[20rem] p-4">
      {(close) => dating ? (
        <Calendar
          value={firstDate}
          onPick={(d) => {
            onFirstDate(d);
            setDating(false);
          }}
        />
      ) : (
        <div className="space-y-4">
          <div role="radiogroup" aria-label={t("plans.f.term")} className="grid grid-cols-2 gap-2">
            {(TERMS[kind] ?? []).map((m) => (
              <button
                key={m}
                type="button"
                aria-checked={m === count}
                role="radio"
                onClick={() => {
                  setText(null);
                  onCount(m);
                  close();
                }}
                className={cn("h-10 rounded-xl border text-sm transition-colors", m === count ? "border-gold/50 bg-gold-soft text-gold-bright" : "border-line-strong text-ink-2 hover:border-white/30 hover:text-ink")}
              >
                {termText(t, m)}
              </button>
            ))}
          </div>
          <Field label={t("plans.f.otherTerm")}>
            <div className="relative">
              <Input
                inputMode="numeric"
                value={text ?? String(count)}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
                  setText(digits);
                  const n = Number.parseInt(digits, 10);
                  if (n >= 1) onCount(Math.min(1200, n));
                }}
                onBlur={() => setText(null)}
                aria-label={t("plans.f.term")}
                className="pr-28"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-3">{t("plans.f.paymentsUnit")}</span>
            </div>
          </Field>
          <Field label={t("plans.f.first")}>
            <button type="button" onClick={() => setDating(true)} className="flex h-11 w-full items-center justify-between rounded-xl border border-line bg-surface-2/80 px-3.5 text-left text-[15px] text-ink outline-none transition-colors hover:border-line-strong focus-visible:ring-2 focus-visible:ring-gold/60">
              {f.date(firstDate)} <CalendarDays className="h-4 w-4 text-ink-3" />
            </button>
          </Field>
        </div>
      )}
    </PanelField>
  );
}
