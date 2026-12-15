import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One fact on its own line: what it is, a short note under it, and the amount. For cards that would otherwise explain themselves in a paragraph. */
export function FactLine({ icon, label, note, value, valueClassName, className }: { icon: ReactNode; label: ReactNode; note?: ReactNode; value: ReactNode; valueClassName?: string; className?: string }) {
  return (
    <li className={cn("flex items-center gap-3 py-2.5", className)}>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] text-ink">{label}</span>
        {note && <span className="mt-0.5 block text-xs text-ink-3">{note}</span>}
      </span>
      <span className={cn("tabular shrink-0 text-[13px] font-medium text-ink", valueClassName)}>{value}</span>
    </li>
  );
}

const TONES = {
  neutral: "border-line bg-white/5 text-ink-2",
  good: "border-good/25 bg-good-soft text-good",
  extra: "border-extra/25 bg-extra-soft text-extra",
  warn: "border-warn/25 bg-warn-soft text-warn",
  bad: "border-bad/25 bg-bad-soft text-bad",
  gold: "border-gold/25 bg-gold-soft text-gold",
};

/** A fact's icon, boxed like a small CategoryIcon */
export function FactIcon({ tone = "neutral", style, children }: { tone?: keyof typeof TONES; style?: React.CSSProperties; children: ReactNode }) {
  return (
    <span aria-hidden className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-lg border [&>svg]:h-3.5 [&>svg]:w-3.5", TONES[tone])} style={style}>
      {children}
    </span>
  );
}
