"use client";

import { CalendarDays, CalendarRange, Landmark, Percent, Scale, StickyNote, Trash2, TrendingDown, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { BRAND } from "@/lib/brand";
import { useMutate, useSaving } from "@/lib/data/hooks";
import { CATEGORY_COLORS } from "@/lib/defaults";
import { rankSubcategories } from "@/lib/entry";
import { summarizeMonth } from "@/lib/finance";
import { estimatedValue } from "@/lib/goals";
import { useI18n } from "@/lib/i18n";
import { compareLoans, loanCourse, payingMore, plannedDate, type PayMore } from "@/lib/plan-sim";
import { extraIn, extraPaymentLink, financed, installmentTransactions, owedOn, planSchedule, planStanding, shiftDate, yearlySplit } from "@/lib/plans";
import { LOAN_KINDS, type Account, type Amortization, type Dataset, type Plan, type PlanKind, type PrepayMode, type Transaction } from "@/lib/types";
import { useView } from "@/lib/ui-store";
import { addMonths, cn, currentMonth, parseAmount, round2, todayISO, uid } from "@/lib/utils";
import { DataTable, GOLD } from "../charts/kit";
import { CourseChart, CourseSpark, INTEREST_COLOR, PRINCIPAL_COLOR, SplitChart, WAS_COLOR, type CourseMark } from "../charts/plan-charts";
import { AmountField } from "../entry/amount";
import { CategoryPill } from "../entry/category-pill";
import { NumberField, PanelField, SelectField, TextField } from "../entry/cells";
import { SubcategoryChips } from "../entry/chips";
import { Detail, type Extra } from "../entry/extras";
import { useEntryLayout } from "../entry/layout";
import type { PlanPath } from "../entry/path";
import { PathTicket } from "../entry/path-ticket";
import { AllPicksButton, Picker, useSettled, type StripHandle } from "../entry/picker";
import { PillPanel, PillSelect } from "../entry/pills";
import { SaveButton } from "../entry/ticket";
import { CoinSwitch, LILAC } from "../entry-switch";
import { PaymentIcon } from "../pickers";
import { Button } from "../ui/button";
import { Calendar } from "../ui/calendar";
import { Collapse } from "../ui/collapse";
import { Field, Input, MoneyInput, Textarea } from "../ui/form";
import { MoneyText } from "../ui/misc";
import { Sheet } from "../ui/sheet";
import { Slider } from "../ui/slider";
import { InstallmentsView } from "./installments-view";
import { CATEGORY_ICON, DOWN, NO_DOWN, OWNED, PLAN_LOOK, TERMS, termText } from "./kinds";
import { NewRate } from "./new-rate";

const niceMax = (v: number, step: number) => Math.max(step, Math.ceil(v / step) * step);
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
function lastTried(): Partial<Tried> | null {
  try {
    return JSON.parse(localStorage.getItem(TRIED_KEY) ?? "null") as Partial<Tried> | null;
  } catch {
    return null;
  }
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

function PlanForm({ ds, open, plan, simulate = false, onClose }: { ds: Dataset; open: boolean; plan: Plan | null; simulate?: boolean; onClose: () => void }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const [saving, run] = useSaving();
  const { wide, swipe } = useEntryLayout();
  const strip = useRef<StripHandle>(null);
  const today = todayISO();
  const currency = ds.settings.currency;
  const shown = ds.categories.filter((c) => !c.archived || c.name === plan?.category);
  const categoryFor = (k: PlanKind) => shown.find((c) => CATEGORY_ICON[k]?.includes(c.icon))?.name ?? shown[0]?.name ?? "";
  const [was] = useState(() => (simulate && !plan ? lastTried() : null));

  const [mode, setMode] = useState<"loan" | "installments">("loan");
  const [kind, setKind] = useState<PlanKind>(plan?.kind ?? was?.kind ?? "mortgage");
  const [name, setName] = useState(plan?.name ?? "");
  const [category, setCategory] = useState(plan?.category ?? categoryFor(was?.kind ?? "mortgage"));
  const [subcategory, setSubcategory] = useState(plan?.subcategory ?? "");
  const [merchant, setMerchant] = useState(plan?.merchant ?? "");
  const [payment, setPayment] = useState(plan?.payment ?? ds.settings.paymentMethods[0] ?? "");
  // a lease, say: only the monthly payment is known (stored as interest-free payments adding up to the price)
  const [knowPayment, setKnowPayment] = useState(plan ? plan.rate === 0 : (was?.know ?? was?.kind === "lease"));
  const [price, setPrice] = useState(plan ? String(plan.price) : (was?.price ?? ""));
  const [down, setDown] = useState(plan ? (plan.downPayment ? String(plan.downPayment) : "") : (was?.down ?? ""));
  // the payment as the form shows it at first: unchanged (with the term and down payment), the price stays
  // exactly as saved — worked back from a rounded payment, it would drift by cents
  const [startMonthly] = useState(() => (plan && plan.rate === 0 ? String(round2((plan.price - plan.downPayment) / plan.count)) : ""));
  const [monthlyIn, setMonthlyIn] = useState(startMonthly || (was?.monthly ?? ""));
  const [rate, setRate] = useState(plan ? String(plan.rate) : (was?.rate ?? ""));
  const [count, setCount] = useState(plan?.count ?? was?.count ?? 300);
  const [firstDate, setFirstDate] = useState(plan?.firstDate ?? `${was?.start && was.start >= currentMonth() ? was.start : addMonths(currentMonth(), 1)}-01`);
  const [amortization, setAmortization] = useState<Amortization>(plan?.amortization ?? was?.amortization ?? "price");
  const [addAccounts, setAddAccounts] = useState(!plan);
  // what the car loses a year, until typed: about 15%
  const [lossIn, setLossIn] = useState<string | null>(null);
  const lossText = lossIn ?? (kind === "carLoan" ? "15" : "0");
  const loss = Math.max(0, Math.min(100, parseAmount(lossText)));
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
    setAddAccounts(k !== "lease" && k !== "other");
    if (NO_DOWN.includes(k)) setDown("");
  };
  const pickMode = (m: typeof mode) => {
    setMode(m);
    setSubcategory("");
    setCategory(m === "loan" ? categoryFor(kind) : (shown.find((c) => c.name === category)?.name ?? shown[0]?.name ?? ""));
  };

  const priceValue = parseAmount(isInst ? instPrice : price);
  // with only the payment known there's no price to cap it at: the down payment is as typed
  const downValue = NO_DOWN.includes(kind) ? 0 : knowPayment ? parseAmount(down) : Math.min(parseAmount(down), priceValue);
  const currentCat = ds.categories.find((c) => c.name === category);
  const ranked = useMemo(() => (currentCat ? rankSubcategories(ds.transactions, currentCat) : []), [ds.transactions, currentCat]);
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
      rate: knowPayment ? 0 : Math.max(0, Math.min(100, parseAmount(rate))),
      count,
      amortization: knowPayment ? "price" : amortization,
      firstDate,
      countAsDebt: true,
    };
  }, [plan, name, fallback, category, subcategory, merchant, payment, notes, prepayments, extras, rateChanges, isInst, priceValue, withInterest, totalIn, parts, firstPart, countAsDebt, today, monthlyIn, startMonthly, kind, knowPayment, count, downValue, rate, amortization, firstDate]);

  const base = planSchedule(draft, currency);
  const standing = planStanding(draft, ds, today);
  const firstMonth = draft.firstDate.slice(0, 7);
  // what's tried starts with the next payment: the first not made yet
  const from = plan ? (standing.next?.date.slice(0, 7) ?? addMonths(currentMonth(), 1)) : firstMonth;
  const extraNow = extraIn(extras, from);
  const [tryExtra, setTryExtra] = useState<number | null>(was?.extra || null);
  const [oneTime, setOneTime] = useState(0);
  const [oneDate, setOneDate] = useState<string | null>(null);
  const [oneMode, setOneMode] = useState<PrepayMode>("shorten");
  // money paid already: out of savings it's only the loan's; out of the month's money it's an expense too
  const [source, setSource] = useState<"budget" | "savings">("budget");
  // (worked out from the form until it's picked: the first payment can still move)
  const when = oneDate && oneDate.slice(0, 7) >= firstMonth ? oneDate : plan ? plannedDate(from, today) : `${addMonths(firstMonth, 12)}-01`;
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
  const [view, setView] = useView("plans.chart", "owed", ["owed", "split"] as const);
  const [asTable, setAsTable] = useView("plans.chart.table", "chart", ["chart", "table"] as const);

  // a loan being tried is kept as it changes
  useEffect(() => {
    if (!simulate || plan) return;
    try {
      localStorage.setItem(TRIED_KEY, JSON.stringify({ kind, price, down, rate, count, amortization, start: firstDate.slice(0, 7), extra: tryExtra ?? 0, know: knowPayment, monthly: monthlyIn } satisfies Tried));
    } catch {
      /* ignore */
    }
  }, [simulate, plan, kind, price, down, rate, count, amortization, firstDate, tryExtra, knowPayment, monthlyIn]);

  const save = async () => {
    if (saving) return;
    if (!valid) {
      setTurned(false);
      return setTried(true);
    }
    const id = plan?.id ?? uid("plan");
    let out: Plan = { ...next, id };
    const writes: Promise<unknown>[] = [];
    if (isInst) {
      const stamp = new Date().toISOString();
      const txs = installmentTransactions(out, { category, subcategory, payment, type: "variable", priority: "important", merchant: out.merchant, recurring: false, notes: "", receiptUrl: "", createdAt: stamp, updatedAt: stamp }, () => uid("t"));
      writes.push(mutate.save({ op: "upsertPlan", plan: out }), mutate.save({ op: "addTransactions", txs }));
    } else {
      // what it's worth and what's owed, in Goals: net worth then shows the down payment as equity
      if (!plan && addAccounts && kind !== "lease" && kind !== "other") {
        const color = (i: number) => CATEGORY_COLORS[(ds.accounts.length + i) % CATEGORY_COLORS.length];
        const debt: Account = {
          id: uid("acc"),
          name: t(kind === "mortgage" ? "plans.debtName.mortgage" : "plans.debtName.loan", { name: out.name }).slice(0, 80),
          institution: out.merchant,
          type: kind === "mortgage" ? "mortgage" : "loan",
          color: color(1),
          archived: false,
          notes: "",
          depreciation: 0,
        };
        out = { ...out, accountId: debt.id };
        const balances = [{ accountId: debt.id, date: today, balance: standing.owed }];
        if (OWNED.includes(kind)) {
          // what it's worth today: bought about a month before the first payment, it may already have lost some (a car)
          const bought = shiftDate(draft.firstDate, -1);
          const worth = loss > 0 && bought < today ? estimatedValue({ depreciation: loss }, { date: bought, balance: draft.price }, today) : draft.price;
          const asset: Account = { id: uid("acc"), name: out.name.slice(0, 80), institution: "", type: "property", color: color(0), archived: false, notes: "", depreciation: round2(loss) };
          writes.push(mutate.save({ op: "upsertAccount", account: asset }));
          balances.push({ accountId: asset.id, date: today, balance: worth });
        }
        writes.push(mutate.save({ op: "upsertAccount", account: debt }), mutate.save({ op: "saveBalances", balances }));
      }
      writes.push(mutate.save({ op: "upsertPlan", plan: out }));
      // an extra payment taken off: its expense goes too (when it was logged as one)
      const link = extraPaymentLink(id);
      const removed = (plan?.prepayments ?? []).filter((x) => !prepayments.includes(x));
      const orphans = ds.transactions.filter((tx) => tx.billId === link && removed.some((x) => x.month === tx.date.slice(0, 7) && Math.abs(x.amount - tx.amount) < 0.005));
      if (orphans.length) writes.push(mutate.save({ op: "deleteTransactions", ids: orphans.map((tx) => tx.id) }));
      // one just paid out of the month's money: logged (linked apart from the regular payment)
      if (more.oneTime > 0 && paidAlready && source === "budget") {
        const stamp = new Date().toISOString();
        const tx: Transaction = {
          id: uid("t"),
          date: when,
          category,
          subcategory,
          description: `${out.name} · ${t("plans.extra.label")}`.slice(0, 500),
          amount: round2(more.oneTime),
          payment,
          type: "variable",
          priority: "important",
          merchant: out.merchant,
          recurring: false,
          notes: "",
          receiptUrl: "",
          createdAt: stamp,
          updatedAt: stamp,
          group: "",
          billId: link,
        };
        writes.push(mutate.save({ op: "addTransaction", tx }));
      }
    }
    if (!(await run(() => Promise.all(writes)))) return;
    // tried, and taken on: the next one starts anew
    if (simulate && !plan) localStorage.removeItem(TRIED_KEY);
    if (more.oneTime > 0 && paidAlready) toast.success(t("plans.extra.saved"), { description: `${f.amount(more.oneTime)} · ${out.name}` });
    else toast.success(t("plans.saved"));
    onClose();
  };
  const onSave = useSettled(strip, save);

  const remove = () => {
    if (!plan || !window.confirm(t("plans.deleteConfirm"))) return;
    mutate.mutate({ op: "deletePlan", id: plan.id });
    toast(t("plans.deleted"), { action: { label: t("common.undo"), onClick: () => mutate.mutate({ op: "upsertPlan", plan }) } });
    onClose();
  };

  // ——— what's read and what's typed ———
  const ym = (m: string) => `${f.monthShort(m)} ${m.slice(0, 4)}`;
  const look = PLAN_LOOK[kind];
  const missing = tried && !(financed(draft) > 0);
  const payments = [...new Set([...ds.settings.paymentMethods, payment].filter(Boolean))].map((m) => ({
    value: m,
    label: m,
    icon: <PaymentIcon name={m} styles={ds.settings.paymentStyles} className={wide ? undefined : "h-[18px] w-[18px] rounded-md [&_svg]:h-2.5 [&_svg]:w-2.5"} />,
  }));
  const paidWith = <SelectField line wide={wide} title={t("form.paidWith")} value={payment} onChange={setPayment} options={payments} />;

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
          value: ym(firstMonth),
        },
        each: { label: t("plans.path.parts", { n: parts }), value: base[0] ? <MoneyText text={f.amount(base[0].amount)} /> : none },
        end: { label: t("plans.path.done"), value: last ? ym(last.date.slice(0, 7)) : none },
        note,
      }
    : {
        icon: look.icon,
        start: plan
          ? { label: t("plans.path.owedNow"), value: f.amount(standing.owed) }
          : {
              label: (
                <PillPanel size="label" phone={swipe} label={t("plans.f.first")} shown={t("plans.path.owed", { month: ym(firstMonth) })} align="end" panelClass="w-[19rem]">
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
        end: { label: t("plans.path.paidOff"), value: last ? ym(last.date.slice(0, 7)) : none },
        note,
      };

  const shares = (DOWN[kind] ?? []).map((x) => ({ label: f.pct(x), value: String(round2(priceValue * x)), on: priceValue > 0 && Math.abs(downValue - priceValue * x) < 0.01 }));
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
      {!knowPayment && <NumberField wide={wide} title={t("plans.split.interest")} value={rate} onChange={setRate} written={rate.trim() ? f.rate(parseAmount(rate)) : "0"} unit={wide ? t("plans.f.rateUnit") : "%"} />}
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
  const canAccounts = !plan && !isInst && kind !== "lease" && kind !== "other";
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
  const at = (m: string) => (Number(m.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(m.slice(5, 7)) - Number(start.slice(5, 7));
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

  const simulation = isInst
    ? undefined
    : {
        on: turned && valid && !over,
        onTurn: setTurned,
        ready: valid && !over,
        spark: <CourseSpark now={courseNext} was={changed ? course : undefined} className="w-full" />,
        chart:
          view === "owed" ? (
            <CourseChart
              now={courseNext}
              was={changed ? course : undefined}
              start={start}
              marks={marks}
              ariaLabel={t("plans.chart.aria", { amount: f.amount(financed(draft)), month: last ? f.monthLong(last.date.slice(0, 7)) : "" })}
              rows={(i) => [
                { label: changed ? t("plans.chart.payingMore") : t("plans.chart.owedRow"), value: f.amount(courseNext.values[Math.min(i, courseNext.values.length - 1)] ?? 0), color: GOLD },
                ...(changed ? [{ label: planLabel, value: f.amount(course.values[Math.min(i, course.values.length - 1)] ?? 0), color: WAS_COLOR }] : []),
              ]}
            />
          ) : (
            <SplitChart
              data={nextYears}
              years={years}
              ariaLabel={t("plans.chart.split")}
              rows={(year) => {
                const y = nextYears.find((x) => x.year === year);
                return y
                  ? [
                      { label: t("plans.split.principal"), value: f.amount(y.principal), color: PRINCIPAL_COLOR, kind: "rect" },
                      { label: `${t("plans.split.interest")}, ${f.pct(y.interest / Math.max(0.01, y.interest + y.principal))}`, value: f.amount(y.interest), color: INTEREST_COLOR, kind: "rect" },
                      { label: t("plans.split.owedEnd"), value: f.amount(y.balance) },
                    ]
                  : [{ label: t("plans.chart.nothing"), value: f.amount(0) }];
              }}
            />
          ),
        table: <DataTable headClass="bg-ticket" head={[t("plans.split.year"), t("plans.split.principal"), t("plans.split.interest"), t("plans.split.owedEnd")]} rows={nextYears.map((y) => [y.year, f.money(y.principal), f.money(y.interest), f.money(y.balance)])} />,
        asTable: asTable === "table",
        onTable: (on: boolean) => setAsTable(on ? "table" : "chart"),
        views: {
          value: view,
          onChange: (v: string) => {
            setView(v as "owed" | "split");
            setAsTable("chart");
          },
          options: [
            { value: "owed", label: t("plans.chart.owed") },
            { value: "split", label: t("plans.chart.split") },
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
        sliders: [
          <div key="extra">
            <Slider label={t("plans.sim.extra")} value={more.extra} min={0} max={niceMax(Math.max(regular, 500), 100)} step={10} onChange={setTryExtra} prefix={f.currencySymbol} />
            <p className="min-h-5 text-[12.5px] leading-5 text-ink-3">{pay && (net > 0 ? t("plans.sim.ofIncome", { amount: f.amount(pay.amount), pct: f.pct(pay.amount / net) }) : t("plans.sim.perMonth", { amount: f.amount(pay.amount) }))}</p>
          </div>,
          <div key="one">
            <Slider label={t("plans.sim.oneTime")} value={more.oneTime} min={0} max={niceMax(Math.max(1, owedThen) / 4, 1000)} step={500} onChange={setOneTime} prefix={f.currencySymbol} inputMax={owedThen} />
            {more.oneTime > 0 ? (
              <div className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] leading-5">
                <PillPanel size="text" phone={swipe} label={t("plans.sim.oneTimeMonth")} shown={when === today ? t("plans.one.today") : paidAlready ? t("plans.one.paid", { date: f.date(when) }) : t("plans.one.in", { month: ym(when.slice(0, 7)) })} panelClass="w-[19rem]" className="text-[12.5px]">
                  {(close) => (
                    <div>
                      <Calendar
                        value={when}
                        min={draft.firstDate}
                        max={base.at(-1)?.date}
                        onPick={(d) => {
                          setOneDate(d);
                          close();
                        }}
                      />
                      {plan && (
                        <button
                          type="button"
                          onClick={() => {
                            setOneDate(today);
                            close();
                          }}
                          className="mt-2 h-9 w-full rounded-xl border border-line-strong text-[13px] text-ink-2 transition-colors hover:bg-white/5 hover:text-ink"
                        >
                          {t("plans.one.today")}
                        </button>
                      )}
                    </div>
                  )}
                </PillPanel>
                {paidAlready && (
                  <PillSelect
                    size="text"
                    value={source}
                    onChange={(v) => setSource(v as "budget" | "savings")}
                    label={t("plans.extra.source")}
                    className="text-[12.5px]"
                    options={[
                      { value: "budget", label: t("plans.one.fromBudget") },
                      { value: "savings", label: t("plans.one.fromSavings") },
                    ]}
                  />
                )}
                <PillSelect
                  size="text"
                  value={oneMode}
                  onChange={(v) => setOneMode(v as PrepayMode)}
                  label={t("plans.sim.mode")}
                  className="text-[12.5px]"
                  options={[
                    { value: "shorten", label: t("plans.one.shorten") },
                    { value: "lower", label: t("plans.one.lower") },
                  ]}
                />
              </div>
            ) : (
              <p className="min-h-5 text-[12.5px] leading-5 text-ink-3">{t("plans.one.none")}</p>
            )}
          </div>,
        ],
        // the split's own line says where this year's payments go
        caution: more.oneTime > 0 && (!wide || view === "owed") ? t("plans.sim.limits") : undefined,
        row: plan && (
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
            <span className="mr-1">{t("plans.on.title")}</span>
            {[...prepayments]
              .sort((a, b) => (a.month < b.month ? -1 : 1))
              .map((x) => (
                <OnLoan key={`p${x.month}|${x.amount}|${x.mode}`} onRemove={() => setPrepayments((cur) => cur.filter((y) => y !== x))} value={f.amount(x.amount)}>
                  {ym(x.month)}
                </OnLoan>
              ))}
            {/* the extra in effect is the slider's; changes planned for later are here */}
            {extras
              .filter((x) => x.from > from)
              .map((x) => (
                <OnLoan key={`e${x.from}`} onRemove={() => setExtras((cur) => cur.filter((y) => y !== x))} value={x.amount > 0 ? `+${f.amount(x.amount)}` : t("plans.on.noExtra")}>
                  {t("plans.on.from", { month: ym(x.from) })}
                </OnLoan>
              ))}
            {!knowPayment &&
              [...rateChanges]
                .sort((a, b) => (a.from < b.from ? -1 : 1))
                .map((x) => (
                  <OnLoan key={`r${x.from}`} onRemove={() => setRateChanges((cur) => cur.filter((y) => y !== x))} value={`${f.rate(x.rate)}%`}>
                    {t("plans.on.from", { month: ym(x.from) })}
                  </OnLoan>
                ))}
            {!knowPayment && <NewRate plan={draft} currency={currency} phone={swipe} nextMonth={from} onAdd={setRateChanges} />}
            {knowPayment && !prepayments.length && <span>{t("plans.on.nothing")}</span>}
          </div>
        ),
      };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && !saving && onClose()}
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
      className={cn("sm:bg-bg", wide ? "max-w-[1080px]" : "sm:max-w-xl")}
      footer={
        !wide && (
          <div className="flex items-center gap-2">
            {plan && (
              <Button variant="danger" size="icon" onClick={remove} aria-label={t("common.delete")} className="h-12 w-12">
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
            <SaveButton saving={saving} disabled={saving} onClick={() => onSave()} className="flex-1">
              {isInst ? t("plans.saveInstallments", { n: parts }) : undefined}
            </SaveButton>
          </div>
        )
      }
    >
      <div key={mode} data-entry className="animate-fade-in motion-reduce:animate-none" style={{ ["--entry-tint" as string]: tint }}>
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
                transactions={ds.transactions}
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
                  if (know && !monthlyIn && base[0]) setMonthlyIn(String(base[0].amount));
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
          chips={isInst ? <SubcategoryChips key={category} ranked={ranked} value={subcategory} onChange={setSubcategory} className={cn(!wide && "justify-center")} /> : undefined}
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
          actions={
            <div className="text-center">
              <SaveButton saving={saving} disabled={saving} onClick={() => onSave()} className="w-full rounded-[15px]" />
              {plan && (
                <button type="button" onClick={remove} disabled={saving} className="mt-1 min-h-9 w-full rounded-lg px-1 text-[13px] leading-tight text-ink-3 transition-colors hover:text-bad disabled:opacity-50">
                  {t("common.delete")}
                </button>
              )}
            </div>
          }
        />
      </div>
    </Sheet>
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

/** Something that happens along the loan, and a way to take it off */
function OnLoan({ value, onRemove, children }: { value: string; onRemove: () => void; children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[0.06] pl-3 pr-1 text-ink-2">
      <span className="tabular-nums font-medium text-ink">{value}</span> {children}
      <button type="button" onClick={onRemove} aria-label={t("common.delete")} className="grid h-6 w-6 place-items-center rounded-full text-ink-3 outline-none transition-colors hover:bg-white/10 hover:text-bad focus-visible:ring-2 focus-visible:ring-gold/60">
        <X className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}

