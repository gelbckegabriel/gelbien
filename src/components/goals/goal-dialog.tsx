"use client";

import { CalendarClock, CalendarOff, HandCoins, Landmark, Pause, StickyNote, Trash2, Trophy } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ask } from "@/lib/ask";
import { BRAND } from "@/lib/brand";
import { useMutate, useNewIds, useSaving } from "@/lib/data/hooks";
import { CATEGORY_ICON_GROUPS } from "@/lib/defaults";
import { accountsMonthlyGrowth, avgSuperfluous, contributes, goalCurrent, goalPlanFor, goalSchedule, goalsWaitingFor, MAX_MONTHS, planGoal, projectBalance, requiredMonthly, savingsPlan, type GoalPlan } from "@/lib/goals";
import { useI18n } from "@/lib/i18n";
import type { Course } from "@/lib/plot";
import { isDebt, type Dataset, type Goal, type GoalStatus } from "@/lib/types";
import { useView } from "@/lib/ui-store";
import { addMonths, amountText, cn, currentMonth, monthOf, monthsBetween, parseAmount, parseRate, round2 } from "@/lib/utils";
import { DataTable, GOLD } from "../charts/kit";
import { CourseChart, CourseSpark, WAS_COLOR, type CourseMark } from "../charts/plan-charts";
import { AmountField } from "../entry/amount";
import { NumberField, PanelField, TextField } from "../entry/cells";
import { EntrySheet, StubActions } from "../entry/entry-sheet";
import { Detail, type Extra } from "../entry/extras";
import { useEntryLayout } from "../entry/layout";
import { PathAmount, type PlanPath } from "../entry/path";
import { PathTicket } from "../entry/path-ticket";
import { AllPicksButton, Picker, useSettled, type StripHandle } from "../entry/picker";
import { shredTicket, unshredTicket } from "../entry/shredder";
import { TakenTile, Tile, TileRow, TILES } from "../entry/tiles";
import { CoinSwitch, LILAC } from "../entry-switch";
import { ACCOUNT_TYPE_ICON, ICONS } from "../icons";
import { termText } from "../plans/kinds";
import { Collapse } from "../ui/collapse";
import { Textarea } from "../ui/form";
import { LookPicker } from "../ui/look-picker";
import { Slider, sliderMax } from "../ui/slider";
import { GOAL_LOOKS } from "./looks";
import { scheduleDraft, scheduleValue } from "./schedule";
import { MonthPick, MonthTile, SkipMonths, StartLine } from "./when";

const str = (n: number) => (n ? amountText(n) : "");
const cents = (n: number) => Math.ceil(n * 100 - 1e-6) / 100;
/** yearly returns to start from */
const RETURNS = [
  ["cash", 0],
  ["savings", 3],
  ["invest", 5],
] as const;
/** the place in the list for an icon that isn't one of the usual ones */
const OWN = "own";
const isListed = (icon: string) => GOAL_LOOKS.some(([i]) => i === icon);
const returnOf = (text: string) => Math.min(50, Math.max(-50, parseRate(text)));

/** What's there month by month, as far as it takes (ten years when it never gets there) */
function goalCourse(p: GoalPlan, now: string): Course {
  return { values: projectBalance(p.current, p.monthly, p.annualReturn, p.months ?? 120, p.schedule, now), done: p.months };
}

/**
 * A goal on its ticket: the target, the date it's wanted by, and the path from what's saved to reached, with
 * what goes in each month typed right on it. The other side of the ticket plays with that amount, against the
 * plan as it is. The money is in accounts (its balances are followed) or tracked by hand.
 */
export function GoalDialog({ ds, open, goal, simulate = false, onClose }: { ds: Dataset; open: boolean; goal: Goal | null; /** opened to try things: turned over */ simulate?: boolean; onClose: () => void }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const [saving, run] = useSaving();
  const newId = useNewIds();
  const { wide, swipe } = useEntryLayout();
  const strip = useRef<StripHandle>(null);
  const now = currentMonth();

  // money can be in any account but a debt, or something owned (a car)
  const eligible = ds.accounts.filter((a) => goal?.accountIds.includes(a.id) || (!isDebt(a.type) && a.type !== "property" && !a.archived));
  const usedBy = useMemo(() => {
    const m = new Map<string, Goal>();
    for (const g of ds.goals) if (g.id !== goal?.id) for (const id of g.accountIds) m.set(id, g);
    return m;
  }, [ds.goals, goal?.id]);
  const free = eligible.filter((a) => !usedBy.has(a.id));

  const [icon, setIcon] = useState<string>(goal?.icon ?? GOAL_LOOKS[0][0]);
  const [color, setColor] = useState<string>(goal?.color ?? GOAL_LOOKS[0][1]);
  // the last look of their own, to come back to after trying another
  const [lastOwn, setLastOwn] = useState<{ icon: string; color: string } | null>(null);
  const [name, setName] = useState(goal?.name ?? "");
  const [target, setTarget] = useState(str(goal?.target ?? 0));
  const [targetMonth, setTargetMonth] = useState(goal?.targetDate ? monthOf(goal.targetDate) : "");
  const [byHand, setByHand] = useState(goal ? !goal.accountIds.length : free.length === 0);
  const [accountIds, setAccountIds] = useState<string[]>(goal?.accountIds ?? []);
  const [saved, setSaved] = useState(str(goal?.saved ?? 0));
  const [monthly, setMonthly] = useState(str(goal?.monthlyContribution ?? 0));
  // a new goal: what went in before it was turned over, which is what trying another amount compares with
  const [annualReturn, setAnnualReturn] = useState(String(goal?.annualReturn ?? 0));
  const [filled, setFilled] = useState({ monthly, annualReturn });
  const [status, setStatus] = useState<GoalStatus>(goal?.status ?? "active");
  // (waiting for a goal that was deleted is the same as not waiting)
  const [schedule, setSchedule] = useState(() => scheduleDraft(goal?.afterGoalId && !ds.goals.some((g) => g.id === goal.afterGoalId) ? { ...goal, afterGoalId: "" } : goal));
  const [skipping, setSkipping] = useState(!!goal?.pausedMonths.length);
  const [notes, setNotes] = useState(goal?.notes ?? "");
  const [noting, setNoting] = useState(false);
  const [deposit, setDeposit] = useState(0);
  const [tried, setTried] = useState(false);
  const [turned, setTurned] = useState(simulate);
  const [asTable, setAsTable] = useView("goals.chart.table", "chart", ["chart", "table"] as const);

  // the one picked has the colour it was given, which may not be the one it comes with
  const looks = GOAL_LOOKS.map(([value, own]) => ({ value: value as string, name: t(`goals.kind.${value}`), icon: value as string, color: value === icon ? color : own }));
  // an icon of their own, from the whole list: one more place at the end, always the same one, whatever its
  // icon is (put first, it would move the one under a phone's finger)
  const listed = isListed(icon);
  const own = listed ? lastOwn : { icon, color };
  const items = own ? [...looks, { value: OWN, name: t("goals.kind.custom"), ...own }] : looks;
  const look = items.find((x) => x.value === (listed ? icon : OWN)) ?? items[0];
  const fallback = look.name;

  const id = goal?.id ?? "";
  const when = scheduleValue({ ...schedule, pausedMonths: skipping ? schedule.pausedMonths : [] });
  const targetValue = round2(parseAmount(target));
  const monthlyValue = round2(Math.max(0, parseAmount(monthly)));
  const rate = returnOf(annualReturn);
  const savedValue = round2(parseAmount(saved));
  const current = goalCurrent(ds, { accountIds: byHand ? [] : accountIds, saved: byHand ? savedValue : 0 } as Goal);
  const input = {
    current: round2(current + deposit),
    target: targetValue,
    monthly: monthlyValue,
    annualReturn: rate,
    targetDate: targetMonth ? `${targetMonth}-01` : "",
    schedule: goalSchedule(ds, { id, ...when }),
  };
  const plan = planGoal(input);
  const base = goal ? goalPlanFor(ds, goal) : planGoal({ ...input, current, monthly: round2(Math.max(0, parseAmount(filled.monthly))), annualReturn: returnOf(filled.annualReturn) });
  const key = (p: GoalPlan) => JSON.stringify([p.current, p.target, p.monthly, p.annualReturn, p.targetDate, p.schedule]);
  const changed = key(plan) !== key(base);
  const paused = status === "paused";
  const ready = targetValue > 0;
  const missing = { target: tried && !ready, accounts: tried && !byHand && !accountIds.length };

  // on the details side it's being filled in; turned over, it's being tried
  const typeMonthly = (v: string) => {
    setMonthly(v);
    if (!turned) setFilled((cur) => ({ ...cur, monthly: v }));
  };
  const typeReturn = (v: string) => {
    setAnnualReturn(v);
    if (!turned) setFilled((cur) => ({ ...cur, annualReturn: v }));
  };
  const reset = () => {
    setDeposit(0);
    if (!goal) {
      setMonthly(filled.monthly);
      return setAnnualReturn(filled.annualReturn);
    }
    setMonthly(str(goal.monthlyContribution));
    setTarget(str(goal.target));
    setTargetMonth(goal.targetDate ? monthOf(goal.targetDate) : "");
    setAnnualReturn(String(goal.annualReturn));
    setSchedule(scheduleDraft(goal));
    setSkipping(goal.pausedMonths.length > 0);
    setByHand(!goal.accountIds.length);
    setAccountIds(goal.accountIds);
    setSaved(str(goal.saved));
  };

  const save = async () => {
    if (saving) return;
    if (!ready || (!byHand && !accountIds.length)) {
      setTurned(false);
      return setTried(true);
    }
    const next: Goal = {
      id: goal?.id ?? newId("goal"),
      name: name.trim() || fallback,
      icon,
      color: look.color,
      target: targetValue,
      targetDate: input.targetDate,
      accountIds: byHand ? [] : accountIds,
      // a deposit can only be recorded on goals tracked by hand; linked accounts show it at the next check-in
      saved: byHand ? round2(savedValue + deposit) : 0,
      monthlyContribution: monthlyValue,
      annualReturn: rate,
      status,
      // after all the others: how many there are would be a place that's taken, once one was deleted
      order: goal?.order ?? Math.max(-1, ...ds.goals.map((g) => g.order)) + 1,
      notes: notes.trim(),
      createdAt: goal?.createdAt || new Date().toISOString(),
      ...when,
    };
    if (!(await run(() => mutate.save({ op: "upsertGoal", goal: next })))) return;
    toast.success(t("goals.saved"));
    onClose();
  };
  const onSave = useSettled(strip, save);

  const remove = async () => {
    if (!goal || !(await ask({ icon: Trash2, title: t("goals.f.deleteConfirm"), detail: goal.name, action: t("common.delete") }))) return;
    mutate.mutate({ op: "deleteGoal", id: goal.id });
    toast(t("goals.deleted"), {
      action: {
        label: t("common.undo"),
        onClick: () => {
          mutate.mutate({ op: "upsertGoal", goal });
          unshredTicket(goal.id);
        },
      },
    });
    shredTicket();
    onClose();
  };

  // what it would take to have it by the date: none when nothing goes in before then
  const toDate = targetMonth ? monthsBetween(now, targetMonth) : 0;
  const needed = toDate > 0 ? requiredMonthly(input.current, targetValue, toDate, rate, input.schedule, now) : Infinity;
  // (on its other side too, where it's also among the amounts to try: the stub is the same on both)
  const inTime =
    Number.isFinite(needed) && needed > 0
      ? { text: <Around text={t("goals.path.inTime", { amount: "\u0000" })}><span className="whitespace-nowrap font-semibold text-ink">{f.amount(cents(needed))}</span></Around>, onUse: () => typeMonthly(amountText(cents(needed))) }
      : undefined;

  // ——— the path ———
  const note = (() => {
    if (!ready) return undefined;
    if (paused) return { text: t("goals.path.paused") };
    if (plan.achieved) return { text: t("goals.path.there"), tone: "good" as const };
    if (plan.months === null || !plan.eta) return { text: t("goals.never"), tone: "warn" as const, fix: inTime };
    const sooner = changed && base.months !== null ? base.months - plan.months : 0;
    const early = targetMonth ? monthsBetween(plan.eta, targetMonth) : null;
    const said =
      early === null ? t("goals.path.in", { time: termText(t, plan.months) }) : early === 0 ? t("goals.path.onTime") : early > 0 ? t("goals.path.early", { time: termText(t, early) }) : t("goals.path.late", { time: termText(t, -early) });
    const late = early !== null && early < 0;
    const moved = sooner > 0 ? t("plans.note.sooner", { time: termText(t, sooner) }) : sooner < 0 ? t("plans.note.later", { time: termText(t, -sooner) }) : "";
    return { text: [said, moved].filter(Boolean).join(", "), tone: early === null ? (sooner > 0 ? ("good" as const) : undefined) : late ? ("warn" as const) : ("good" as const), late, fix: late ? inTime : undefined };
  })();
  const startsAt = plan.schedule?.start && plan.schedule.start > addMonths(now, 1) ? plan.schedule.start : null;
  const eachLabel = paused ? t("status.paused") : t("plans.path.each");
  const savedLabel = deposit > 0 ? t("goals.path.savedPlus", { amount: f.amount(deposit) }) : t("goals.path.saved");
  const Icon = ICONS[icon] ?? ICONS.Target;
  const path: PlanPath = {
    icon: Icon,
    start: {
      label: savedLabel,
      value: byHand && !deposit ? <PathAmount value={saved} onChange={setSaved} label={t("goals.f.saved")} /> : f.amount(input.current),
      plain: { label: savedLabel, value: f.amount(input.current) },
    },
    each: {
      label: eachLabel,
      value: <PathAmount gold value={monthly} onChange={typeMonthly} label={t("goals.f.monthly")} />,
      sub: startsAt && !paused ? t("goals.path.from", { month: f.monthYear(startsAt) }) : undefined,
      plain: { label: eachLabel, value: f.amount(monthlyValue) },
    },
    end: { label: t("goals.path.reached"), value: !ready || paused || !plan.eta ? "—" : f.monthYear(plan.eta) },
    note,
  };

  // ——— the details side ———
  const facts = (
    <>
      <PanelField wide={wide} phone={swipe} title={wide ? t("goals.f.by") : t("goals.f.byShort")} label={t("goals.f.targetDate")} value={targetMonth ? f.monthYear(targetMonth) : t("goals.f.noDate")} className="w-72">
        {(close) => <MonthPick value={targetMonth} min={addMonths(now, 1)} clear={t("goals.f.noDate")} onPick={(m) => (setTargetMonth(m), close())} />}
      </PanelField>
      <NumberField
        wide={wide}
        title={wide ? t("goals.f.return") : t("goals.f.returnShort")}
        value={annualReturn}
        onChange={typeReturn}
        signed
        written={annualReturn.trim() ? f.rate(rate) : "0"}
        unit={wide ? t("plans.f.rateUnit") : "%"}
        quick={RETURNS.map(([, v]) => ({ label: `${v}%`, value: String(v), on: rate === v }))}
      />
      {wide && nameField()}
    </>
  );
  function nameField() {
    return <TextField wide={wide} title={t("plans.f.name")} value={name} placeholder={fallback} onChange={(e) => setName(e.target.value)} maxLength={80} />;
  }

  // the ones other goals use can't be picked: last, saying which goal has them
  const elsewhere = eligible.filter((a) => usedBy.has(a.id) && !accountIds.includes(a.id));
  const pickable = eligible.filter((a) => !elsewhere.includes(a));
  // a goal that's already there can go from one to the other here; a new one starts with the coin
  const keptIn = (!byHand || goal) && (
    <TileRow
      wide={wide}
      label={t("goals.f.keptIn")}
      foot={eligible.length === 0 && !goal && t("goals.f.noAccounts")}
    >
      {pickable.map((a) => {
        const on = !byHand && accountIds.includes(a.id);
        return (
          <Tile
            key={a.id}
            on={on}
            aria-pressed={on}
            icon={ACCOUNT_TYPE_ICON[a.type]}
            color={a.color}
            title={a.name}
            note={f.amount(goalCurrent(ds, { accountIds: [a.id], saved: 0 } as unknown as Goal))}
            onClick={() => {
              setAccountIds((ids) => (byHand ? [a.id] : on ? ids.filter((x) => x !== a.id) : [...ids, a.id]));
              setByHand(false);
            }}
          />
        );
      })}
      {goal && (
        <Tile
          on={byHand}
          aria-pressed={byHand}
          icon="HandCoins"
          color={LILAC}
          title={t("goals.f.byHand")}
          note={t("goals.f.byHandNote")}
          onClick={() => {
            if (byHand) return;
            // what the accounts have is where it goes on from
            if (!savedValue) setSaved(str(current));
            setByHand(true);
          }}
        />
      )}
      {elsewhere.map((a) => {
        const by = usedBy.get(a.id)!;
        return <TakenTile key={a.id} icon={ACCOUNT_TYPE_ICON[a.type]} color={a.color} title={a.name} by={by} hint={t("goals.f.usedBy", { goal: by.name })} />;
      })}
    </TileRow>
  );

  // a goal can't wait for itself, or for one that (through others) is waiting for it
  const waiting = goal ? goalsWaitingFor(ds.goals, goal.id) : new Set<string>();
  const afterPlan = new Map(ds.goals.map((g) => [g.id, goalPlanFor(ds, g)]));
  // (one that's reached has nothing to wait for)
  const candidates = ds.goals.filter((g) => g.id !== goal?.id && !waiting.has(g.id) && (g.id === schedule.afterGoalId || (g.status !== "achieved" && !afterPlan.get(g.id)!.achieved)));
  const other = schedule.mode === "after" ? ds.goals.find((g) => g.id === schedule.afterGoalId) : undefined;
  const otherStart = other ? goalSchedule(ds, { id, ...when }).start : null;
  const later = schedule.mode !== "now";
  const toggleStatus = (s: GoalStatus) => setStatus((cur) => (cur === s ? "active" : s));
  const extras: Extra[] = [
    { key: "later", label: t("goals.x.later"), icon: <CalendarClock strokeWidth={1.8} />, on: later, onToggle: () => setSchedule((s) => ({ ...s, mode: later ? "now" : "month", startMonth: s.startMonth || addMonths(now, 2) })) },
    { key: "skip", label: t("goals.x.skip"), icon: <CalendarOff strokeWidth={1.8} />, on: skipping, onToggle: () => setSkipping((v) => !v) },
    { key: "note", label: t("form.x.note"), icon: <StickyNote strokeWidth={1.8} />, on: noting || !!notes.trim(), onToggle: () => setNoting((v) => !v) },
    ...(goal
      ? [
          { key: "paused", label: t("goals.status.paused"), icon: <Pause strokeWidth={1.8} />, on: paused, onToggle: () => toggleStatus("paused") },
          { key: "achieved", label: t("goals.status.achieved"), icon: <Trophy strokeWidth={1.8} />, on: status === "achieved", onToggle: () => toggleStatus("achieved") },
        ]
      : []),
  ];
  const details = (
    <>
      <Detail wide={wide} show={later}>
        <div role="radiogroup" aria-label={t("goals.x.later")} className={cn("grid gap-2", wide && TILES)}>
          <MonthTile
            on={schedule.mode === "month"}
            phone={swipe}
            month={schedule.startMonth}
            min={addMonths(now, 1)}
            onPick={(m) => setSchedule((s) => ({ ...s, mode: "month", startMonth: m }))}
            onOpen={() => setSchedule((s) => ({ ...s, mode: "month", startMonth: s.startMonth || addMonths(now, 2) }))}
          />
          {candidates.map((g) => {
            const p = afterPlan.get(g.id)!;
            return (
              <Tile
                key={g.id}
                role="radio"
                aria-checked={schedule.mode === "after" && schedule.afterGoalId === g.id}
                on={schedule.mode === "after" && schedule.afterGoalId === g.id}
                icon={g.icon}
                color={g.color}
                title={t("goals.f.afterNamed", { goal: g.name })}
                note={g.status === "paused" ? t("goals.status.paused") : p.achieved || g.status === "achieved" ? t("goals.path.there") : p.eta ? t("goals.f.reachedIn", { month: f.monthYear(p.eta) }) : t("goals.f.noDate")}
                tone={g.status === "paused" || (!p.eta && !p.achieved) ? "warn" : undefined}
                onClick={() => setSchedule((s) => ({ ...s, mode: "after", afterGoalId: g.id }))}
              />
            );
          })}
        </div>
        <StartLine now={now} start={plan.schedule?.start ?? null} end={plan.eta} color={look.color} />
        {/* only when it won't start by itself: otherwise the line says when */}
        {other && (other.status === "paused" || otherStart === null) && <p className="mt-2.5 text-xs text-warn">{other.status === "paused" ? t("goals.f.afterPaused", { goal: other.name }) : t("goals.f.afterNever", { goal: other.name })}</p>}
      </Detail>
      <Detail wide={wide} show={skipping} title={t("goals.f.skipTap")}>
        <SkipMonths value={schedule.pausedMonths} onChange={(pausedMonths) => setSchedule((s) => ({ ...s, pausedMonths }))} />
      </Detail>
      <Detail wide={wide} show={noting} title={t("goals.f.notes")}>
        <Textarea value={notes} aria-label={t("goals.f.notes")} placeholder={t("form.notesPh")} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
      </Detail>
    </>
  );

  // ——— the other side: the balance growing, and what goes in ———
  const course = goalCourse(plan, now);
  const courseWas = changed ? goalCourse(base, now) : undefined;
  const marks: CourseMark[] = [
    ...(targetMonth && targetMonth > now ? [{ at: Math.min(MAX_MONTHS, monthsBetween(now, targetMonth)), label: t("goals.sim.yourDate"), low: true, quiet: true }] : []),
    ...(startsAt ? [{ at: monthsBetween(now, startsAt) - 1, label: t("sim.starts"), quiet: true }] : []),
  ];
  const wasLabel = goal ? t("plans.sim.current") : t("goals.sim.asFilled");
  const savings = useMemo(() => savingsPlan(ds), [ds]);
  // what's left of the month's savings once every goal has its part, this one with the amount being tried
  const others = round2(savings.allocated - (goal && savings.active.some((g) => g.id === goal.id) ? goal.monthlyContribution : 0));
  const left = savings.basis === null ? null : round2(savings.basis - others - monthlyValue);
  const superfluous = useMemo(() => avgSuperfluous(ds), [ds]);
  const growth = byHand ? null : accountsMonthlyGrowth(ds, accountIds);
  const ideas = [
    ...(Number.isFinite(needed) && needed > 0 ? [{ key: "date" as const, value: cents(needed), icon: "Target", color: look.color }] : []),
    ...(superfluous > 0 ? [{ key: "cut" as const, value: round2(base.monthly + superfluous), icon: "Scissors", color: "#f2605f" }] : []),
    ...(growth && growth > 0 ? [{ key: "growth" as const, value: Math.round(growth), icon: "TrendingUp", color: "#36c47c" }] : []),
  ];
  const monthlyMax = sliderMax(Math.max(base.monthly * 3, (base.requiredMonthly ?? 0) * 1.5, (Number.isFinite(needed) ? needed : 0) * 1.2, 500), 100);

  const simulation = {
    on: turned && ready,
    onTurn: setTurned,
    ready,
    spark: <CourseSpark now={course} was={courseWas} goal={Math.max(1, targetValue)} className="w-full" />,
    chart: (
      <CourseChart
        now={course}
        was={courseWas}
        start={now}
        goal={Math.max(1, targetValue)}
        marks={marks}
        ariaLabel={t("goals.sim.aria", { amount: f.amount(targetValue), month: plan.eta ? f.monthLong(plan.eta) : t("goals.never") })}
        rows={(i) => {
          const at = (c: Course) => (c.done !== null && i >= c.done ? t("goals.path.reached") : f.amount(c.values[Math.min(i, c.values.length - 1)] ?? 0));
          return [
            { label: changed ? t("goals.sim.newPlan") : t("goals.sim.savedRow"), value: at(course), color: GOLD },
            ...(courseWas ? [{ label: wasLabel, value: at(courseWas), color: WAS_COLOR }] : []),
          ];
        }}
      />
    ),
    table: <DataTable headClass="bg-ticket" head={[t("plans.split.year"), t("goals.sim.goesIn"), t("goals.sim.returns"), t("goals.sim.atYearEnd")]} rows={byYear(plan, course, now).map((y) => [y.year, f.money(y.put), f.money(y.grew), f.money(y.end)])} />,
    asTable: asTable === "table",
    onTable: (on: boolean) => setAsTable(on ? "table" : "chart"),
    legend: changed
      ? [
          { label: t("goals.sim.newPlan"), color: GOLD, kind: "line" as const },
          { label: wasLabel, color: WAS_COLOR, kind: "line" as const },
        ]
      : [],
    legendNote: asTable === "table" ? t("plans.chart.byYear") : changed ? undefined : t("goals.sim.title"),
    changed,
    onReset: reset,
    sliders: [
      <div key="monthly">
        <Slider label={t("goals.sim.monthly")} value={monthlyValue} min={0} max={monthlyMax} step={10} onChange={(v) => setMonthly(amountText(v))} prefix={f.currencySymbol} />
        <p className={cn("min-h-5 text-[12.5px] leading-5", left !== null && left < 0 ? "text-warn" : "text-ink-3")}>
          {left === null ? t("goals.sim.noSavings") : left >= 0 ? t("goals.sim.free", { amount: f.amount(left) }) : t("goals.sim.over", { amount: f.amount(-left) })}
        </p>
      </div>,
      <div key="deposit">
        <Slider label={t("goals.sim.deposit")} value={deposit} min={0} max={sliderMax(Math.max(targetValue - current, 1000), 100)} step={100} onChange={setDeposit} prefix={f.currencySymbol} />
        <p className="min-h-5 text-[12.5px] leading-5 text-ink-3">{byHand ? t("goals.sim.depositHand") : t("goals.sim.depositLinked")}</p>
      </div>,
      <div key="return">
        <Slider label={t("goals.f.return")} value={rate} min={0} max={12} step={0.5} onChange={(v) => setAnnualReturn(String(v))} suffix="%" inputMin={-50} inputMax={50} />
        <div className="flex min-h-5 gap-1.5 max-sm:pt-0.5">
          {RETURNS.map(([k, v]) => (
            <button
              key={k}
              type="button"
              aria-pressed={rate === v}
              onClick={() => setAnnualReturn(String(v))}
              className={cn("h-5 rounded-full px-2 text-[11.5px] leading-5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-gold/60 max-sm:h-7 max-sm:px-3 max-sm:text-xs", rate === v ? "bg-gold/[0.14] text-gold-bright" : "bg-white/[0.06] text-ink-3 hover:text-ink")}
            >
              {t(`goals.f.preset.${k}`)}
            </button>
          ))}
        </div>
      </div>,
    ],
    row: ideas.length > 0 && (
      <TileRow wide={wide} label={t("goals.try.title")}>
        {ideas.map((x) => {
          const on = Math.abs(x.value - monthlyValue) < 0.005;
          // what it would get you, before it's picked
          const eta = planGoal({ ...input, monthly: x.value }).eta;
          return (
            <Tile
              key={x.key}
              on={on}
              aria-pressed={on}
              icon={x.icon}
              color={x.color}
              title={t(`goals.try.${x.key}`)}
              note={`${f.amount(x.value)} · ${eta ? f.monthYear(eta) : t("goals.f.noDate")}`}
              tone={targetMonth && eta ? (eta <= targetMonth ? "good" : "warn") : undefined}
              onClick={() => setMonthly(amountText(x.value))}
            />
          );
        })}
      </TileRow>
    ),
  };
  // showing its details, whatever the reason (nothing to simulate yet): then it's on them, and doesn't turn over by
  // itself as soon as there is something
  if (turned && !simulation.on) setTurned(false);

  const picker = {
    items,
    value: look.value,
    onPick: (v: string) => {
      if (v === look.value) return;
      if (!listed) setLastOwn({ icon, color });
      const next = items.find((x) => x.value === v);
      if (!next) return;
      setIcon(next.icon);
      setColor(next.color);
    },
    label: t("goals.f.kind"),
    // any icon with any colour, for what isn't in the list (or to give one of those another colour)
    custom: {
      label: t("goals.kind.custom"),
      panel: (
        <LookPicker
          value={{ icon, color }}
          groups={CATEGORY_ICON_GROUPS}
          scroll={!swipe}
          beside={!swipe}
          onChange={(patch) => {
            if (patch.icon) setIcon(patch.icon);
            if (patch.color) setColor(patch.color);
          }}
        />
      ),
    },
  };
  const actions = { onSave: () => onSave(), onRemove: goal ? remove : undefined, saving };
  return (
    <EntrySheet
      wide={wide}
      open={open}
      onClose={onClose}
      keepOpen={saving}
      title={goal ? goal.name : t("goals.new")}
      header={
        goal ? (
          <p className="truncate text-center text-[17px] font-semibold tracking-tight text-ink">{t("goals.edit")}</p>
        ) : (
          <CoinSwitch
            label={t("goals.f.funding")}
            value={byHand ? "hand" : "linked"}
            onChange={(v) => setByHand(v === "hand")}
            sides={[
              { value: "linked", label: t("goals.f.myAccounts"), icon: Landmark, color: BRAND.gold },
              { value: "hand", label: t("goals.f.byHand"), icon: HandCoins, color: LILAC },
            ]}
          />
        )
      }
      actions={actions}
    >
      <div data-entry style={{ ["--entry-tint" as string]: look.color }}>
        <Picker swipe={swipe} strip={strip} {...picker} moreLabel={{ more: t("form.more"), all: t("goals.f.kind") }} />
        <PathTicket
          wide={wide}
          name={look.name}
          nameButton={swipe ? (n) => <AllPicksButton {...picker}>{n}</AllPicksButton> : undefined}
          amountLabel={t("goals.f.target")}
          amount={<AmountField aria-label={t("goals.f.target")} value={target} onChange={setTarget} size={wide ? "4.75rem" : "3.25rem"} invalid={missing.target} data-autofocus={goal ? undefined : ""} />}
          notes={
            <Collapse show={missing.target || missing.accounts}>
              <div className="space-y-1 pt-2.5 text-xs text-bad">
                {missing.target && <p>{t("form.requiredAmount")}</p>}
                {missing.accounts && <p>{t("goals.f.needAccount")}</p>}
              </div>
            </Collapse>
          }
          facts={facts}
          // its name is the longest of them
          factCols="minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.3fr)"
          words={wide ? undefined : nameField()}
          row={keptIn || undefined}
          extras={extras}
          details={details}
          path={path}
          simulate={simulation}
          actions={<StubActions {...actions} />}
        />
      </div>
    </EntrySheet>
  );
}

/** A sentence with something drawn where its \u0000 is, wherever each language has it */
function Around({ text, children }: { text: string; children: React.ReactNode }) {
  const [before, after] = text.split("\u0000");
  return (
    <>
      {before}
      {children}
      {after}
    </>
  );
}

/** What goes in, what it earns and what's there at the end of each year */
function byYear(p: GoalPlan, c: Course, now: string): { year: string; put: number; grew: number; end: number }[] {
  const out: { year: string; put: number; grew: number; end: number }[] = [];
  c.values.forEach((v, k) => {
    if (!k) return;
    const month = addMonths(now, k);
    const put = !p.schedule || contributes(p.schedule, month) ? p.monthly : 0;
    let row = out.at(-1);
    if (row?.year !== month.slice(0, 4)) out.push((row = { year: month.slice(0, 4), put: 0, grew: 0, end: 0 }));
    row!.put = round2(row!.put + put);
    row!.grew = round2(row!.grew + v - c.values[k - 1] - put);
    row!.end = v;
  });
  return out;
}
