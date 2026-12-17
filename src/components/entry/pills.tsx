"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { RichSelect, type RichOption } from "../ui/form";
import { Panel } from "./panel";

/**
 * Small things picked right where they're read: "every month" beside the amount, "Housing" beside the name,
 * "in Jan 2029" in a sentence. `size`: beside the big number, beside a title, as words in a line, or as a title itself.
 */
export type PillSize = "lg" | "sm" | "text" | "label";

const look: Record<PillSize, string> = {
  lg: "h-9 gap-1.5 rounded-full bg-white/[0.07] pl-3.5 pr-3 text-[15px] font-medium text-ink hover:bg-white/[0.12]",
  sm: "h-7 gap-1 rounded-full bg-white/[0.07] pl-3 pr-2.5 text-[13px] text-ink-2 hover:bg-white/[0.12]",
  text: "-my-1 h-8 gap-0.5 rounded-md text-ink underline decoration-white/25 decoration-dotted underline-offset-4 hover:decoration-white/60",
  label: "h-6 max-w-none gap-1 rounded-md text-inherit hover:text-ink",
};
const base = "inline-flex max-w-full shrink-0 items-center whitespace-nowrap outline-none transition-[background-color,text-decoration-color,scale] duration-200 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-gold/60";

/** One of a short list */
export function PillSelect({ size = "lg", value, onChange, options, label, className }: { size?: PillSize; value: string; onChange: (value: string) => void; options: RichOption[]; label: string; className?: string }) {
  return <RichSelect value={value} onChange={onChange} options={options} placeholder={label} aria-label={label} className={cn(base, look[size], className)} cell={{ title: null, className: cn("gap-[inherit] text-inherit", size === "text" && "gap-0.5"), chevron: true }} />;
}

/** Something that needs room to be picked from: a calendar, all the categories */
export function PillPanel({
  size = "lg",
  phone,
  label,
  shown,
  align,
  panelClass,
  className,
  children,
}: {
  size?: PillSize;
  phone: boolean;
  label: string;
  shown: React.ReactNode;
  align?: "start" | "center" | "end";
  panelClass?: string;
  className?: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Panel
      phone={phone}
      open={open}
      onOpenChange={setOpen}
      title={label}
      align={align}
      className={panelClass}
      trigger={
        <button type="button" className={cn(base, look[size], className)}>
          <span className="min-w-0 truncate">{shown}</span>
          <ChevronDown className="h-[1em] w-[1em] shrink-0 text-ink-3" />
        </button>
      }
    >
      {children(() => setOpen(false))}
    </Panel>
  );
}
