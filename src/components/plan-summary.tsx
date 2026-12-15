"use client";

import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AnimatedNumber, fitFont } from "./ui/misc";

// Plan vs. actual (Budget) and Monthly plan (Goals) read the same way: what's left over the bar, the plan across from it.

/** What's left as the one big number, and the plan it's measured against, at the two ends of the bar under them. */
export function PlanHeadline({ label, value, bad, side }: { label: string; value: number; bad?: boolean; side?: { label: string; value: number } | null }) {
  const { f } = useI18n();
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="@container min-w-0 flex-1">
        <p className="text-sm font-medium text-ink-2">{label}</p>
        <AnimatedNumber
          smallCents
          value={value}
          format={f.amount}
          style={{ fontSize: fitFont(f.amount(value), "1.875rem") }}
          className={cn("mt-0.5 block whitespace-nowrap font-semibold leading-tight tracking-tight", bad ? "text-bad" : "text-ink")}
        />
      </div>
      {side && (
        <div className="shrink-0 pb-1 text-right">
          <p className="text-xs text-ink-3">{side.label}</p>
          <p className="tabular mt-0.5 text-base font-medium text-ink-2">{f.amount(side.value)}</p>
        </div>
      )}
    </div>
  );
}

/** A named mark on a bar, `at` percent along. Its name hangs under the bar: leave room for it (mb-7). */
export function BarMark({ at, label, title, className }: { at: number; label: string; title?: string; className?: string }) {
  return (
    <span title={title} className={cn("absolute -bottom-1 -top-1 w-0.5 -translate-x-1/2 rounded-full bg-ink/80", className)} style={{ left: `${at}%` }}>
      {/* kept inside the card when the mark is near an end */}
      <span className={cn("absolute top-full mt-0.5 whitespace-nowrap text-[11px] leading-4 text-ink-3", at < 15 ? "left-0" : at > 85 ? "right-0" : "left-1/2 -translate-x-1/2")}>{label}</span>
    </span>
  );
}
