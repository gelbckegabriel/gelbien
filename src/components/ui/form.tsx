"use client";

import { CalendarDays } from "lucide-react";
import { motion } from "motion/react";
import { Popover } from "radix-ui";
import { forwardRef, useId, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { holdInPlace } from "@/lib/motion";
import { cn, currentMonth } from "@/lib/utils";
import { MonthGrid } from "./month-grid";

// 16px text: iOS Safari zooms the page into any focused field smaller than that.
const control =
  "w-full rounded-xl border border-line bg-surface-2/80 px-3.5 text-base text-ink placeholder:text-ink-3 transition-colors " +
  "hover:border-line-strong focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/20 disabled:opacity-50";

export function Label({ children, htmlFor, hint, className }: { children: React.ReactNode; htmlFor?: string; hint?: React.ReactNode; className?: string }) {
  return (
    <label htmlFor={htmlFor} className={cn("mb-1.5 flex items-center justify-between gap-2 text-[13px] font-medium text-ink-2", className)}>
      <span>{children}</span>
      {hint && <span className="text-xs font-normal text-ink-3">{hint}</span>}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cn(control, "h-11", className)} {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cn(control, "min-h-20 py-2.5", className)} {...props} />;
});

export function Field({
  label,
  hint,
  children,
  className,
  htmlFor,
  highlight,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  htmlFor?: string;
  /** gold ring when a value was filled by AI */
  highlight?: boolean;
}) {
  return (
    <div className={cn("relative min-w-0", className)}>
      <Label htmlFor={htmlFor} hint={hint}>
        {label}
      </Label>
      <div className={cn("rounded-xl transition-shadow", highlight && "shadow-[0_0_0_1.5px_#d9b45f99]")}>{children}</div>
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = "md",
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; tone?: "good" | "warn" | "bad" | "gold" }[];
  ariaLabel?: string;
  className?: string;
  size?: "sm" | "md";
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn("flex rounded-xl border border-line bg-surface-2/80 p-1", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={(e) => {
              holdInPlace(e.currentTarget);
              onChange(o.value);
            }}
            className={cn(
              "relative flex-1 whitespace-nowrap rounded-lg font-medium transition-colors",
              size === "sm" ? "h-7 px-2 text-xs" : "h-9 px-3 text-[13px]",
              active ? "text-ink" : "text-ink-3 hover:text-ink-2",
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className={cn(
                  "absolute inset-0 rounded-lg border",
                  o.tone === "good" && "border-good/30 bg-good-soft",
                  o.tone === "warn" && "border-warn/30 bg-warn-soft",
                  o.tone === "bad" && "border-bad/30 bg-bad-soft",
                  (!o.tone || o.tone === "gold") && "border-gold/30 bg-gold-soft",
                )}
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative z-10">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The switch itself: a track and its knob */
export function SwitchTrack({ checked, small }: { checked: boolean; small?: boolean }) {
  return (
    <span className={cn("relative shrink-0 rounded-full border transition-colors", small ? "h-[18px] w-[31px]" : "h-6 w-11", checked ? "border-gold/50 bg-gold/80" : "border-line-strong bg-surface-3")}>
      <motion.span
        layout
        className={cn("absolute top-0.5 rounded-full shadow", small ? "h-3 w-3" : "h-[18px] w-[18px]", checked ? "bg-[#1b1406]" : "bg-ink-2")}
        style={{ left: !checked ? 2 : small ? 15 : 22 }}
        transition={{ type: "spring", stiffness: 600, damping: 35 }}
      />
    </span>
  );
}

/** `small`: beside something, its label first */
export function Switch({ checked, onChange, label, id, small, title }: { checked: boolean; onChange: (v: boolean) => void; label?: React.ReactNode; id?: string; small?: boolean; title?: string }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={(e) => {
        holdInPlace(e.currentTarget);
        onChange(!checked);
      }}
      title={title}
      className={cn("group inline-flex items-center text-ink-2", small ? "relative gap-2 rounded-md text-[13px] outline-none after:absolute after:-inset-x-2 after:-inset-y-3 focus-visible:ring-2 focus-visible:ring-gold/60" : "gap-3 text-sm")}
    >
      {!small && <SwitchTrack checked={checked} />}
      {label && <span className="group-hover:text-ink">{label}</span>}
      {small && <SwitchTrack checked={checked} small />}
    </button>
  );
}

/** A choice between a few options, each a card: an icon, its name and what picking it means. */
export function ChoiceCards<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; icon: React.ReactNode; title: React.ReactNode; hint?: React.ReactNode }[];
  className?: string;
}) {
  return (
    <div role="radiogroup" className={cn("grid gap-2 sm:grid-cols-2", className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={(e) => {
              holdInPlace(e.currentTarget);
              onChange(o.value);
            }}
            className={cn("flex items-start gap-3 rounded-2xl border p-3 text-left transition-colors", on ? "border-gold/40 bg-gold-soft/50" : "border-line hover:border-line-strong")}
          >
            <span className={cn("mt-0.5 shrink-0 transition-colors [&>svg]:h-4 [&>svg]:w-4", on ? "text-gold" : "text-ink-3")}>{o.icon}</span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-ink">{o.title}</span>
              {o.hint && <span className="mt-0.5 block text-xs leading-relaxed text-ink-3">{o.hint}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Numeric money input that tolerates "12,50" and keeps the raw text while typing. */
export const MoneyInput = forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & { value: string; onChange: (v: string) => void; prefix?: string }
>(function MoneyInput({ value, onChange, prefix = "$", className, style, ...props }, ref) {
  // Pad the text past the symbol's real width — "R$" or "CA$" is much wider than "$".
  const prefixRef = useRef<HTMLSpanElement>(null);
  const [pad, setPad] = useState<number>();
  useLayoutEffect(() => {
    const el = prefixRef.current;
    if (!el) return;
    const measure = () => setPad(el.offsetLeft + el.offsetWidth + 8);
    measure();
    const observer = new ResizeObserver(measure); // re-measure once the web font loads
    observer.observe(el);
    return () => observer.disconnect();
  }, [prefix]);
  return (
    <div className="relative">
      <span ref={prefixRef} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3">
        {prefix}
      </span>
      <input
        ref={ref}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,\-]/g, ""))}
        className={cn(control, "tabular h-11 pl-8", className)}
        style={{ paddingLeft: pad, ...style }}
        {...props}
      />
    </div>
  );
});

/**
 * Month field ("YYYY-MM", or "" when empty). Replaces <input type="month">, which has no
 * picker in Safari on macOS or in Firefox — just a bare text box.
 */
export function MonthField({ value, onChange, min, className }: { value: string; onChange: (v: string) => void; min?: string; className?: string }) {
  const { t, f } = useI18n();
  const [open, setOpen] = useState(false);
  const startYear = () => Number((value || min || currentMonth()).slice(0, 4));
  const [year, setYear] = useState(startYear);
  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setYear(startYear());
      }}
    >
      <Popover.Trigger className={cn(control, "flex h-11 items-center justify-between gap-2 text-left", !value && "text-ink-3", className)}>
        <span className="truncate">{value ? f.monthLong(value) : t("month.pick")}</span>
        <CalendarDays className="h-4 w-4 shrink-0 text-ink-3" />
      </Popover.Trigger>
      <Popover.Portal>
        {/* above the Sheet (z-50) these fields live in */}
        <Popover.Content sideOffset={8} align="start" collisionPadding={16} className="z-[60] w-72 origin-[var(--radix-popover-content-transform-origin)] rounded-2xl border border-line-strong bg-[#16161b] p-3 shadow-2xl shadow-black/60 data-[side=bottom]:animate-pop-in data-[side=top]:animate-pop-in-up motion-reduce:animate-none">
          <MonthGrid
            year={year}
            onYear={setYear}
            value={value}
            min={min}
            onPick={(m) => {
              onChange(m);
              setOpen(false);
            }}
          />
          {value && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
              className="mt-3 w-full rounded-xl border border-line py-2 text-sm text-ink-2 hover:bg-white/5"
            >
              {t("common.clear")}
            </button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
