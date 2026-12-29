"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { fitInLines } from "@/lib/entry";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const LINES = 2;
const GAP = 8;
const NONE: string[] = [];
const chip = "h-8 max-w-full select-none truncate rounded-full border px-3 text-[13px] outline-none transition-[color,background-color,border-color,scale] duration-200 active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60 motion-reduce:transition-none";

/**
 * A category's subcategories, in the order they have on the Categories page: as many as fit in two lines, the
 * rest behind "+5".
 * It's always two lines tall, with none or few of them too, so nothing under it moves as you go from one
 * category to the next. Picking the picked one lets it go.
 */
export function SubcategoryChips({ names: listed = NONE, value, onChange, hint, empty, className }: { names?: string[]; value: string; onChange: (value: string) => void; hint?: React.ReactNode; /** said instead while there's nothing to choose from */ empty?: React.ReactNode; className?: string }) {
  const { t } = useI18n();
  // one that was deleted since is still what this has: in view, to be let go or kept, not saved again unseen
  const names = useMemo(() => (value && !listed.includes(value) ? [value, ...listed] : listed), [listed, value]);
  const box = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const [all, setAll] = useState(false);
  const [shown, setShown] = useState<string[]>([]);

  // which ones fit depends on how wide each is written: measured on a copy nobody sees
  useLayoutEffect(() => {
    const measure = () => {
      const widths = new Map([...ruler.current!.children].map((el, i) => [names[i] ?? "", (el as HTMLElement).offsetWidth]));
      setShown(fitInLines(names, value, (s) => widths.get(s) ?? 0, widths.get("") ?? 0, box.current!.offsetWidth, GAP, LINES));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, [names, value]);

  const list = all ? names : shown;
  const more = names.length - list.length;
  return (
    <div ref={box} role="group" aria-label={t("form.subcategory")} className={cn("relative flex min-h-[4.5rem] flex-wrap content-center items-center", className)} style={{ gap: GAP }}>
      {list.map((s) => {
        const on = s === value;
        return (
          <button
            key={s}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? "" : s)}
            className={cn(chip, "chip", on ? "border-[var(--entry-tint)] bg-[color-mix(in_srgb,var(--entry-tint)_22%,transparent)] text-ink" : "border-line-strong text-ink-2 hover:border-white/30 hover:text-ink")}
          >
            {s}
          </button>
        );
      })}
      {more > 0 && (
        <button type="button" onClick={() => setAll(true)} aria-label={t("form.moreSubs", { count: more })} className={cn(chip, "border-line-strong text-ink-3 hover:border-white/30 hover:text-ink")}>
          +{more}
        </button>
      )}
      {hint}
      {names.length === 0 && empty && <p className="w-full text-[13px] text-ink-3">{empty}</p>}
      <div aria-hidden className="pointer-events-none invisible absolute inset-x-0 top-0 h-0 overflow-hidden">
        <div ref={ruler} className="flex flex-wrap">
          {names.map((s) => (
            <span key={s} className={chip}>
              {s}
            </span>
          ))}
          <span className={chip}>+{names.length}</span>
        </div>
      </div>
    </div>
  );
}
