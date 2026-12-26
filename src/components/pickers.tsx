"use client";

import { paymentLook } from "@/lib/defaults";
import type { PaymentStyle } from "@/lib/types";
import { CategoryIcon } from "./icons";

/** A payment method's icon: the look picked on the Categories page, or the built-in one. */
export function PaymentIcon({ name, styles, size = "sm", className }: { name: string; styles: Record<string, PaymentStyle>; size?: "sm" | "md" | "lg"; className?: string }) {
  const look = paymentLook(name, styles);
  return <CategoryIcon icon={look.icon} color={look.color} size={size} className={className} />;
}
