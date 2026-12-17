"use client";

import { CalendarClock, CalendarOff, HandCoins, Landmark, Pause, StickyNote, Trash2, Trophy, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { BRAND } from "@/lib/brand";
import { useMutate, useSaving } from "@/lib/data/hooks";
import { CATEGORY_ICON_GROUPS } from "@/lib/defaults";
import { accountsMonthlyGrowth, avgSuperfluous, goalCurrent, goalPlanFor, goalSchedule, goalsWaitingFor, MAX_MONTHS, monthsBetween, planGoal, projectBalance, requiredMonthly, savingsPlan, type GoalPlan } from "@/lib/goals";
import { useI18n } from "@/lib/i18n";
import type { Course } from "@/lib/plot";
import { isDebt, type Dataset, type Goal, type GoalStatus } from "@/lib/types";
import { useView } from "@/lib/ui-store";
import { addMonths, cn, currentMonth, parseAmount, round2, uid } from "@/lib/utils";
import { DataTable, GOLD } from "../charts/kit";
import { CourseChart, CourseSpark, WAS_COLOR, type CourseMark } from "../charts/plan-charts";
import { AmountField } from "../entry/amount";
import { NumberField, PanelField, TextField } from "../entry/cells";
import { Detail, type Extra } from "../entry/extras";
import { useEntryLayout } from "../entry/layout";
import { PathAmount, type PlanPath } from "../entry/path";
import { PathTicket } from "../entry/path-ticket";
import { AllPicksButton, Picker, useSettled, type StripHandle } from "../entry/picker";
import { Panel } from "../entry/panel";
import { SaveButton } from "../entry/ticket";
import { TakenTile, Tile, TileRow, TILES } from "../entry/tiles";
import { CoinSwitch, LILAC } from "../entry-switch";
import { ACCOUNT_TYPE_ICON, ICONS } from "../icons";
import { termText } from "../plans/kinds";
import { Button } from "../ui/button";
import { Collapse } from "../ui/collapse";
import { Textarea } from "../ui/form";
import { LookPicker } from "../ui/look-picker";
import { MonthGrid } from "../ui/month-grid";
import { Sheet } from "../ui/sheet";
import { Slider } from "../ui/slider";
import { GOAL_LOOKS } from "./looks";
import { scheduleDraft, scheduleValue } from "./schedule";

const niceMax = (v: number, step: number) => Math.max(step, Math.ceil(v / step) * step);
const str = (n: number) => (n ? String(round2(n)) : "");
const cents = (n: number) => Math.ceil(n * 100 - 1e-6) / 100;
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
/** yearly returns to start from */
const RETURNS = [
  ["cash", 0],
  ["savings", 3],
  ["invest", 5],
] as const;
/** the place in the list for an icon that isn't one of the usual ones */
const OWN = "own";
const isListed = (icon: string) => GOAL_LOOKS.some(([i]) => i === icon);
const returnOf = (text: string) => Math.min(50, Math.max(-50, parseAmount(text)));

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
  const [targetMonth, setTargetMonth] = useState(goal?.targetDate ? goal.targetDate.slice(0, 7) : "");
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
    setTargetMonth(goal.targetDate ? goal.targetDate.slice(0, 7) : "");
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
      id: goal?.id ?? uid("goal"),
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
      order: goal?.order ?? ds.goals.length,
      notes: notes.trim(),
      createdAt: goal?.createdAt || new Date().toISOString(),
      ...when,
    };
    if (!(await run(() => mutate.save({ op: "upsertGoal", goal: next })))) return;
    toast.success(t("goals.saved"));
    onClose();
  };
  const onSave = useSettled(strip, save);

  const remove = () => {
    if (!goal || !window.confirm(t("goals.f.deleteConfirm"))) return;
    mutate.mutate({ op: "deleteGoal", id: goal.id });
    toast(t("goals.deleted"), { action: { label: t("common.undo"), onClick: () => mutate.mutate({ op: "upsertGoal", goal }) } });
    onClose();
  };

  // ——— the path ———
  const ym = (m: string) => `${f.monthShort(m)} ${m.slice(0, 4)}`;
  const note = (() => {
    if (!ready) return undefined;
    if (paused) return { text: t("goals.path.paused") };
    if (plan.achieved) return { text: t("goals.path.there"), tone: "good" as const };
    if (plan.months === null || !plan.eta) return { text: t("goals.never"), tone: "warn" as const };
    const sooner = changed && base.months !== null ? base.months - plan.months : 0;
    const early = targetMonth ? monthsBetween(plan.eta, targetMonth) : null;
    const said =
      early === null ? t("goals.path.in", { time: termText(t, plan.months) }) : early === 0 ? t("goals.path.onTime") : early > 0 ? t("goals.path.early", { time: termText(t, early) }) : t("goals.path.late", { time: termText(t, -early) });
    const moved = sooner > 0 ? t("plans.note.sooner", { time: termText(t, sooner) }) : sooner < 0 ? t("plans.note.later", { time: termText(t, -sooner) }) : "";
    return { text: [said, moved].filter(Boolean).join(", "), tone: early === null ? (sooner > 0 ? ("good" as const) : undefined) : early >= 0 ? ("good" as const) : ("warn" as const) };
  })();
  const startsAt = plan.schedule?.start && plan.schedule.start > addMonths(now, 1) ? plan.schedule.start : null;
  const eachLabel = paused ? t("status.paused") : startsAt ? t("goals.path.eachFrom", { month: ym(startsAt) }) : t("plans.path.each");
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
      plain: { label: paused ? t("status.paused") : t("plans.path.each"), value: f.amount(monthlyValue) },
    },
    end: { label: t("goals.path.reached"), value: !ready || paused || !plan.eta ? "—" : ym(plan.eta) },
    note,
  };

  // ——— the details side ———
  const facts = (
    <>
      <PanelField wide={wide} phone={swipe} title={wide ? t("goals.f.by") : t("goals.f.byShort")} label={t("goals.f.targetDate")} value={targetMonth ? ym(targetMonth) : t("goals.f.noDate")} className="w-72">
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
                note={g.status === "paused" ? t("goals.status.paused") : p.achieved || g.status === "achieved" ? t("goals.path.there") : p.eta ? t("goals.f.reachedIn", { month: ym(p.eta) }) : t("goals.f.noDate")}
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
        <div className="grid grid-cols-6 gap-y-2.5 pt-1 sm:grid-cols-12">
          {MONTHS.map((m) => {
            const off = schedule.pausedMonths.includes(m);
            return (
              <button
                key={m}
                type="button"
                aria-pressed={off}
                onClick={() => setSchedule((s) => ({ ...s, pausedMonths: off ? s.pausedMonths.filter((x) => x !== m) : [...s.pausedMonths, m] }))}
                className={cn("group/month grid justify-items-center gap-1.5 rounded-lg text-[11.5px] leading-tight outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60", off ? "text-ink-3" : "text-ink-2")}
              >
                <span className={cn("grid h-7 w-7 place-items-center rounded-full text-ink-3 transition-[background-color,box-shadow] duration-200 group-hover/month:shadow-[0_0_0_2px_#ffffff30]", off ? "border-[1.5px] border-dashed border-white/20" : "bg-[color-mix(in_srgb,var(--entry-tint)_38%,var(--color-ticket))]")}>
                  {off && <X className="h-3 w-3" />}
                </span>
                {f.monthShort(`2000-${String(m).padStart(2, "0")}`)}
              </button>
            );
          })}
        </div>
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
  const toDate = targetMonth ? monthsBetween(now, targetMonth) : 0;
  const needed = toDate > 0 ? requiredMonthly(input.current, targetValue, toDate, rate, input.schedule, now) : Infinity;
  const ideas = [
    ...(Number.isFinite(needed) && needed > 0 ? [{ key: "date" as const, value: cents(needed), icon: "Target", color: look.color }] : []),
    ...(superfluous > 0 ? [{ key: "cut" as const, value: round2(base.monthly + superfluous), icon: "Scissors", color: "#f2605f" }] : []),
    ...(growth && growth > 0 ? [{ key: "growth" as const, value: Math.round(growth), icon: "TrendingUp", color: "#36c47c" }] : []),
  ];
  const monthlyMax = niceMax(Math.max(base.monthly * 3, (base.requiredMonthly ?? 0) * 1.5, (Number.isFinite(needed) ? needed : 0) * 1.2, 500), 100);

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
        <Slider label={t("goals.sim.monthly")} value={monthlyValue} min={0} max={monthlyMax} step={10} onChange={(v) => setMonthly(String(v))} prefix={f.currencySymbol} />
        <p className={cn("min-h-5 text-[12.5px] leading-5", left !== null && left < 0 ? "text-warn" : "text-ink-3")}>
          {left === null ? t("goals.sim.noSavings") : left >= 0 ? t("goals.sim.free", { amount: f.amount(left) }) : t("goals.sim.over", { amount: f.amount(-left) })}
        </p>
      </div>,
      <div key="deposit">
        <Slider label={t("goals.sim.deposit")} value={deposit} min={0} max={niceMax(Math.max(targetValue - current, 1000), 100)} step={100} onChange={setDeposit} prefix={f.currencySymbol} />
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
              note={`${f.amount(x.value)} · ${eta ? ym(eta) : t("goals.f.noDate")}`}
              tone={targetMonth && eta ? (eta <= targetMonth ? "good" : "warn") : undefined}
              onClick={() => setMonthly(String(x.value))}
            />
          );
        })}
      </TileRow>
    ),
  };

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
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && !saving && onClose()}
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
      className={cn("sm:bg-bg", wide ? "max-w-[1080px]" : "sm:max-w-xl")}
      footer={
        !wide && (
          <div className="flex items-center gap-2">
            {goal && (
              <Button variant="danger" size="icon" onClick={remove} aria-label={t("common.delete")} className="h-12 w-12">
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
            <SaveButton saving={saving} disabled={saving} onClick={() => onSave()} className="flex-1" />
          </div>
        )
      }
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
          words={wide ? undefined : nameField()}
          row={keptIn || undefined}
          extras={extras}
          details={details}
          path={path}
          simulate={simulation}
          actions={
            <div className="text-center">
              <SaveButton saving={saving} disabled={saving} onClick={() => onSave()} className="w-full rounded-[15px]" />
              {goal && (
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

/** From a month: picking it opens the months */
function MonthTile({ on, phone, month, min, onPick, onOpen }: { on: boolean; phone: boolean; month: string; min: string; onPick: (month: string) => void; onOpen: () => void }) {
  const { t, f } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Panel
      phone={phone}
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) onOpen();
      }}
      title={t("goals.f.startMonth")}
      className="w-72"
      trigger={<Tile role="radio" aria-checked={on} on={on} icon="CalendarDays" color={GOLD} title={t("goals.f.inMonth")} note={month ? f.monthLong(month) : t("month.pick")} />}
    >
      <MonthPick
        value={month}
        min={min}
        onPick={(m) => {
          onPick(m);
          setOpen(false);
        }}
      />
    </Panel>
  );
}

/** Today, the first contribution and the goal reached, on one line: nothing goes in along its dashed part */
function StartLine({ now, start, end, color }: { now: string; start: string | null; end: string | null; color: string }) {
  const { t, f } = useI18n();
  if (!start || start <= now) return null;
  const ym = (m: string) => `${f.monthShort(m)} ${m.slice(0, 4)}`;
  const total = end ? monthsBetween(now, end) : 0;
  // in proportion, with room on both sides for its label
  const at = total > 0 ? Math.max(20, Math.min(80, (monthsBetween(now, start) / total) * 100)) : 50;
  return (
    <div className="mt-4 text-xs text-ink-3">
      {/* over the line: under it, it would run into today */}
      <p className="relative mb-1.5 h-4">
        <span className="absolute -translate-x-1/2 whitespace-nowrap font-medium text-ink" style={{ left: `${at}%` }}>
          {t("goals.f.firstIn", { month: ym(start) })}
        </span>
      </p>
      <div aria-hidden className="relative h-3">
        <span className="absolute left-1 top-[5px] border-t-2 border-dashed border-white/25" style={{ width: `calc(${at}% - 4px)` }} />
        <span className="absolute right-1 top-[5px] h-0.5 rounded-full" style={{ left: `${at}%`, background: color }} />
        <span className="absolute left-0 top-[1.5px] h-[9px] w-[9px] rounded-full border-2 border-white/50 bg-ticket" />
        <span className="absolute top-0 h-3 w-3 -translate-x-1/2 rounded-full ring-4 ring-ticket" style={{ left: `${at}%`, background: color }} />
        <span className="absolute right-0 top-[1.5px] h-[9px] w-[9px] rounded-full" style={{ background: color }} />
      </div>
      <div className="mt-1.5 flex justify-between">
        <span>{t("common.today")}</span>
        <span>{end ? t("goals.f.reachedIn", { month: ym(end) }) : t("goals.f.noDate")}</span>
      </div>
    </div>
  );
}

/** What goes in, what it earns and what's there at the end of each year */
function byYear(p: GoalPlan, c: Course, now: string): { year: string; put: number; grew: number; end: number }[] {
  const out: { year: string; put: number; grew: number; end: number }[] = [];
  c.values.forEach((v, k) => {
    if (!k) return;
    const month = addMonths(now, k);
    const s = p.schedule;
    const put = !s || (s.start !== null && month >= s.start && !s.paused.includes(Number(month.slice(5, 7)))) ? p.monthly : 0;
    let row = out.at(-1);
    if (row?.year !== month.slice(0, 4)) out.push((row = { year: month.slice(0, 4), put: 0, grew: 0, end: 0 }));
    row!.put = round2(row!.put + put);
    row!.grew = round2(row!.grew + v - c.values[k - 1] - put);
    row!.end = v;
  });
  return out;
}

/** A month, or none */
function MonthPick({ value, min, clear, onPick }: { value: string; min: string; /** what picking none is called, when it can be */ clear?: string; onPick: (month: string) => void }) {
  const [year, setYear] = useState(() => Number((value || min).slice(0, 4)));
  return (
    <div>
      <MonthGrid year={year} onYear={setYear} value={value} min={min} onPick={onPick} />
      {clear && value && (
        <button type="button" onClick={() => onPick("")} className="mt-3 h-9 w-full rounded-xl border border-line-strong text-[13px] text-ink-2 transition-colors hover:bg-white/5 hover:text-ink">
          {clear}
        </button>
      )}
    </div>
  );
}
