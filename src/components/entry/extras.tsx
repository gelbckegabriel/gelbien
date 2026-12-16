"use client";

import { Check, Plus } from "lucide-react";
import { useRef } from "react";
import { cn } from "@/lib/utils";
import { Collapse } from "../ui/collapse";

export interface Extra {
  key: string;
  label: string;
  /** what it means, pointing at it */
  hint?: string;
  icon: React.ReactNode;
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
}

/**
 * What an entry can also have (a note, a split, a refund…): nothing until it's wanted, then gold, with its
 * details opening on the ticket (`Detail`). Rows on the ticket's stub, a grid of icons on phones.
 */
export function Extras({ wide, items }: { wide?: boolean; items: Extra[] }) {
  return (
    <div className={wide ? undefined : "grid grid-cols-4 gap-y-3.5"}>
      {items.map((x) => (
        <button
          key={x.key}
          type="button"
          aria-pressed={x.on}
          title={x.hint}
          disabled={x.disabled}
          onClick={x.onToggle}
          className={cn(
            "group/extra outline-none transition-[color,background-color,scale] duration-200 focus-visible:ring-2 focus-visible:ring-gold/60 disabled:opacity-35",
            x.on ? "text-gold-bright" : "text-ink-2 enabled:hover:text-ink",
            wide
              ? "flex h-9 w-full items-center short:h-8 gap-3 rounded-[10px] px-2.5 text-left text-sm enabled:hover:bg-white/5 [&_svg]:h-[18px] [&_svg]:w-[18px]"
              : "grid content-start justify-items-center gap-1.5 rounded-xl py-1 text-[11.5px] leading-tight tracking-tight active:scale-95 [&_svg]:h-5 [&_svg]:w-5",
          )}
        >
          <span className="shrink-0">{x.icon}</span>
          <span className={cn(wide ? "min-w-0 flex-1 truncate" : "-mx-1 justify-self-stretch text-center max-[389px]:text-[11px]")}>{x.label}</span>
          {wide && (
            <span aria-hidden className={cn("grid shrink-0 [&_svg]:h-[15px]! [&_svg]:w-[15px]! [&>svg]:col-start-1 [&>svg]:row-start-1 [&>svg]:transition-[opacity,rotate,scale] [&>svg]:duration-300", !x.on && "text-ink-3/70")}>
              <Plus className={cn(x.on && "rotate-90 opacity-0")} />
              <Check strokeWidth={2.6} className={cn(!x.on && "scale-50 opacity-0")} />
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/** An extra's details: a ruled row added to the ticket while it's on. */
export function Detail({ wide, show, title, onItsOwn, children }: { wide?: boolean; show: boolean; title?: React.ReactNode; /** it opens by itself, not from a switch: the form stays where it is */ onItsOwn?: boolean; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <div ref={box} className="scroll-mb-4">
      {/* switched on, it may open past the end of the screen */}
      <Collapse show={show} onOpened={() => !onItsOwn && box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })}>
        <div className={cn("border-t border-white/[0.12]", wide ? "px-[34px] pb-5 pt-4" : "px-[18px] pb-4 pt-3.5")}>
          {title && <div className="mb-2 text-[13px] font-medium text-ink-2">{title}</div>}
          {children}
        </div>
      </Collapse>
    </div>
  );
}
