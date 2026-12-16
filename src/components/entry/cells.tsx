"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { addDays, cn, isValidISODate, todayISO } from "@/lib/utils";
import { Calendar } from "../ui/calendar";
import { RichSelect, type RichOption } from "../ui/form";
import { Panel } from "./panel";

/**
 * The ticket's fields. `wide` (larger screens) is a ruled cell: title over value, the whole cell is the
 * field. On phones the two things typed are lines to write on, and what's picked
 * sits in three even cells.
 */
const cell = "group/cell relative block w-full min-w-0 text-left outline-none transition-[background-color,box-shadow] duration-200 hover:bg-white/[0.035] focus-visible:bg-white/[0.05] focus-visible:shadow-[inset_0_-2px_0_var(--color-gold)] focus-within:shadow-[inset_0_-2px_0_var(--color-gold)] px-5 pb-[15px] pt-[17px] first:pl-[34px]";
const compact = "group/cell relative block w-full min-w-0 px-2 pb-2.5 pt-2 text-center outline-none transition-colors active:bg-white/[0.05] focus-visible:bg-white/[0.06]";

function CellTitle({ wide, hint, children }: { wide?: boolean; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className={cn("flex items-center gap-1.5 whitespace-nowrap text-ink-3", wide ? "mb-1.5 text-[13px] leading-[17px]" : "mb-1 justify-center text-xs")}>
      {children}
      {hint}
    </span>
  );
}

export function TextField({
  wide,
  title,
  hint,
  className,
  ...props
}: { wide?: boolean; title: string; /** a mark beside the title (read by AI, not sure) */ hint?: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  // 16px at least: iOS zooms the page into anything smaller
  const input = "w-full min-w-0 bg-transparent p-0 text-ink caret-gold outline-none placeholder:text-ink-3/60";
  if (wide)
    return (
      <label className={cn(cell, "cursor-text", className)}>
        <CellTitle wide hint={hint}>
          {title}
        </CellTitle>
        <input className={cn(input, "block h-7 text-[19px] font-medium tracking-tight")} autoComplete="off" {...props} />
      </label>
    );
  return (
    <label className={cn("flex h-[46px] cursor-text items-center gap-3 border-b border-white/[0.12] transition-colors focus-within:border-gold", className)}>
      <span className="flex min-w-12 shrink-0 items-center gap-1.5 text-[13px] text-ink-3">
        {title}
        {hint}
      </span>
      <input className={cn(input, "h-full flex-1 text-base")} autoComplete="off" enterKeyHint="next" {...props} />
    </label>
  );
}

/** "Today", "Sat, Dec 12", and a calendar to change it */
export function DateField({ wide, phone, title, hint, value, onChange, max }: { wide?: boolean; /** opens over the bottom of the screen */ phone: boolean; title: string; hint?: React.ReactNode; value: string; onChange: (value: string) => void; max: string }) {
  const { t, f } = useI18n();
  const [open, setOpen] = useState(false);
  const today = todayISO();
  const year = value.slice(0, 4) === today.slice(0, 4) ? "" : ` ${value.slice(0, 4)}`;
  const written = !isValidISODate(value) ? "—" : value === today ? t("common.today") : value === addDays(today, -1) ? t("common.yesterday") : `${wide ? f.day(value) : f.dateShort(value)}${year}`;
  return (
    <Panel
      phone={phone}
      open={open}
      onOpenChange={setOpen}
      title={title}
      className="w-[19rem]"
      trigger={
        <button type="button" className={wide ? cell : compact}>
          <CellTitle wide={wide} hint={hint}>
            {title}
          </CellTitle>
          <CellValue wide={wide}>{written}</CellValue>
        </button>
      }
    >
      <Calendar
        value={value}
        max={max}
        onPick={(date) => {
          onChange(date);
          setOpen(false);
        }}
      />
    </Panel>
  );
}

function CellValue({ wide, children }: { wide?: boolean; children: React.ReactNode }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2 text-ink", wide ? "h-7 text-[17px] font-medium tracking-tight" : "h-5 justify-center text-sm")}>
      <span className={cn("min-w-0 truncate", wide && "flex-1")}>{children}</span>
      {wide && <ChevronDown className="h-4 w-4 shrink-0 text-ink-3/70 transition-colors group-hover/cell:text-ink-2" />}
    </span>
  );
}

export function SelectField({ wide, title, hint, value, onChange, options }: { wide?: boolean; title: string; hint?: React.ReactNode; value: string; onChange: (value: string) => void; options: RichOption[] }) {
  return (
    <RichSelect
      value={value}
      onChange={onChange}
      options={options}
      placeholder={title}
      aria-label={title}
      className={wide ? cell : compact}
      cell={{
        title: (
          <CellTitle wide={wide} hint={hint}>
            {title}
          </CellTitle>
        ),
        className: wide ? "h-7 text-[17px] font-medium tracking-tight" : "h-5 justify-center gap-1.5 text-sm",
        chevron: !!wide,
      }}
    />
  );
}

/** Something the form says rather than asks */
export function NoteField({ wide, title, className, children }: { wide?: boolean; title: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0", wide ? "px-5 pb-[15px] pt-[17px]" : "px-3 pb-2.5 pt-2 text-center", className)}>
      <CellTitle wide={wide}>{title}</CellTitle>
      <p className={cn("text-ink", wide ? "flex min-h-7 items-center text-base leading-snug" : "text-sm leading-snug")}>{children}</p>
    </div>
  );
}
