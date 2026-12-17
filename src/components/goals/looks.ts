import { GOAL_ICONS } from "@/lib/defaults";

export type GoalIcon = (typeof GOAL_ICONS)[number];

/** What a goal can be for, the usual ones first: its icon, and the colour that comes with it */
export const GOAL_LOOKS: [GoalIcon, string][] = [
  ["Car", "#9085e9"],
  ["Home", "#3987e5"],
  ["Plane", "#d55181"],
  ["ShieldCheck", "#199e70"],
  ["GraduationCap", "#8fa12a"],
  ["Baby", "#e0707a"],
  ["Gem", "#b565c9"],
  ["Sofa", "#c98500"],
  ["Hammer", "#a8744f"],
  ["Laptop", "#2aa3c7"],
  ["Bike", "#d95926"],
  ["Gift", "#6f7fe0"],
  ["PiggyBank", "#d55181"],
  ["KeyRound", "#c98500"],
  ["Motorbike", "#d95926"],
  ["Palmtree", "#199e70"],
  ["Luggage", "#a8744f"],
  ["Mountain", "#3987e5"],
  ["Tent", "#8fa12a"],
  ["Caravan", "#c98500"],
  ["Ship", "#2aa3c7"],
  ["Umbrella", "#6f7fe0"],
  ["Briefcase", "#a8744f"],
  ["Heart", "#e0707a"],
  ["Watch", "#c98500"],
  ["Smartphone", "#9085e9"],
  ["Camera", "#3987e5"],
  ["Gamepad2", "#b565c9"],
  ["Ticket", "#d55181"],
  ["Dog", "#a8744f"],
  ["Rocket", "#6f7fe0"],
  ["Target", "#8d8b94"],
];
