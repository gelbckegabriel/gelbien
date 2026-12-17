import { Banknote, Car, CircleEllipsis, GraduationCap, Home, KeyRound, type LucideIcon } from "lucide-react";
import type { TFn } from "@/lib/i18n";
import type { PlanKind } from "@/lib/types";

/** How each kind of commitment looks: its icon (by the name ICONS knows it by too) and colour */
export const PLAN_LOOK: Record<PlanKind, { icon: LucideIcon; name: string; color: string }> = {
  installments: { icon: Banknote, name: "Banknote", color: "#d9b45f" },
  mortgage: { icon: Home, name: "Home", color: "#3987e5" },
  carLoan: { icon: Car, name: "Car", color: "#9085e9" },
  personalLoan: { icon: Banknote, name: "Banknote", color: "#199e70" },
  studentLoan: { icon: GraduationCap, name: "GraduationCap", color: "#8fa12a" },
  lease: { icon: KeyRound, name: "KeyRound", color: "#c98500" },
  other: { icon: CircleEllipsis, name: "CircleEllipsis", color: "#8d8b94" },
};

/** quick picks for the term, in months */
export const TERMS: Partial<Record<PlanKind, number[]>> = {
  mortgage: [180, 240, 300, 360],
  carLoan: [36, 48, 60, 72],
  personalLoan: [12, 24, 36, 60],
  studentLoan: [60, 120, 180],
  lease: [24, 36, 48],
  other: [12, 24, 36],
};
/** down payment quick picks, as a share of the price */
export const DOWN: Partial<Record<PlanKind, number[]>> = { mortgage: [0.05, 0.1, 0.2], carLoan: [0.1, 0.2], lease: [0.1], other: [0.1, 0.2] };
/** what a loan is usually for: the category with this icon */
export const CATEGORY_ICON: Partial<Record<PlanKind, string[]>> = { mortgage: ["Home"], carLoan: ["Bus", "Car"], lease: ["Bus", "Car"], studentLoan: ["GraduationCap", "BookOpen"] };
/** kinds that hold what's borrowed against something owned (an asset worth the price) */
export const OWNED: PlanKind[] = ["mortgage", "carLoan"];
export const NO_DOWN: PlanKind[] = ["personalLoan", "studentLoan"];

/** "25 years", "1 year 6 months", "18 months" */
export function termText(t: TFn, months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const years = t(y === 1 ? "plans.year" : "plans.years", { n: y });
  const rest = t(m === 1 ? "plans.month" : "plans.months", { n: m });
  return !y ? rest : !m ? years : t("plans.yearsMonths", { years, months: rest });
}
