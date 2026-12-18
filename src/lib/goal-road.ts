/**
 * The road on the Goals page: every goal under way on one line of time, from this month to the end
 * of the year of the furthest date. A lane starts dashed while nothing goes in (this month skipped,
 * waiting for another goal, or a later start), runs solid until the goal is reached, and a flag marks
 * the date it's wanted by. Pure, so it can be unit-tested; drawn by `components/goals/road.tsx`.
 */
import { contributes, MAX_MONTHS, monthsBetween, type GoalPlan } from "./goals";
import type { Goal } from "./types";
import { addMonths, monthOf } from "./utils";

export interface RoadLane {
  id: string;
  /** months from now of the first contribution; null = none ahead (paused, or waiting for a goal that won't be reached) */
  start: number | null;
  /** why nothing goes in before `start` */
  hold: "skip" | "wait" | "later" | "paused" | null;
  /** months from now the goal is reached; null = not at this pace */
  eta: number | null;
  /** months from now of the date it's wanted by (0 when that's already past); null = no date */
  deadline: number | null;
}

export interface Road {
  /** months the road covers from this month: to the end of the year of the furthest date, two years at least */
  span: number;
  lanes: RoadLane[];
  /** January of each year on the road, as months from now */
  years: { at: number; year: string }[];
}

/** Where `months` from now sits along the road, 0–1. Nearer months take more room (the square root of the time), so a goal due next summer doesn't sit on top of today when another one is ten years away. */
export function roadX(months: number, span: number): number {
  if (span <= 0) return 0;
  return Math.sqrt(Math.min(Math.max(months, 0), span) / span);
}

export function buildRoad(goals: { goal: Goal; plan: GoalPlan }[], nowMonth: string): Road {
  const lanes = goals.map(({ goal, plan }): RoadLane => {
    const deadline = goal.targetDate ? Math.max(0, monthsBetween(nowMonth, monthOf(goal.targetDate))) : null;
    if (goal.status === "paused") return { id: goal.id, start: null, hold: "paused", eta: null, deadline };
    const s = plan.schedule;
    let start: number | null = 0;
    if (s) {
      start = null;
      // no further than the goal's own arrival: a goal reached before a skipped month never needs it
      const until = Math.min(plan.months ?? MAX_MONTHS, MAX_MONTHS);
      for (let k = 0; k <= until; k++) {
        if (contributes(s, addMonths(nowMonth, k))) {
          start = k;
          break;
        }
      }
    }
    const hold = start === 0 ? null : s && s.start !== null && s.start <= nowMonth ? "skip" : goal.afterGoalId ? "wait" : "later";
    return { id: goal.id, start, hold, eta: plan.months, deadline };
  });
  const furthest = Math.min(Math.max(24, ...lanes.flatMap((l) => [l.eta ?? 0, l.deadline ?? 0, l.start ?? 0])), MAX_MONTHS);
  // to December of that year
  const endYear = Number(addMonths(nowMonth, furthest).slice(0, 4));
  const span = monthsBetween(nowMonth, `${endYear}-12`);
  const years: Road["years"] = [];
  for (let y = Number(nowMonth.slice(0, 4)) + 1; y <= endYear; y++) years.push({ at: monthsBetween(nowMonth, `${y}-01`), year: String(y) });
  return { span, lanes, years };
}

/** The years to label, left to right, each at least `gap` (0–1 of the road) from the one before and from today. The last year is always labelled, in place of a neighbour too close to it. */
export function spacedYears(road: Road, gap: number): Road["years"] {
  const x = (y: Road["years"][number]) => roadX(y.at, road.span);
  const out: Road["years"] = [];
  for (const y of road.years) if (x(y) - (out.length ? x(out[out.length - 1]) : 0) >= gap) out.push(y);
  const end = road.years[road.years.length - 1];
  if (end && out[out.length - 1] !== end) {
    while (out.length && x(end) - x(out[out.length - 1]) < gap) out.pop();
    if (x(end) >= gap) out.push(end);
  }
  return out;
}
