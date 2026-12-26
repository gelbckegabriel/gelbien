"use client";

import { paymentLook } from "@/lib/defaults";
import type { TFn } from "@/lib/i18n";
import { PRIORITIES, type Priority, type PaymentStyle, type Settings } from "@/lib/types";
import { PRIORITY_COLORS } from "./charts/kit";
import { CategoryIcon } from "./icons";
import { ColorDot } from "./ui/misc";
import type { Option } from "./ui/select";

/** A payment method's icon: the look picked on the Categories page, or the built-in one. */
export function PaymentIcon({ name, styles, size = "sm", className }: { name: string; styles: Record<string, PaymentStyle>; size?: "sm" | "md" | "lg"; className?: string }) {
  const look = paymentLook(name, styles);
  return <CategoryIcon icon={look.icon} color={look.color} size={size} className={className} />;
}

/** The payment methods to pick from on a ticket. `current` is among them even if it isn't one of the user's anymore. */
export function paymentOptions({ paymentMethods, paymentStyles }: Settings, current: string, wide: boolean): Option[] {
  return [...new Set([...paymentMethods, current].filter(Boolean))].map((m) => ({
    value: m,
    label: m,
    icon: <PaymentIcon name={m} styles={paymentStyles} />,
    // smaller in a phone's narrow cell
    fieldIcon: wide ? undefined : <PaymentIcon name={m} styles={paymentStyles} className="h-[18px] w-[18px] rounded-md [&_svg]:h-2.5 [&_svg]:w-2.5" />,
  }));
}

/** Priorities that differ, in one field: their dots, one over the other */
export const PriorityDots = ({ priorities }: { priorities: Priority[] }) => (
  <span aria-hidden className="flex shrink-0 -space-x-[3px]">
    {priorities.map((p) => (
      <ColorDot key={p} color={PRIORITY_COLORS[p]} className="h-[9px] w-[9px]" />
    ))}
  </span>
);

export const priorityOptions = (t: TFn): Option[] => PRIORITIES.map((p) => ({ value: p, label: t(`priority.${p}`), icon: <ColorDot color={PRIORITY_COLORS[p]} className="h-2 w-2" /> }));
