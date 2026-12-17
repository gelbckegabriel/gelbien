import type { Goal } from "@/lib/types";
import { currentMonth } from "@/lib/utils";

export type ScheduleValue = Pick<Goal, "startMonth" | "afterGoalId" | "pausedMonths">;
export type StartMode = "now" | "month" | "after";

/** The schedule part of a goal form; the start mode is its own field so switching back and forth keeps the choices. */
export interface ScheduleDraft extends ScheduleValue {
  mode: StartMode;
}

export function scheduleDraft(goal: ScheduleValue | null, now = currentMonth()): ScheduleDraft {
  const afterGoalId = goal?.afterGoalId ?? "";
  // a start month that has come is the same as starting now
  const startMonth = goal?.startMonth && goal.startMonth > now ? goal.startMonth : "";
  return { mode: afterGoalId ? "after" : startMonth ? "month" : "now", startMonth, afterGoalId, pausedMonths: goal?.pausedMonths ?? [] };
}

/** The draft as it's stored on the goal */
export function scheduleValue(d: ScheduleDraft): ScheduleValue {
  return {
    startMonth: d.mode === "month" ? d.startMonth : "",
    afterGoalId: d.mode === "after" ? d.afterGoalId : "",
    pausedMonths: [...d.pausedMonths].sort((a, b) => a - b),
  };
}
