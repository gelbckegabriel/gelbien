"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { addDays, cn, isValidISODate, todayISO } from "@/lib/utils";
import { Calendar } from "../ui/calendar";
import { Select, type Option } from "../ui/select";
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

function LineTitle({ hint, children }: { hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex min-w-12 shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] text-ink-3">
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
      <LineTitle hint={hint}>{title}</LineTitle>
      <input className={cn(input, "h-full flex-1 text-base")} autoComplete="off" enterKeyHint="next" {...props} />
    </label>
  );
}

/** A cell that opens something to pick from: what's picked, and a panel under it (phones: over the bottom of the screen) */
export function PanelField({
  wide,
  phone,
  title,
  label = title,
  hint,
  value,
  className,
  children,
}: {
  wide?: boolean;
  phone: boolean;
  title: string;
  /** the panel's own name, when the cell's is short */
  label?: string;
  hint?: React.ReactNode;
  value: React.ReactNode;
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
      className={className}
      trigger={
        <button type="button" className={wide ? cell : compact}>
          <CellTitle wide={wide} hint={hint}>
            {title}
          </CellTitle>
          <CellValue wide={wide}>{value}</CellValue>
        </button>
      }
    >
      {children(() => setOpen(false))}
    </Panel>
  );
}

/** "Today", "Sat, Dec 12", and a calendar to change it */
export function DateField({ wide, phone, title, hint, value, onChange, min, max }: { wide?: boolean; /** opens over the bottom of the screen */ phone: boolean; title: string; hint?: React.ReactNode; value: string; onChange: (value: string) => void; min?: string; max?: string }) {
  const { t, f } = useI18n();
  const today = todayISO();
  const year = value.slice(0, 4) === today.slice(0, 4) ? "" : ` ${value.slice(0, 4)}`;
  const written = !value ? <span className="text-ink-3">{t("rec.pickDate")}</span> : !isValidISODate(value) ? "—" : value === today ? t("common.today") : value === addDays(today, -1) ? t("common.yesterday") : `${wide ? f.day(value) : f.dateShort(value)}${year}`;
  return (
    <PanelField wide={wide} phone={phone} title={title} hint={hint} value={written} className="w-[19rem]">
      {(close) => (
        <Calendar
          value={value}
          min={min}
          max={max}
          onPick={(date) => {
            onChange(date);
            close();
          }}
        />
      )}
    </PanelField>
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

const line = "flex h-[46px] w-full items-center gap-3 border-b border-white/[0.12] text-left outline-none transition-colors focus-visible:border-gold";

/** Picked from a short list. `line`: on phones, a line of its own with the ones typed, rather than one of the even cells. */
export function SelectField({ wide, line: alone, title, hint, value, onChange, options, several }: { wide?: boolean; line?: boolean; title: string; hint?: React.ReactNode; value: string; onChange: (value: string) => void; options: Option[]; /** said instead, when it stands for things that differ */ several?: { label: string; icon?: React.ReactNode } }) {
  const across = alone && !wide;
  return (
    <Select
      value={value}
      onChange={onChange}
      options={options}
      several={several}
      label={title}
      className={wide ? cell : across ? line : compact}
      cell={{
        title: across ? (
          <LineTitle hint={hint}>{title}</LineTitle>
        ) : (
          <CellTitle wide={wide} hint={hint}>
            {title}
          </CellTitle>
        ),
        className: wide ? "h-7 text-[17px] font-medium tracking-tight" : across ? "h-full flex-1 text-base" : "h-5 justify-center gap-1.5 text-sm",
        chevron: !!wide || !!across,
      }}
    />
  );
}

/**
 * A number typed into a cell. While typing it's the plain text; otherwise it's written like the rest of the
 * app ("$96,000"). `side` sits beside the title; `quick`, ready-made answers, come up beside the number while
 * it's typed.
 */
export function NumberField({
  wide,
  title,
  value,
  onChange,
  written,
  unit,
  side,
  quick,
  signed,
  ...props
}: {
  wide?: boolean;
  title: string;
  value: string;
  onChange: (value: string) => void;
  /** how the value reads when it isn't being typed */
  written: string;
  /** after it: "% a year" */
  unit?: string;
  side?: React.ReactNode;
  quick?: { label: string; value: string; on: boolean }[];
  /** it can be below zero (a return) */
  signed?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const id = useId();
  const [typing, setTyping] = useState(false);
  const shown = typing ? value : written;
  return (
    // for the field by name: without it, a press anywhere in the cell would go to the first button in it
    <label htmlFor={id} className={cn(wide ? cell : compact, "cursor-text")}>
      <span className={cn("flex items-center gap-2 whitespace-nowrap text-ink-3", wide ? "mb-1.5 h-[17px] text-[13px]" : "mb-1 justify-center text-xs")}>
        <span className="min-w-0 truncate">{title}</span>
        {wide && side && <span className="ml-auto">{side}</span>}
      </span>
      <span className={cn("flex min-w-0 items-baseline gap-1.5", wide ? "h-7" : "h-5 justify-center gap-1")}>
        {/* as wide as what's in it, so the unit follows it */}
        <span className={cn("relative min-w-[1ch] max-w-full overflow-hidden", wide ? "text-[19px] font-medium tracking-tight" : typing ? "text-base leading-5" : "text-sm")}>
          <span aria-hidden className={cn("whitespace-pre pr-0.5", typing && "invisible")}>
            {shown || "0"}
          </span>
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="next"
            aria-label={title}
            value={value}
            placeholder="0"
            onChange={(e) => onChange(e.target.value.replace(signed ? /[^\d.,-]/g : /[^\d.,]/g, ""))}
            onFocus={() => setTyping(true)}
            onBlur={() => setTyping(false)}
            // 16px on phones: iOS zooms the page into anything smaller
            className={cn("absolute inset-0 w-full min-w-0 bg-transparent p-0 text-ink caret-gold outline-none placeholder:text-ink-3/60", !wide && "text-base leading-5", !typing && "opacity-0")}
            {...props}
          />
        </span>
        {unit && <span className={cn("whitespace-nowrap text-ink-3", wide ? "text-[17px]" : "text-sm")}>{unit}</span>}
        {/* hidden, not taken away, as the field is left: see AmountField */}
        {wide && !!quick?.length && (
          <span hidden={!typing} className="-mr-2 ml-auto flex gap-1 self-center">
            {quick.map((q) => (
              <button
                key={q.label}
                type="button"
                // keeps the field in use: these only show while it is
                onPointerDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.preventDefault();
                  onChange(q.value);
                }}
                className={cn("rounded-full border px-1.5 py-0.5 text-[11px] leading-4 transition-colors", q.on ? "border-gold/50 bg-gold/10 text-gold-bright" : "border-white/[0.12] hover:text-ink")}
              >
                {q.label}
              </button>
            ))}
          </span>
        )}
      </span>
    </label>
  );
}

/** The days of a month, all in view, to pick one (`last`: 28 for one every month has) */
export function DayGrid({ label, value, last = 31, onPick }: { label: string; value: number | null; last?: number; onPick: (day: number) => void }) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-7 gap-y-1">
      {Array.from({ length: last }, (_, i) => i + 1).map((day) => (
        <button
          key={day}
          type="button"
          tabIndex={day === (value ?? 1) ? 0 : -1}
          aria-pressed={day === value}
          onKeyDown={(e) => {
            const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
            const to = by && e.currentTarget.parentElement?.children[day - 1 + by];
            if (!to) return;
            e.preventDefault();
            (to as HTMLElement).focus();
          }}
          onClick={() => onPick(day)}
          className={cn(
            "mx-auto grid h-9 w-9 place-items-center rounded-full text-sm tabular-nums outline-none transition-[color,background-color,scale] active:scale-90 focus-visible:ring-2 focus-visible:ring-gold/60",
            day === value ? "bg-gold font-semibold text-[#1b1406]" : "text-ink hover:bg-white/[0.08]",
          )}
        >
          {day}
        </button>
      ))}
    </div>
  );
}

/** The day of the month a bill is charged on */
export function DayField({ wide, phone, title, value, onChange }: { wide?: boolean; phone: boolean; title: string; value: number | null; onChange: (day: number | null) => void }) {
  const { t } = useI18n();
  return (
    <PanelField wide={wide} phone={phone} title={title} label={t("budget.subs.day")} value={value ? t("ci.dayN", { day: value }) : <span className="text-ink-3">{t("rec.pickDay")}</span>} className="w-[19rem]">
      {(close) => (
        <DayGrid
          label={t("budget.subs.day")}
          value={value}
          onPick={(day) => {
            onChange(day === value ? null : day);
            close();
          }}
        />
      )}
    </PanelField>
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

/** The same, but it can be changed: what it says is picked from a list */
export function NoteSelect({ wide, title, className, children, ...select }: { wide?: boolean; title: string; className?: string; children: React.ReactNode; value: string; onChange: (value: string) => void; options: Option[] }) {
  return (
    <Select {...select} label={title} className={cn("min-w-0 outline-none transition-colors hover:bg-white/[0.035] focus-visible:bg-white/[0.06]", wide ? "px-5 pb-[15px] pt-[17px] text-left" : "px-3 pb-2.5 pt-2 text-center active:bg-white/[0.05]", className)}>
      <CellTitle wide={wide}>{title}</CellTitle>
      <span className={cn("flex items-center gap-1.5 text-ink", wide ? "min-h-7 text-base leading-snug" : "justify-center text-sm leading-snug")}>
        <span className="min-w-0">{children}</span>
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-ink-3/70 transition-transform duration-200 group-data-[state=open]/select:rotate-180" />
      </span>
    </Select>
  );
}
