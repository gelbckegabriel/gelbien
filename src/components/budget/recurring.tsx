"use client";

import { Calculator, Plus, Repeat, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ask } from "@/lib/ask";
import { priceRises, type PriceRise } from "@/lib/bills";
import { useMutate } from "@/lib/data/hooks";
import { useI18n } from "@/lib/i18n";
import { dayTotals, monthDays, recurringGroups, type DayItem, type RecurringGroup, type RecurringRow } from "@/lib/month-days";
import { commitments, commitmentsIn, type Commitments } from "@/lib/plans";
import type { Category, Dataset } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { cn, currentMonth, round2, sum, todayISO } from "@/lib/utils";
import { BillCheck, chargeAmount, PaidStamp, usePayBills, useSkippedBills } from "../dashboard/bills";
import { CategoryIcon } from "../icons";
import { usePlanDialog } from "../plans/plan-dialog";
import { Button } from "../ui/button";
import { Card, Section } from "../ui/card";
import { Badge } from "../ui/misc";
import { CommitmentRoad } from "./commitment-road";
import { Days } from "./days";
import { stripes } from "./ink";
import { light } from "./light";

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
        <CommitmentsPart ds={ds} c={c} items={items} lit={lit} onLight={onLight} id="plans" className="mt-5 scroll-mt-20 border-t border-line pt-4" />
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

/** Its day passed and nothing was logged: maybe forgotten, so it stands out, with a button that says what it does */
function Forgotten({ ds, row: { sub, charge }, rise, looks, onLight }: { ds: Dataset; row: RecurringRow; rise?: PriceRise; looks: Looks; onLight: Lit["onLight"] }) {
  const { t, f } = useI18n();
  const open = useUi((s) => s.openSubscription);
  const pay = usePayBills(ds);
  const look = looks.get(sub.category);
  const color = look?.color ?? FALLBACK;
  return (
    <li data-home={sub.id} className="relative isolate flex min-h-14 items-center gap-x-3 overflow-hidden rounded-2xl py-2 pl-3 pr-2.5" {...light(onLight, sub.id)}>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-2xl border border-line"
        style={{ background: stripes(color), borderBottom: `3px solid color-mix(in srgb, ${color} 60%, transparent)` }}
      />
      <CategoryIcon icon={look?.icon ?? "Repeat"} color={color} size="sm" className="pointer-events-none relative" />
      <button
        type="button"
        onClick={() => open(sub)}
        aria-label={`${sub.name}, ${t("budget.rec.wasDue", { date: f.dateShort(charge!.date) })}, ${chargeAmount(f, sub)}`}
        className="absolute inset-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/60"
      />
      <span className="pointer-events-none relative min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span aria-hidden className="line-clamp-2 [overflow-wrap:anywhere] text-sm leading-snug text-ink">
            {sub.name}
          </span>
          <WentUp rise={rise} />
        </span>
        <span aria-hidden className="line-clamp-2 [overflow-wrap:anywhere] text-[12.5px] leading-snug text-gold-bright">
          {t("budget.rec.wasDue", { date: f.dateShort(charge!.date) })}
          {/* small phones: the amount gives its room to the name */}
          <span className="tabular text-ink-2 min-[400px]:hidden"> · {chargeAmount(f, sub)}</span>
        </span>
      </span>
      <span aria-hidden className="tabular pointer-events-none relative shrink-0 text-sm font-semibold text-ink max-[399px]:hidden">{chargeAmount(f, sub)}</span>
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
    </li>
  );
}

/** Beside the name of one that was paid for at a higher price than the one saved: by how much. Tapped, it asks whether to take the new one over. */
function WentUp({ rise }: { rise?: PriceRise }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  if (!rise) return null;
  const { sub, from, to, since, yearly } = rise;
  const more = f.moneySigned(round2(to - from));
  const update = async () => {
    const yes = await ask({
      icon: TrendingUp,
      tone: "gold",
      title: t("budget.rec.askPrice"),
      detail: `${sub.name} · ${f.money(from)} → ${f.money(to)}`,
      body: t("budget.rec.sincePrice", { date: f.dateShort(since), yearly: f.amount(yearly) }),
      action: t("budget.rec.useNew"),
      cancel: t("cfg.tr.notNow"),
    });
    if (!yes) return;
    mutate.mutate({ op: "upsertSubscription", sub: { ...sub, amount: to } });
    toast.success(t("budget.subs.saved"), {
      description: `${sub.name} · ${f.money(to)}`,
      action: { label: t("common.undo"), onClick: () => mutate.mutate({ op: "upsertSubscription", sub }) },
    });
  };
  return (
    <button
      type="button"
      onClick={update}
      title={t("budget.rec.wentUp")}
      aria-label={`${t("budget.rec.wentUp")}: ${sub.name}, ${more}`}
      className="pointer-events-auto relative rounded-full outline-none transition-[filter,scale] after:absolute after:-inset-x-2 after:-inset-y-3 hover:brightness-125 active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      <Badge tone="warn" className="tabular">
        <TrendingUp aria-hidden className="h-3 w-3" />
        {more}
      </Badge>
    </button>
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
    <li data-home={sub.id} className="relative flex items-center gap-x-1 rounded-xl" {...light(onLight, sub.id)}>
      <PaidStamp charge={charge} />
      <div className="relative -ml-2 flex min-w-0 flex-1 items-center gap-3 py-2 pl-2 pr-1">
        {/* all of it opens it, under what's written on it: the pill can be pressed too */}
        <button
          type="button"
          onClick={() => open(sub)}
          aria-label={[sub.name, sub.status !== "active" && t(`status.${sub.status}`), ...line, chargeAmount(f, sub, charge?.paid)].filter(Boolean).join(", ")}
          className={cn("absolute inset-0 rounded-xl outline-none transition-colors hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-gold/60", lit === sub.id && "bg-white/[0.05]")}
        />
        <CategoryIcon icon={look?.icon ?? "Repeat"} color={look?.color ?? FALLBACK} size="sm" className={cn("pointer-events-none relative", off && "opacity-60")} />
        <span className={cn("pointer-events-none relative min-w-0 flex-1", off && "opacity-60")}>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span aria-hidden className="line-clamp-2 [overflow-wrap:anywhere] text-sm leading-snug text-ink">
              {sub.name}
            </span>
            {/* active is the norm; only the exceptions get a badge */}
            {sub.status !== "active" && (
              <span aria-hidden className="inline-flex">
                <Badge tone={sub.status === "trial" ? "warn" : "neutral"}>{t(`status.${sub.status}`)}</Badge>
              </span>
            )}
            <WentUp rise={rise} />
          </span>
          <span aria-hidden className="line-clamp-2 [overflow-wrap:anywhere] text-[12.5px] leading-snug text-ink-3">
            {line.join(" · ")}
          </span>
        </span>
        <span aria-hidden className={cn("tabular pointer-events-none relative shrink-0 text-sm font-medium text-ink", off && "opacity-60")}>
          {chargeAmount(f, sub, charge?.paid)}
        </span>
      </div>
      {/* nothing to tick when it isn't charged this month (paused, yearly, no day…) */}
      {charge ? <BillCheck ds={ds} charge={charge} /> : <span aria-hidden className="w-8 shrink-0" />}
    </li>
  );
}

/**
 * Installments and loans: what they take together each month, going down a step as each one ends, and each of them on the
 * road under it. What's owed on a loan only goes down once its payment is logged, so that's done here too; installments
 * were all logged when the purchase was added.
 */
/** Installments and loans: what's owed, and the steps over their road. Also the dashboard's card. */
export function CommitmentsPart({ ds, c, items, lit, onLight, id, className }: { ds: Dataset; c: Commitments; items: DayItem[]; id?: string; className?: string } & Lit) {
  const { t, f } = useI18n();
  const { edit, dialog } = usePlanDialog(ds);
  const toLog = sum(items.filter((x) => x.kind === "loan" && x.state === "late"), (x) => x.amount);
  // paid on top of a loan's payment, from this month's money
  const extra = useMemo(() => commitmentsIn(ds, currentMonth()).extra, [ds]);
  const said = [
    c.owed > 0 && (
      <span key="owed">
        <span className="tabular font-medium text-ink">{f.amount(c.owed)}</span> {t("budget.com.owed")}
      </span>
    ),
    toLog > 0 && (
      <span key="log" className="text-gold-bright">
        {t("budget.com.toLog", { amount: f.amount(toLog) })}
      </span>
    ),
    extra > 0 && (
      <span key="extra" className="text-good">
        {t("budget.plan.extraPaid", { amount: f.amount(extra) })}
      </span>
    ),
  ].filter(Boolean);
  return (
    <section id={id} className={className}>
      <div className="mb-3 flex items-center gap-x-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
          <h3 className="text-[14.5px] font-semibold text-ink">{t("plans.c.title")}</h3>
          {c.lines.length > 0 && said.length > 0 && <p className="flex flex-wrap gap-x-3 whitespace-nowrap text-[12.5px] text-ink-3">{said}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {/* try one before taking it on */}
          <Button size="sm" variant="ghost" onClick={() => edit(null, true)} aria-label={t("plans.simulate")}>
            <Calculator className="h-4 w-4" /> <span className="max-[359px]:hidden">{t("plans.simulate")}</span>
          </Button>
          <Button size="sm" variant="outline" onClick={() => edit(null)} aria-label={t("plans.c.new")}>
            <Plus className="h-4 w-4" /> {t("budget.com.new")}
          </Button>
        </div>
      </div>
      {c.lines.length === 0 ? <p className="text-sm text-ink-3">{t("plans.c.empty")}</p> : <CommitmentRoad ds={ds} c={c} lit={lit} onLight={onLight} onOpen={edit} />}
      {dialog}
    </section>
  );
}
