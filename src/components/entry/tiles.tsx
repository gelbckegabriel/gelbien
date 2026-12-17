"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "../icons";

/**
 * One of a few things to pick, with what it means under its name: an account and its balance, a goal and
 * when it's reached, an amount and what it gets you. Anything else goes to the button.
 */
export function Tile({
  on,
  icon,
  color,
  title,
  note,
  tone,
  beside,
  className,
  ...props
}: {
  on: boolean;
  /** by the name ICONS knows it by */
  icon: string;
  color: string;
  title: React.ReactNode;
  note?: React.ReactNode;
  tone?: "good" | "warn";
  /** a short note (a balance) at the end of the line rather than under the title */
  beside?: boolean;
} & React.ComponentProps<"button">) {
  const said = note && <span className={cn("block truncate text-xs leading-4 tabular-nums", tone === "good" ? "text-good" : tone === "warn" ? "text-warn" : "text-ink-3")}>{note}</span>;
  return (
    <button
      type="button"
      title={typeof title === "string" ? title : undefined}
      className={cn(
        "group/tile flex min-w-0 items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-left outline-none transition-[background-color,box-shadow,scale] duration-200 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-gold/60 disabled:pointer-events-none disabled:opacity-45",
        on ? "bg-gold/10 shadow-[inset_0_0_0_1px_#d9b45f80]" : "bg-white/[0.04] hover:bg-white/[0.08]",
        className,
      )}
      {...props}
    >
      <CategoryIcon icon={icon} color={color} size="sm" />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[13px] font-medium leading-[18px]", on ? "text-gold-bright" : "text-ink")}>{title}</span>
        {!beside && said}
      </span>
      {beside && said}
      {/* a place kept for it, so nothing moves as it's picked */}
      <Check aria-hidden strokeWidth={2.6} className={cn("h-3.5 w-3.5 shrink-0 text-gold-bright transition-[opacity,scale] duration-200", !on && "scale-50 opacity-0")} />
    </button>
  );
}

/** As many to a line as fit without cutting an amount: three in a full-width window */
export const TILES = "grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]";

/** What the tiles are about, and the tiles: a few to a line beside it on larger screens, a list under it on narrower ones (an amount is never cut to fit) */
export function TileRow({ wide, label, children, foot }: { wide: boolean; label: string; children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className={cn(wide && "flex gap-4")}>
      <p className={cn("shrink-0 text-[13px] text-ink-3", wide ? "w-14 pt-[15px] leading-4" : "mb-2")}>{label}</p>
      <div className="min-w-0 flex-1">
        <div className={cn("grid gap-2", wide && TILES)}>{children}</div>
        {foot && <p className="mt-2 text-xs leading-relaxed text-ink-3">{foot}</p>}
      </div>
    </div>
  );
}
