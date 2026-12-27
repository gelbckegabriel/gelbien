"use client";

import { Pencil } from "lucide-react";
import { cn } from "@/lib/utils";

/** Enter and Escape leave the field, not the popup it's in (Sheet lets it with `data-escape-local`) */
const leaveOnKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key !== "Enter" && e.key !== "Escape") return;
  e.preventDefault();
  e.currentTarget.blur();
};

/** A name typed over where it's written; as wide as what's in it, so the pencil stays beside it. Its size and weight come from `className`. */
export function NameField({
  value,
  placeholder,
  label = placeholder,
  bad,
  fresh,
  maxLength,
  className,
  pencil,
  children,
  onChange,
  ...input
}: {
  value: string;
  placeholder: string;
  label?: string;
  /** it's taken */
  bad?: boolean;
  /** just added: ready to be typed over */
  fresh?: boolean;
  maxLength: number;
  className?: string;
  /** the pencil's */
  pencil?: string;
  /** after the pencil */
  children?: React.ReactNode;
  onChange: (value: string) => void;
} & Pick<React.InputHTMLAttributes<HTMLInputElement>, "tabIndex">) {
  return (
    <label className={cn("group/name relative z-10 flex min-w-0 cursor-text items-center gap-2 tracking-tight", className)}>
      <span className="grid min-w-0">
        <span aria-hidden className="invisible col-start-1 row-start-1 min-w-[1ch] overflow-hidden whitespace-pre pr-0.5">
          {value || placeholder}
        </span>
        <input
          {...input}
          data-escape-local
          onKeyDown={leaveOnKey}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          // the copy under it sets the width, not the field
          size={1}
          autoFocus={fresh}
          onFocus={(e) => fresh && e.target.select()}
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={bad}
          maxLength={maxLength}
          enterKeyHint="done"
          className={cn("col-start-1 row-start-1 w-full min-w-0 truncate rounded bg-transparent text-ink outline-none placeholder:text-ink-3", bad && "text-bad")}
        />
      </span>
      <Pencil aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-ink-3 transition-colors group-focus-within/name:text-gold group-hover/name:text-gold", pencil)} />
      {children}
    </label>
  );
}
