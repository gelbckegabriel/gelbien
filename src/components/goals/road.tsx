"use client";

import { BarChart3, Flag, Package, PiggyBank, Sparkles, Table2, TrendingUp } from "lucide-react";
import { motion } from "motion/react";
import type { CSSProperties, ReactNode } from "react";
import { buildRoad, roadX, spacedYears, type RoadLane } from "@/lib/goal-road";
import { savingsPlan, type GoalPlan } from "@/lib/goals";
import { useI18n, type Formatters } from "@/lib/i18n";
import { growX } from "@/lib/motion";
import type { Dataset, Goal } from "@/lib/types";
import { useView } from "@/lib/ui-store";
import { cn, currentMonth, round2 } from "@/lib/utils";
import { DataTable } from "../charts/kit";
import { CategoryIcon, ICONS } from "../icons";
import { GuardedLink } from "../shell/unsaved";
import { Card } from "../ui/card";
import { MoneyText } from "../ui/misc";
import { arrival } from "./goal-card";

type Item = { goal: Goal; plan: GoalPlan };

/** "Jul ’27" */
const shortMonth = (f: Formatters, month: string) => `${f.monthShort(month)} ’${month.slice(2, 4)}`;

/** A spot along the track, which keeps 14px clear at each end so the coins stay inside */
const at = (x: number): CSSProperties => ({ left: `calc(14px + (100% - 28px) * ${x})` });
const span = (a: number, b: number): CSSProperties => ({ ...at(a), width: `calc((100% - 28px) * ${Math.max(0, b - a)})` });

/**
 * The road: every goal under way on one line of time, when it gets there beside when it's wanted,
 * then what this month's savings do (into goals, free, saved lately). The lanes open their goal.
 */
export function RoadCard({ ds, goals, onOpen }: { ds: Dataset; goals: Item[]; onOpen: (goal: Goal) => void }) {
  const { t, f } = useI18n();
  const road = buildRoad(goals, currentMonth());
  const [view, setView] = useView("goals.road.table", "chart", ["chart", "table"] as const);
  const table = view === "table";
  const saved = round2(goals.reduce((a, g) => a + g.plan.current, 0));
  const target = round2(goals.reduce((a, g) => a + g.plan.target, 0));

  return (
    <Card className="border-gold/20 p-0" style={{ background: "radial-gradient(110% 130% at 0% 0%, #d9b45f1c, transparent 60%), linear-gradient(180deg, #16161a, var(--color-surface))" }}>
      <div className="px-4 pt-5 sm:px-6 sm:pt-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[13px] text-ink-2">{t("goals.road.saved")}</p>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <span className="tabular text-[38px] font-semibold leading-none tracking-[-0.035em] text-ink sm:text-[46px]">
                <MoneyText text={f.amount(saved)} />
              </span>
              <span className="text-sm text-ink-3">{t("goals.of", { target: f.amount(target) })}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-4">
            {!table && <Key />}
            <button
              onClick={() => setView(table ? "chart" : "table")}
              className="grid h-8 w-8 place-items-center rounded-lg text-ink-3 transition hover:bg-white/5 hover:text-ink"
              aria-label={table ? t("common.chartView") : t("common.tableView")}
              title={table ? t("common.chartView") : t("common.tableView")}
            >
              {table ? <BarChart3 className="h-4 w-4" /> : <Table2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {table ? (
          <div className="mt-5 overflow-x-auto pb-5">
            <DataTable
              headClass="bg-transparent"
              head={[t("goals.road.colGoal"), t("goals.road.colSaved"), t("goals.road.colArrives"), t("goals.road.colWanted"), t("goals.road.colMonthly")]}
              rows={goals.map(({ goal, plan }) => {
                const a = arrival(goal, plan, t, f);
                return [
                  goal.name,
                  `${f.amount(plan.current)} / ${f.amount(plan.target)}`,
                  goal.status === "paused" ? t("goals.status.paused") : `${a.date} · ${a.note}`,
                  goal.targetDate ? `${f.monthShort(goal.targetDate.slice(0, 7))} ${goal.targetDate.slice(0, 4)}` : "—",
                  f.amount(goal.monthlyContribution),
                ];
              })}
            />
          </div>
        ) : (
          <div className="mt-5 sm:mt-6">
            {goals.map((item, i) => (
              <Lane key={item.goal.id} item={item} lane={road.lanes[i]} span={road.span} index={i} goals={goals} onOpen={onOpen} />
            ))}
            <Axis road={road} />
          </div>
        )}
      </div>
      <PlanFacts ds={ds} />
    </Card>
  );
}

function Key() {
  const { t } = useI18n();
  return (
    <p className="hidden items-center gap-4 text-xs text-ink-3 md:flex">
      <span className="flex items-center gap-1.5">
        <i className="h-[5px] w-[18px] rounded-full bg-ink-2" />
        {t("goals.road.keySaving")}
      </span>
      <span className="flex items-center gap-1.5">
        <i className="w-[18px] border-t-2 border-dashed border-ink-3" />
        {t("goals.road.keyWaiting")}
      </span>
      <span className="flex items-center gap-1.5">
        <Flag className="h-3 w-3" aria-hidden />
        {t("goals.road.keyWanted")}
      </span>
    </p>
  );
}

/** The track and the two columns beside it, shared by the lanes and the years under them */
const ROW = "grid grid-cols-[minmax(0,1fr)_4.25rem] gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_8.5rem]";

function Lane({ item, lane, span: total, index, goals, onOpen }: { item: Item; lane: RoadLane; span: number; index: number; goals: Item[]; onOpen: (goal: Goal) => void }) {
  const { t, f } = useI18n();
  const { goal, plan } = item;
  const c = goal.color;
  const x = (m: number) => roadX(m, total);
  const paused = lane.hold === "paused";
  const late = lane.eta !== null && lane.deadline !== null && lane.eta > lane.deadline;
  // the solid part: from the first contribution to arrival (or to the date wanted, when it's late)
  const from = lane.start === null ? null : x(lane.start);
  const to = lane.eta === null ? 1 : late ? x(lane.deadline!) : x(lane.eta);
  const held = lane.start === null ? 1 : lane.start > 0 ? x(lane.start) : 0;
  const a = arrival(goal, plan, t, f);
  const Glyph = ICONS[goal.icon] ?? Package;
  const after = goal.afterGoalId ? goals.find((g) => g.goal.id === goal.afterGoalId)?.goal.name : undefined;
  const tag =
    lane.hold === "skip"
      ? t("goals.road.skips", { month: f.monthShort(currentMonth()) })
      : lane.hold === "wait" && after
        ? t("goals.road.after", { name: after })
        : lane.hold === "later" && lane.start !== null
          ? t("goals.road.from", { month: shortMonth(f, plan.schedule?.start ?? currentMonth()) })
          : null;

  return (
    <button
      onClick={() => onOpen(goal)}
      aria-label={`${goal.name}: ${paused ? t("goals.status.paused") : `${a.date}, ${a.note}`}`}
      className={cn(ROW, "group -mx-2 h-12 w-[calc(100%+1rem)] items-center rounded-xl px-2 text-left transition-colors hover:bg-white/[0.03] sm:h-[52px]", paused && "opacity-60")}
    >
      <span className="hidden min-w-0 items-center gap-3 sm:flex">
        <CategoryIcon icon={goal.icon} color={c} size="sm" />
        <span className="truncate text-[14.5px] text-ink">{goal.name}</span>
      </span>
      <span className="relative h-full" aria-hidden>
        <span className="absolute inset-x-[14px] top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-white/[0.06]" />
        {/* nothing going in yet: skipped, waiting, a later start, paused */}
        {held > 0 && <span className="absolute top-1/2 -translate-y-1/2 border-t-2 border-dashed" style={{ ...span(0, held), borderColor: paused ? "#85817a" : `${c}a6` }} />}
        {tag && (
          <span className="absolute top-[calc(50%-21px)] hidden whitespace-nowrap text-[11.5px] text-ink-3 sm:block" style={held < 0.2 ? at(0) : { ...at(held / 2), transform: "translateX(-50%)" }}>
            {tag}
          </span>
        )}
        {from !== null && to > from && (
          <motion.span
            className="absolute top-1/2 -mt-[3px] h-1.5 origin-left rounded-full"
            style={{ ...span(from, to), background: lane.eta === null ? `linear-gradient(90deg, ${c}, ${c}00)` : c, boxShadow: lane.eta === null ? undefined : `0 0 14px ${c}70` }}
            {...growX(0.15 + index * 0.06, 90, 20)}
          />
        )}
        {/* past the date wanted: amber stripes up to arrival */}
        {late && <span className="absolute top-1/2 -mt-[3px] h-1.5 rounded-r-full" style={{ ...span(x(lane.deadline!), x(lane.eta!)), background: "repeating-linear-gradient(135deg, #f2b233 0 3px, #f2b23340 3px 6px)" }} />}
        {/* early: dotted on to the date wanted */}
        {!late && lane.eta !== null && lane.deadline !== null && lane.deadline > lane.eta && <span className="absolute top-1/2 -translate-y-1/2 border-t-2 border-dotted border-good/70" style={span(x(lane.eta), x(lane.deadline))} />}
        {lane.deadline !== null && (
          <span className="absolute top-1/2 h-0 w-0" style={at(x(lane.deadline))}>
            <span className="absolute -left-px -top-2.5 h-5 w-0.5 rounded-full bg-ink-2" />
            <Flag className="absolute -top-[30px] left-0 h-3 w-3 text-ink-2" />
          </span>
        )}
        {lane.eta !== null && (
          <span
            className="absolute top-1/2 grid h-[30px] w-[30px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-[1.5px] shadow-[0_0_0_4px_var(--color-surface)] transition-transform group-hover:scale-110 sm:h-8 sm:w-8"
            style={{ ...at(x(lane.eta)), borderColor: c, color: c, background: `color-mix(in srgb, ${c} 22%, #131316)` }}
          >
            <Glyph className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2} />
          </span>
        )}
      </span>
      <span className="grid min-w-0 justify-items-start pl-1 leading-tight sm:pl-1.5">
        {paused ? (
          <b className="text-[13px] font-medium text-ink-3 sm:text-[14.5px]">{t("goals.status.paused")}</b>
        ) : (
          <>
            <b className={cn("tabular text-[13px] font-semibold sm:text-[14.5px] sm:text-ink", a.tone ?? "text-ink-2")}>
              <span className="sm:hidden">{plan.eta ? shortMonth(f, plan.eta) : "—"}</span>
              <span className="hidden sm:inline">{a.date}</span>
            </b>
            <span className={cn("hidden max-w-full truncate text-[12.5px] sm:block", a.tone ?? "text-ink-3")}>{a.note}</span>
          </>
        )}
      </span>
    </button>
  );
}

function Axis({ road }: { road: ReturnType<typeof buildRoad> }) {
  const { t } = useI18n();
  const tick = (x: number, label: ReactNode, className?: string) => (
    <span key={`${x}`} className={cn("absolute top-0 -translate-x-1/2 whitespace-nowrap text-[11.5px] text-ink-3", className)} style={at(x)}>
      {label}
    </span>
  );
  return (
    <div className={cn(ROW, "h-7")} aria-hidden>
      <span className="hidden sm:block" />
      <span className="relative">
        {tick(0, t("goals.road.today"), "font-medium text-ink-2")}
        {/* fewer years where the track is narrower: a year label needs about 40px */}
        <span className="hidden xl:contents">{spacedYears(road, 0.065).map((y) => tick(roadX(y.at, road.span), y.year))}</span>
        <span className="hidden sm:contents xl:hidden">{spacedYears(road, 0.13).map((y) => tick(roadX(y.at, road.span), y.year))}</span>
        <span className="contents sm:hidden">{spacedYears(road, 0.2).map((y) => tick(roadX(y.at, road.span), `’${y.year.slice(2)}`))}</span>
      </span>
      <span />
    </div>
  );
}

/** First names, then how many more: "Trip to Brazil, Home down payment +1" */
const names = (list: string[]) => `${list.slice(0, 2).join(", ")}${list.length > 2 ? ` +${list.length - 2}` : ""}`;

/** This month's savings against the goals: what goes in, what's left of the plan, what's been saved lately */
function PlanFacts({ ds }: { ds: Dataset }) {
  const { t, f } = useI18n();
  const { active, waiting, allocated, planned, actual, basis, free } = savingsPlan(ds);
  const short = free !== null && free < 0;
  const range = actual ? (actual.from === actual.to ? f.monthShort(actual.from) : `${f.monthShort(actual.from)} – ${f.monthShort(actual.to)}`) : "";
  const shortfall = planned && actual ? round2(planned.saved - actual.saved) : 0;
  return (
    <div className="mt-1 grid grid-cols-2 border-t border-line bg-black/20 sm:grid-cols-3 [&>*+*]:border-l [&>*+*]:border-line">
      <Fact
        icon={<PiggyBank />}
        tone="gold"
        label={t("goals.road.into")}
        value={<MoneyText text={f.amount(allocated)} />}
        note={waiting.length ? t("goals.road.nothingFor", { names: names(waiting.map((w) => w.goal.name)) }) : names(active.map((g) => g.name))}
      />
      <Fact
        icon={<Sparkles />}
        tone={short ? "bad" : "good"}
        label={t(short ? "goals.plan.shortBy" : "goals.plan.free")}
        value={
          basis === null || free === null ? (
            <GuardedLink href="/budget?side=plan" className="text-[15px] font-medium text-gold hover:underline">
              {t("goals.road.setPlan")} →
            </GuardedLink>
          ) : (
            <span className={short ? "text-bad" : "text-good"}>
              <MoneyText text={f.amount(Math.abs(free))} />
            </span>
          )
        }
        note={basis === null ? undefined : t(short ? "goals.road.shortNote" : planned ? "goals.road.ofPlanned" : "goals.road.ofUsual", { amount: f.amount(basis) })}
      />
      <Fact
        className="hidden sm:flex"
        icon={<TrendingUp />}
        label={t("goals.road.lately")}
        value={
          actual ? (
            <>
              <span className={actual.saved < 0 ? "text-bad" : shortfall > 0 ? "text-warn" : undefined}>
                <MoneyText text={f.amount(actual.saved)} />
              </span>
              <span className="text-[13px] font-normal text-ink-2"> {t("goals.road.aMonth")}</span>
            </>
          ) : (
            "—"
          )
        }
        note={
          !actual
            ? t("goals.road.noHistory")
            : actual.missingIncome
              ? t("goals.plan.someMissing", { range })
              : shortfall > 0
                ? t("goals.plan.belowPlan", { range, amount: f.amount(shortfall) })
                : t("goals.plan.average", { range })
        }
      />
    </div>
  );
}

const TONES = { gold: "border-gold/25 bg-gold/[0.07] text-gold", good: "border-good/25 bg-good/[0.07] text-good", bad: "border-bad/25 bg-bad/[0.07] text-bad", plain: "border-line-strong text-ink-2" };

function Fact({ icon, tone = "plain", label, value, note, className }: { icon: ReactNode; tone?: keyof typeof TONES; label: string; value: ReactNode; note?: string; className?: string }) {
  return (
    <div className={cn("flex min-w-0 gap-3 px-4 py-3.5 sm:px-5 sm:py-4", className)}>
      <span className={cn("hidden h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] border sm:grid [&>svg]:h-4 [&>svg]:w-4", TONES[tone])}>{icon}</span>
      <div className="min-w-0">
        <p className="truncate text-[12.5px] text-ink-2 sm:text-[13px]">{label}</p>
        <p className="tabular mt-0.5 whitespace-nowrap text-[17px] font-semibold tracking-tight text-ink sm:text-[19px]">{value}</p>
        {note && <p className="mt-0.5 hidden text-pretty text-[12.5px] leading-snug text-ink-3 sm:block">{note}</p>}
      </div>
    </div>
  );
}
