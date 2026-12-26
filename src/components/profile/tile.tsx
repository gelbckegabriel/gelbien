"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Every setting and action on the Profile page is a tile: a round icon, what it is, and its value or what it does. */
export const TILE = "relative min-w-0 overflow-hidden rounded-[18px] border border-line bg-surface text-left transition-[background-color,border-color,scale] duration-200";
/** one that can be pressed */
export const PRESS =
  "cursor-pointer outline-none hover:border-line-strong hover:bg-surface-2 active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-gold/60 data-[state=open]:border-gold/50 data-[state=open]:bg-surface-2";
/** its icon, then its words, on one line */
export const LINE = "flex h-[74px] items-center gap-3.5 px-4";

export function Round({ icon: Icon, className, style }: { icon: LucideIcon; className?: string; style?: React.CSSProperties }) {
  return (
    <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line-strong bg-surface-2 text-ink-2", className)} style={style}>
      <Icon aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.9} />
    </span>
  );
}

const GREEN = {
  background: "radial-gradient(120% 130% at 100% 0, color-mix(in srgb, var(--color-good) 34%, #131316), color-mix(in srgb, var(--color-good) 11%, #131316) 62%)",
  borderColor: "color-mix(in srgb, var(--color-good) 34%, transparent)",
};

/** Something to do with the data. Phones: the icon over the words, two to a line. `href` opens it in a new tab. */
export function ActionTile({
  icon,
  title,
  note,
  held,
  green,
  corner: Corner,
  busy,
  href,
  ...props
}: {
  icon: LucideIcon;
  title: string;
  note?: React.ReactNode;
  /** the note asks for attention */ held?: boolean;
  green?: boolean;
  corner?: LucideIcon;
  busy?: boolean;
  href?: string;
} & Omit<React.ComponentProps<"button">, "title">) {
  const className = cn(
    TILE,
    PRESS,
    "flex min-h-[116px] w-full flex-col items-start justify-between gap-3 p-3.5 disabled:pointer-events-none disabled:opacity-60 sm:min-h-[74px] sm:flex-row sm:items-center sm:justify-start sm:gap-3.5 sm:px-4 sm:py-3",
  );
  const inside = (
    <>
      <Round icon={icon} className={cn("max-sm:h-9 max-sm:w-9", green && "border-good/40 bg-good/15 text-[#7fe0ae]", busy && "[&_svg]:animate-spin")} />
      <span className="w-full min-w-0 sm:flex-1">
        <span className="block text-sm font-medium leading-[18px] text-ink sm:text-[15px] sm:leading-5">{title}</span>
        {note && <span className={cn("mt-0.5 block text-xs leading-4 sm:text-[13px] sm:leading-[18px]", held ? "text-gold-bright" : green ? "text-[#a5d8bd]" : "text-ink-3")}>{note}</span>}
      </span>
      {Corner && <Corner aria-hidden className="h-4 w-4 shrink-0 text-ink-2 max-sm:absolute max-sm:right-3.5 max-sm:top-3.5" />}
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={className} style={green ? GREEN : undefined}>
      {inside}
    </a>
  ) : (
    <button type="button" className={className} style={green ? GREEN : undefined} {...props}>
      {inside}
    </button>
  );
}
