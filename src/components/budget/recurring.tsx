"use client";

import { ArrowRight, Calculator, Check, Plus, Repeat } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { chargeKey, priceRises, type PriceRise } from "@/lib/bills";
import { useMutate } from "@/lib/data/hooks";
import { useI18n } from "@/lib/i18n";
import { commitmentMonths, dayTotals, monthDays, recurringGroups, type CommitmentMonth, type DayItem, type RecurringGroup, type RecurringRow } from "@/lib/month-days";
import { commitments, commitmentsIn, planAmountIn, type Commitments } from "@/lib/plans";
import type { Category, Dataset, Plan } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { addMonths, cn, currentMonth, todayISO } from "@/lib/utils";
import { BillCheck, chargeAmount, usePayBills, useSkippedBills, useUnpayBill } from "../dashboard/bills";
import { CategoryIcon } from "../icons";
import { PlanDialog } from "../plans/plan-dialog";
import { GuardedLink } from "../shell/unsaved";
import { Button } from "../ui/button";
import { Card, Section } from "../ui/card";
import { Badge } from "../ui/misc";
import { Days } from "./days";
import { Ink, stripes } from "./ink";

type Looks = ReadonlyMap<string, Category>;
interface Lit {
  lit: string | null;
  onLight: (id: string | null) => void;
}
const FALLBACK = "#6f7fe0";

/**
 * Everything that repeats: the month's days with what's charged on each, then every bill, every subscription
 * and every commitment. One whose day passed with nothing logged comes first, with a button to log it; the
 * rest are quiet rows with a ✓.
 */
export function Recurring({ ds, month }: { ds: Dataset; month: string }) {
  const { t, f } = useI18n();
  const openSub = useUi((s) => s.openSubscription);
  const skipped = useSkippedBills();
  const today = todayISO();
  const [lit, onLight] = useState<string | null>(null);
  const items = useMemo(() => monthDays(ds, month, today, skipped), [ds, month, today, skipped]);
  const groups = useMemo(() => recurringGroups(ds, month, today, skipped), [ds, month, today, skipped]);
  const looks = useMemo(() => new Map(ds.categories.map((c) => [c.name, c])), [ds.categories]);
  const c = useMemo(() => commitments(ds, today), [ds, today]);
  const totals = dayTotals(items);
  // dearer lately than what's saved here
  const rises = useMemo(() => new Map(priceRises(ds, today).filter((r) => r.stale).map((r) => [r.sub.id, r])), [ds, today]);

  return (
    <Section
      title={t("budget.rec.title")}
      note={items.length > 0 ? t(totals.due > 0 ? "budget.rec.totals" : "budget.rec.allPaid", { paid: f.amount(totals.paid), due: f.amount(totals.due) }) : t("budget.subs.subtitle")}
      keepNote
      aside={
        // phones: short, so it stays beside the title
        <Button size="sm" variant="outline" onClick={() => openSub()} aria-label={t("budget.subs.add")}>
          <Plus className="h-4 w-4" /> <span className="sm:hidden">{t("budget.rec.add")}</span>
          <span className="max-sm:hidden">{t("budget.subs.add")}</span>
        </Button>
      }
    >
      <Card className="px-4 sm:px-6">
        {items.length > 0 && <Days ds={ds} month={month} items={items} looks={looks} lit={lit} onLight={onLight} />}
        {groups.length === 0 ? (
          <p className="flex items-center gap-3 py-3 text-sm text-ink-3">
            <Repeat className="h-5 w-5 shrink-0 text-gold" /> {t("budget.subs.empty")}
          </p>
        ) : (
          <div className={cn("mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-3", groups.length > 1 && "lg:grid-cols-2")}>
            {groups.map((g) => (
              <Group key={g.kind} ds={ds} group={g} rises={rises} looks={looks} lit={lit} onLight={onLight} />
            ))}
          </div>
        )}
        <CommitmentsPart ds={ds} c={c} looks={looks} items={items} lit={lit} onLight={onLight} />
      </Card>
    </Section>
  );
}

function Group({ ds, group: g, rises, looks, lit, onLight }: { ds: Dataset; group: RecurringGroup; rises: ReadonlyMap<string, PriceRise>; looks: Looks } & Lit) {
  const { t, f } = useI18n();
  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-2">
        <h3 className="text-[14.5px] font-semibold text-ink">{t(`budget.subs.group.${g.kind}`)}</h3>
        <p className="text-[12.5px] text-ink-3">
          {t("budget.rec.rate", { month: f.amount(g.monthly), year: f.amount(g.yearly) })}
          {g.trials > 0 && <span className="text-warn"> · {t("budget.subs.trialExtra", { amount: f.amount(g.trials) })}</span>}
        </p>
      </div>
      {g.late.length > 0 && (
        <ul className="mb-1.5 space-y-2">
          {g.late.map((r) => (
            <Forgotten key={r.sub.id} ds={ds} row={r} rise={rises.get(r.sub.id)} looks={looks} onLight={onLight} />
          ))}
        </ul>
      )}
      <ul className="[&>li+li]:border-t [&>li+li]:border-line/70">
        {g.rows.map((r) => (
          <Row key={r.sub.id} ds={ds} row={r} rise={rises.get(r.sub.id)} looks={looks} lit={lit} onLight={onLight} />
        ))}
      </ul>
    </section>
  );
}

const light = ({ onLight }: Pick<Lit, "onLight">, id: string) => ({
  onPointerEnter: (e: React.PointerEvent) => e.pointerType === "mouse" && onLight(id),
  onPointerLeave: (e: React.PointerEvent) => e.pointerType === "mouse" && onLight(null),
});

/** Its day passed and nothing was logged: maybe forgotten, so it stands out, with a button that says what it does */
function Forgotten({ ds, row: { sub, charge }, rise, looks, onLight }: { ds: Dataset; row: RecurringRow; rise?: PriceRise; looks: Looks; onLight: Lit["onLight"] }) {
  const { t, f } = useI18n();
  const open = useUi((s) => s.openSubscription);
  const pay = usePayBills(ds);
  const look = looks.get(sub.category);
  const color = look?.color ?? FALLBACK;
  return (
    <li className="relative isolate flex min-h-14 flex-wrap items-center gap-x-3 overflow-hidden rounded-2xl py-2 pl-3 pr-2.5" {...light({ onLight }, sub.id)}>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-2xl border border-line"
        style={{ background: stripes(color), borderBottom: `3px solid color-mix(in srgb, ${color} 60%, transparent)` }}
      />
      <CategoryIcon icon={look?.icon ?? "Repeat"} color={color} size="sm" className="relative" />
      <button
        type="button"
        onClick={() => open(sub)}
        className="relative min-w-0 flex-1 text-left outline-none after:absolute after:-inset-y-3 after:-left-12 after:right-0 after:rounded-2xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-gold/60"
      >
        <span className="line-clamp-2 [overflow-wrap:anywhere] text-sm leading-snug text-ink">{sub.name}</span>
        <span className="line-clamp-2 [overflow-wrap:anywhere] text-[12.5px] leading-snug text-gold-bright">
          {t("budget.rec.wasDue", { date: f.dateShort(charge!.date) })}
          {/* small phones: the amount gives its room to the name */}
          <span className="tabular text-ink-2 min-[400px]:hidden"> · {chargeAmount(f, sub)}</span>
        </span>
      </button>
      <span className="tabular relative shrink-0 text-sm font-semibold text-ink max-[399px]:hidden">{chargeAmount(f, sub)}</span>
      <button
        type="button"
        onClick={() => {
          pay([charge!], todayISO());
          // the row moves from under the pointer, which never gets to leave it
          onLight(null);
        }}
        aria-label={`${t("budget.rec.log")}: ${sub.name}`}
        className="relative h-[34px] shrink-0 rounded-[11px] bg-ink px-3 text-[13px] font-semibold text-[#17171c] outline-none transition-[background-color,scale] hover:bg-white active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
      >
        {t("budget.rec.log")}
      </button>
      {rise && <WentUp rise={rise} />}
    </li>
  );
}

/** Under one that was paid for at a higher price than the one saved: takes the new one over */
function WentUp({ rise: { sub, from, to } }: { rise: PriceRise }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const update = () => {
    mutate.mutate({ op: "upsertSubscription", sub: { ...sub, amount: to } });
    toast.success(t("budget.subs.saved"), {
      description: `${sub.name} · ${f.money(to)}`,
      action: { label: t("common.undo"), onClick: () => mutate.mutate({ op: "upsertSubscription", sub }) },
    });
  };
  return (
    <p className="relative flex basis-full flex-wrap items-center gap-x-2 pb-2 pl-10 text-[12.5px] leading-snug text-warn">
      {t("budget.rec.wentUp", { from: f.money(from), to: f.money(to) })}
      <button type="button" onClick={update} className="-my-1 rounded-lg py-1 font-medium text-gold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-gold/60">
        {t("budget.rec.useNew")}
      </button>
    </p>
  );
}

function Row({ ds, row: { sub, charge, state }, rise, looks, lit, onLight }: { ds: Dataset; row: RecurringRow; rise?: PriceRise; looks: Looks } & Lit) {
  const { t, f } = useI18n();
  const open = useUi((s) => s.openSubscription);
  const look = looks.get(sub.category);
  const line = [
    state === "paid"
      ? t("budget.rec.paidOn", { date: f.dateShort(charge!.paid!.date) })
      : state === "today"
        ? t("budget.rec.today")
        : state === "skipped" || state === "unlogged"
          ? `${f.dateShort(charge!.date)} · ${t("budget.rec.skipped")}`
          : state
            ? f.dateShort(charge!.date)
            : sub.status === "trial" && sub.trialEnd
              ? t("budget.rec.ends", { date: f.dateShort(sub.trialEnd) })
              : sub.status === "active" && sub.nextCharge
                ? `${t("budget.subs.nextCharge")} ${f.dateShort(sub.nextCharge)}`
                : null,
    // monthly is the norm
    sub.cycle !== "monthly" || !(state || sub.trialEnd || sub.nextCharge) ? t(`cycle.${sub.cycle}`) : null,
    sub.priority === "superfluous" && state !== "paid" ? t("priority.superfluous") : null,
  ].filter(Boolean);
  const off = sub.status === "paused" || sub.status === "cancelled";
  return (
    <li className="flex flex-wrap items-center gap-x-1" {...light({ onLight }, sub.id)}>
      <button
        type="button"
        onClick={() => open(sub)}
        className={cn(
          "-ml-2 flex min-w-0 flex-1 items-center gap-3 rounded-xl py-2 pl-2 pr-1 text-left outline-none transition-colors hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-gold/60",
          lit === sub.id && "bg-white/[0.05]",
          off && "opacity-60",
        )}
      >
        <CategoryIcon icon={look?.icon ?? "Repeat"} color={look?.color ?? FALLBACK} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="line-clamp-2 [overflow-wrap:anywhere] text-sm leading-snug text-ink">{sub.name}</span>
            {/* active is the norm; only the exceptions get a badge */}
            {sub.status !== "active" && <Badge tone={sub.status === "trial" ? "warn" : "neutral"}>{t(`status.${sub.status}`)}</Badge>}
          </span>
          <span className="line-clamp-2 [overflow-wrap:anywhere] text-[12.5px] leading-snug text-ink-3">{line.join(" · ")}</span>
        </span>
        <span className="tabular shrink-0 text-sm font-medium text-ink">{chargeAmount(f, sub, charge?.paid)}</span>
      </button>
      {/* nothing to tick when it isn't charged this month (paused, yearly, no day…) */}
      {charge ? <BillCheck ds={ds} charge={charge} /> : <span aria-hidden className="w-8 shrink-0" />}
      {rise && <WentUp rise={rise} />}
    </li>
  );
}

/**
 * Installments and loans, each with its months: a loan's are logged here (what's owed only goes down once a
 * payment is marked paid); installments were all logged when the purchase was added. Then what's still owed,
 * and the money that frees up when each one ends.
 */
function CommitmentsPart({ ds, c, looks, items, lit, onLight }: { ds: Dataset; c: Commitments; looks: Looks; items: DayItem[] } & Lit) {
  const { t, f } = useI18n();
  const month = currentMonth();
  // kept mounted while it closes, so the sheet can animate out; the nonce starts a fresh form each time
  const [editing, setEditing] = useState<{ plan: Plan | null; simulate: boolean; nonce: number; open: boolean }>({ plan: null, simulate: false, nonce: 0, open: false });
  const edit = (plan: Plan | null, simulate = false) => setEditing({ plan, simulate, nonce: Date.now(), open: true });
  const toLog = items.filter((x) => x.kind === "loan" && x.state === "late").reduce((a, x) => a + x.amount, 0);
  // paid on top of a loan's payment, from this month's money
  const extra = useMemo(() => commitmentsIn(ds, month).extra, [ds, month]);
  const ym = (m: string) => `${f.monthShort(m)} ${m.slice(0, 4)}`;
  return (
    // not "commitments": the dashboard, kept alive behind this page, has a card by that id
    <section id="plans" className="mt-5 scroll-mt-20 border-t border-line pt-4">
      <div className="mb-3 flex items-center gap-x-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
          <h3 className="text-[14.5px] font-semibold text-ink">{t("plans.c.title")}</h3>
          {c.lines.length > 0 && (
            <p className={cn("text-[12.5px]", toLog > 0 ? "text-gold-bright" : "text-ink-3")}>
              {toLog > 0 ? t("budget.com.toLog", { amount: f.amount(toLog) }) : t("budget.com.month", { amount: f.amount(c.thisMonth) })}
              {extra > 0 && <span className="text-good"> · {t("budget.plan.extraPaid", { amount: f.amount(extra) })}</span>}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {/* try one before taking it on */}
          <Button size="sm" variant="ghost" onClick={() => edit(null, true)}>
            <Calculator className="h-4 w-4" /> {t("plans.simulate")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => edit(null)} aria-label={t("plans.c.new")}>
            <Plus className="h-4 w-4" /> {t("budget.com.new")}
          </Button>
        </div>
      </div>
      {c.lines.length === 0 ? (
        <p className="text-sm text-ink-3">{t("plans.c.empty")}</p>
      ) : (
        <>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {c.lines.map((line) => (
              <Commitment
                key={line.plan.id}
                ds={ds}
                line={line}
                look={looks.get(line.plan.category)}
                next={planAmountIn(line.plan, addMonths(month, 1), ds)}
                lit={lit}
                onLight={onLight}
                onOpen={() => edit(line.plan)}
              />
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line/70 pt-3 text-[12.5px] text-ink-3">
            <p>
              {c.owed > 0 && <span className="text-ink-2">{t("budget.com.owed", { amount: f.amount(c.owed) })}</span>}
              {c.owed > 0 && c.frees.length > 0 && " · "}
              {c.frees.length > 0 && `${t("plans.c.frees")} `}
              {c.frees.slice(0, 3).map((x, i) => (
                <span key={x.plan.id}>
                  {i > 0 && ", "}
                  <span className="tabular text-good">{t("plans.c.freesAmount", { amount: f.amount(x.amount) })}</span> {t("plans.c.freesWhen", { month: ym(x.month) })}
                </span>
              ))}
            </p>
            {c.frees.length > 0 && (
              <GuardedLink href="/goals" className="inline-flex items-center gap-1 text-gold hover:underline">
                {t("plans.c.toGoal")} <ArrowRight className="h-3.5 w-3.5" />
              </GuardedLink>
            )}
          </div>
        </>
      )}
      <PlanDialog key={`plan-${editing.nonce}`} ds={ds} open={editing.open} plan={editing.plan} simulate={editing.simulate} onClose={() => setEditing((e) => ({ ...e, open: false }))} />
    </section>
  );
}

function Commitment({
  ds,
  line: { plan, standing, monthly },
  look,
  next,
  lit,
  onLight,
  onOpen,
}: { ds: Dataset; line: Commitments["lines"][number]; look?: Category; /** what it takes next month */ next: number; onOpen: () => void } & Lit) {
  const { t, f } = useI18n();
  const pay = usePayBills(ds);
  const unpay = useUnpayBill(ds);
  const color = look?.color ?? "#6b6a72";
  const count = standing.schedule.length;
  const months = commitmentMonths(plan, standing, ds);
  const current = currentMonth();
  const now = months.find((m) => m.month === current);
  const skipped = useSkippedBills();
  // the earliest one nobody logged (and that wasn't skipped): that's the one to do first
  const missed = months.find((m) => m.state === "missed" && m.charge && !skipped.has(chargeKey(m.charge)));
  const loan = plan.kind !== "installments";
  const until = (m: string) => `${f.monthShort(m)} ${m.slice(0, 4)}`;
  // an extra every month starting next month, or a payment changing then
  const changes = next > 0 && Math.abs(next - monthly) >= 1;
  const press = (m: CommitmentMonth) => {
    if (!m.charge) return;
    if (m.charge.paid) unpay(m.charge);
    else pay([m.charge], todayISO());
  };
  const said = !loan
    ? t("budget.com.itself")
    : missed
      ? t("budget.rec.wasDue", { date: f.dateShort(missed.charge!.date) })
      : now?.charge?.paid
        ? t("budget.rec.paidOn", { date: f.dateShort(now.charge.paid.date) })
        : now?.state === "due" && now.charge
          ? t("budget.com.due", { date: f.dateShort(now.charge.date) })
          : null;

  return (
    <li className={cn("flex flex-col overflow-hidden rounded-[17px] border border-line transition-colors", lit === plan.id && "border-line-strong")} {...light({ onLight }, plan.id)}>
      <button
        type="button"
        onClick={onOpen}
        className="group relative isolate flex min-h-[58px] shrink-0 items-center gap-3 overflow-hidden border-b border-line py-2 pl-3 pr-3.5 text-left outline-none transition-colors hover:bg-white/[0.04] focus-visible:bg-white/[0.06]"
      >
        <Ink color={color} limit={count} spent={standing.paid} />
        <CategoryIcon icon={look?.icon ?? "Package"} color={color} size="sm" className="relative" />
        <span className="relative min-w-0 flex-1">
          <span className="line-clamp-2 [overflow-wrap:anywhere] text-sm leading-snug text-ink group-hover:text-gold-bright">{plan.name}</span>
          <span className="line-clamp-2 [overflow-wrap:anywhere] text-[12.5px] leading-snug text-ink-2">
            {standing.paid === 0 && standing.start > current ? t("plans.c.starts", { month: f.monthShort(standing.start) }) : t("budget.com.paidOf", { paid: standing.paid, count })}
          </span>
        </span>
        <span className="relative shrink-0 text-right">
          <span className="tabular block text-sm font-semibold leading-snug text-ink">{f.money(monthly)}</span>
          <span className="block text-xs leading-snug text-ink-3">{t("plans.c.until", { date: until(standing.end) })}</span>
        </span>
      </button>
      <ol className="grid grid-cols-6 px-2 pb-1 pt-3">
        {months.map((m) => (
          <Month key={m.month} m={m} color={color} current={m.month === current} loan={loan} onPress={() => press(m)} />
        ))}
      </ol>
      <div className="mt-auto flex min-h-[46px] flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3.5 pb-2 pt-0.5 text-[12.5px]">
        <p className={cn("min-w-0", missed ? "text-gold-bright" : "text-ink-3")}>
          {said}
          {changes && <span className="block text-ink-2">{t("plans.c.changes", { amount: f.amount(next), month: f.monthName(addMonths(current, 1)) })}</span>}
        </p>
        {missed && (
          <Button size="sm" variant="primary" onClick={() => press(missed)}>
            {t("budget.com.logMonth", { month: f.monthName(missed.month) })}
          </Button>
        )}
      </div>
    </li>
  );
}

/** A month of a commitment: filled once it's paid, ringed in gold when it was missed. A loan's can be pressed. */
function Month({ m, color, current, loan, onPress }: { m: CommitmentMonth; color: string; current: boolean; loan: boolean; onPress: () => void }) {
  const { t, f } = useI18n();
  const name = f.monthShort(m.month);
  if (m.state === "none")
    return (
      <li aria-hidden className="grid justify-items-center gap-1 text-[11.5px] text-ink-3/50">
        <span className="grid h-[26px] w-[26px] place-items-center">
          <span className="h-1 w-1 rounded-full bg-white/15" />
        </span>
        {name}
      </li>
    );
  const made = m.state === "made";
  const open = m.state === "missed" || m.state === "due";
  // one made before Gelbien knew of the loan has no expense to take back
  const pressable = loan && !!m.charge && (made ? !!m.charge.paid : open);
  const label = t(made ? "budget.com.made" : m.state === "missed" ? "budget.com.missed" : "budget.com.ahead", { month: f.monthName(m.month) });
  const face = (
    <span
      className={cn(
        "grid h-[26px] w-[26px] place-items-center rounded-full",
        !made && (m.state === "missed" ? "shadow-[inset_0_0_0_1.5px_var(--color-gold)] text-gold-bright" : "shadow-[inset_0_0_0_1.5px_#ffffff2b] text-ink-3"),
        current && "outline-[1.5px] outline-offset-2 outline-ink/80",
        pressable && "transition-[scale] duration-200 group-hover/month:scale-110 group-active/month:scale-95",
      )}
      style={made ? { background: `color-mix(in srgb, ${color} 30%, var(--color-surface))`, color: `color-mix(in srgb, ${color} 70%, #fff)` } : undefined}
    >
      {(made || open) && <Check className="h-[13px] w-[13px]" />}
    </span>
  );
  const className = cn("grid w-full justify-items-center gap-1 text-[11.5px]", current ? "text-ink" : "text-ink-3");
  return (
    <li>
      {pressable ? (
        <button
          type="button"
          onClick={onPress}
          aria-label={label}
          title={label}
          className={cn(className, "group/month cursor-pointer rounded-lg py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-gold/60")}
        >
          {face}
          {name}
        </button>
      ) : (
        <span title={label} className={cn(className, "py-0.5")}>
          {face}
          <span>{name}</span>
        </span>
      )}
    </li>
  );
}
