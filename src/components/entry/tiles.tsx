"use client";

import { Check, Package } from "lucide-react";
import { cn } from "@/lib/utils";
import { CategoryIcon, ICONS } from "../icons";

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
} & React.ComponentProps<"button">) {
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
        {note && <span className={cn("block truncate text-xs leading-4 tabular-nums", tone === "good" ? "text-good" : tone === "warn" ? "text-warn" : "text-ink-3")}>{note}</span>}
      </span>
      {/* a place kept for it, so nothing moves as it's picked */}
      <Check aria-hidden strokeWidth={2.6} className={cn("h-3.5 w-3.5 shrink-0 text-gold-bright transition-[opacity,scale] duration-200", !on && "scale-50 opacity-0")} />
    </button>
  );
}

/** One that can't be picked because something else has it: only an outline, with whose it is under its name */
export function TakenTile({ icon, color, title, by, hint }: { icon: string; color: string; title: string; by: { icon: string; color: string; name: string }; /** said in full, pointing at it */ hint: string }) {
  const By = ICONS[by.icon] ?? Package;
  return (
    <div title={hint} className="flex min-w-0 items-center gap-2.5 rounded-[14px] border border-dashed border-white/[0.13] px-[9px] py-[7px]">
      <CategoryIcon icon={icon} color={color} size="sm" className="opacity-50" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium leading-[18px] text-ink-3">{title}</span>
        <span className="flex items-center gap-1 text-xs leading-4 text-ink-3">
          <By aria-hidden className="h-3 w-3 shrink-0" style={{ color: by.color }} />
          <span className="truncate">{by.name}</span>
        </span>
        <span className="sr-only">{hint}</span>
      </span>
    </div>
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
