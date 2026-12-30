"use client";

import { CalendarX2, CircleAlert, Flag, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { cn, parseAmount } from "@/lib/utils";

/** One point of a plan's path */
export interface PathPoint {
  label: React.ReactNode;
  value: React.ReactNode;
  /** a word more about it: since when */
  sub?: React.ReactNode;
  /** without anything to press in it: where the sliders are already there to change it */
  plain?: { label: React.ReactNode; value: React.ReactNode };
}

/**
 * A plan in three points: where it starts (what's owed, what's saved), what goes in each month, and when it's
 * done. Each number is said here, once; the line under it says how that compares.
 */
export interface PlanPath {
  start: PathPoint;
  each: PathPoint;
  end: PathPoint;
  icon: LucideIcon;
  note?: PathNote;
}

export interface PathNote {
  text: React.ReactNode;
  tone?: "good" | "warn";
  /** the end is past the date it's wanted by: its flag says so too */
  late?: boolean;
  /** what would put it right, a press away */
  fix?: { text: React.ReactNode; onUse: () => void };
}

export const noteTone = (tone?: "good" | "warn") => (tone === "good" ? "text-good" : tone === "warn" ? "text-warn" : "text-ink-3");

/** What needs a look, in a box of its own, with what would put it right when there's something */
export function NoteCard({ note, className }: { note: PathNote; className?: string }) {
  const { t } = useI18n();
  const Icon = note.late ? CalendarX2 : CircleAlert;
  return (
    <div className={cn("overflow-hidden rounded-[14px] border border-warn/25 bg-warn/[0.07] text-left", className)}>
      <p className="flex items-start gap-2 px-3 py-2.5 text-[13px] font-medium leading-[1.4] text-warn">
        <Icon aria-hidden className="mt-0.5 h-[15px] w-[15px] shrink-0" /> <span className="min-w-0">{note.text}</span>
      </p>
      {note.fix && (
        <button
          type="button"
          onClick={note.fix.onUse}
          className="flex w-full items-center gap-2.5 border-t border-warn/15 px-3 py-2.5 text-left text-[12.5px] leading-[1.4] text-ink-2 outline-none transition-colors hover:bg-warn/[0.09] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/60"
        >
          <span className="tabular min-w-0 flex-1">{note.fix.text}</span>
          <span className="shrink-0 font-medium text-gold-bright">{t("common.use")}</span>
        </button>
      )}
    </div>
  );
}

/** Down the stub on larger screens; on phones a list, its values on the right (the note goes elsewhere) */
export function PathDown({ wide, path }: { wide: boolean; path: PlanPath }) {
  const Icon = path.icon;
  const points = [
    { key: "start", point: path.start, dot: <span className="h-[13px] w-[13px] rounded-full border-[2.5px] border-[var(--entry-tint)]" />, value: "text-lg" },
    { key: "each", point: path.each, dot: <Icon className="h-[21px] w-[21px] text-[var(--entry-tint)]" />, value: wide ? "text-[25px] text-gold-bright" : "text-[21px] text-gold-bright" },
    {
      key: "end",
      point: path.end,
      dot: (
        <span className={cn("grid h-6 w-6 place-items-center rounded-full", path.note?.late ? "bg-warn text-[#1b1406]" : "bg-[var(--entry-tint)] text-white")}>
          <Flag className="h-[13px] w-[13px]" />
        </span>
      ),
      value: "text-lg",
    },
  ];
  return (
    <div className={wide ? "pl-2.5 pt-1" : "px-[18px] pb-1.5 pt-3.5"}>
      <ol>
        {points.map(({ key, point, dot, value }, i) => (
          <li key={key} className={cn("relative pl-[42px]", wide ? "pb-7 last:pb-0 short:pb-5" : "flex min-h-7 items-center justify-between gap-3 pb-4 last:pb-0")}>
            {i < 2 && <span aria-hidden className={cn("absolute left-3 w-0 border-l-2 border-dashed border-white/20", wide ? "bottom-0 top-[26px]" : "-bottom-0.5 top-[27px]")} />}
            <span aria-hidden className={cn("absolute left-0 grid h-[26px] w-[26px] place-items-center", wide ? "top-0.5" : "top-px")}>
              {dot}
            </span>
            <div className={cn("text-[13px] leading-5 text-ink-3", !wide && "min-w-0")}>
              <div className="flex min-h-5 items-center whitespace-nowrap">{point.label}</div>
              {!wide && point.sub && <div className="text-xs leading-4">{point.sub}</div>}
            </div>
            <div data-becomes={`path-${key}`} className={cn("tabular-nums whitespace-nowrap font-semibold leading-tight tracking-tight text-ink", wide && "mt-0.5", value)}>{point.value}</div>
            {wide && point.sub && <div className="mt-1 text-[12.5px] leading-[1.45] text-ink-3">{point.sub}</div>}
          </li>
        ))}
      </ol>
      {wide && path.note && (path.note.tone === "warn" ? <NoteCard note={path.note} className="-ml-1 mt-5 short:mt-3.5" /> : <p className={cn("mt-2 pl-[42px] text-[12.5px] leading-[1.45]", noteTone(path.note.tone))}>{path.note.text}</p>)}
    </div>
  );
}

/** Across the top of a phone's ticket, on its simulate side */
export function PathAcross({ path, still }: { path: PlanPath; /** nothing there moves it */ still?: boolean }) {
  const Icon = path.icon;
  const at = (p: PathPoint) => p.plain ?? p;
  const col = (key: string, p: PathPoint, className: string, value: string) => (
    <div className={cn("min-w-0", className)}>
      <div className="whitespace-nowrap text-[11.5px] leading-4 text-ink-3">{at(p).label}</div>
      <div data-becomes={`path-${key}`} className={cn("tabular-nums mt-0.5 whitespace-nowrap font-semibold leading-tight tracking-tight", value)}>{at(p).value}</div>
    </div>
  );
  return (
    <div className="px-[18px] pb-3.5 pt-1.5">
      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
        {col("start", path.start, "text-left", "text-[15px] text-ink max-[359px]:text-[13px]")}
        {col("each", path.each, "text-center", "text-[21px] text-gold-bright max-[359px]:text-lg")}
        {col("end", path.end, "text-right", "text-[15px] text-ink max-[359px]:text-[13px]")}
      </div>
      <div aria-hidden className="relative mt-2 flex h-[30px] items-center">
        <span className="absolute inset-x-[13px] border-t-2 border-dashed border-white/20" />
        <span className="relative h-[13px] w-[13px] rounded-full border-[2.5px] border-[var(--entry-tint)] bg-ticket" />
        <span className="absolute left-1/2 grid h-[30px] w-[34px] -translate-x-1/2 place-items-center bg-ticket text-[var(--entry-tint)]">
          <Icon className="h-[21px] w-[21px]" />
        </span>
        <span className="relative ml-auto grid h-6 w-6 place-items-center rounded-full bg-[var(--entry-tint)] text-white">
          <Flag className="h-[13px] w-[13px]" />
        </span>
      </div>
      {/* a line kept for it, so nothing moves as a slider does */}
      {(path.note || !still) && <p className={cn("mt-1.5 min-h-[18px] text-center text-[12.5px] leading-[18px]", noteTone(path.note?.tone))}>{path.note?.text}</p>}
    </div>
  );
}

/** An amount typed straight on the path: gold when it's what goes in each month */
export function PathAmount({ value, onChange, label, gold, className }: { value: string; onChange: (value: string) => void; label: string; gold?: boolean; className?: string }) {
  const { f } = useI18n();
  const [typing, setTyping] = useState(false);
  const written = f.amount(Math.max(0, parseAmount(value)));
  return (
    <label
      className={cn(
        "relative inline-flex cursor-text items-center rounded-[10px] px-2.5 transition-[background-color,box-shadow] duration-200 focus-within:shadow-[0_0_0_1.5px_var(--color-gold)]",
        gold ? "h-10 bg-gold/[0.12] hover:bg-gold/20 max-sm:h-9" : "h-8 bg-white/[0.05] hover:bg-white/10",
        "sm:-ml-2.5",
        className,
      )}
    >
      <span aria-hidden className={cn("min-w-[1.5ch] whitespace-pre", typing && "invisible")}>
        {typing ? value || "0" : written}
      </span>
      <input
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        aria-label={label}
        value={value}
        placeholder="0"
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
        onFocus={(e) => {
          setTyping(true);
          e.target.select();
        }}
        onBlur={() => setTyping(false)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className={cn("absolute inset-0 w-full min-w-0 bg-transparent px-2.5 caret-gold outline-none [font:inherit] [letter-spacing:inherit] placeholder:text-ink-3/60", !typing && "opacity-0")}
      />
    </label>
  );
}
