"use client";

/** When a goal's money goes in: the pieces of its form that pick months, and the line that shows them. */
import { X } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { clamp, cn, monthsBetween, pad } from "@/lib/utils";
import { GOLD } from "../charts/kit";
import { Panel } from "../entry/panel";
import { Tile } from "../entry/tiles";
import { MonthGrid } from "../ui/month-grid";

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** The months of the year (1–12) with no contribution: tap one to skip it, every year */
export function SkipMonths({ value, onChange }: { value: number[]; onChange: (months: number[]) => void }) {
  const { f } = useI18n();
  return (
    <div className="grid grid-cols-6 gap-y-2.5 pt-1 sm:grid-cols-12">
      {MONTHS.map((m) => {
        const off = value.includes(m);
        return (
          <button
            key={m}
            type="button"
            aria-pressed={off}
            onClick={() => onChange(off ? value.filter((x) => x !== m) : [...value, m])}
            className={cn("group/month grid justify-items-center gap-1.5 rounded-lg text-[11.5px] leading-tight outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60", off ? "text-ink-3" : "text-ink-2")}
          >
            <span className={cn("grid h-7 w-7 place-items-center rounded-full text-ink-3 transition-[background-color,box-shadow] duration-200 group-hover/month:shadow-[0_0_0_2px_#ffffff30]", off ? "border-[1.5px] border-dashed border-white/20" : "bg-[color-mix(in_srgb,var(--entry-tint)_38%,var(--color-ticket))]")}>
              {off && <X className="h-3 w-3" />}
            </span>
            {f.monthShort(`2000-${pad(m)}`)}
          </button>
        );
      })}
    </div>
  );
}

/** From a month: picking it opens the months */
export function MonthTile({ on, phone, month, min, onPick, onOpen }: { on: boolean; phone: boolean; month: string; min: string; onPick: (month: string) => void; onOpen: () => void }) {
  const { t, f } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Panel
      phone={phone}
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) onOpen();
      }}
      title={t("goals.f.startMonth")}
      className="w-72"
      trigger={<Tile role="radio" aria-checked={on} on={on} icon="CalendarDays" color={GOLD} title={t("goals.f.inMonth")} note={month ? f.monthLong(month) : t("month.pick")} />}
    >
      <MonthPick
        value={month}
        min={min}
        onPick={(m) => {
          onPick(m);
          setOpen(false);
        }}
      />
    </Panel>
  );
}

/** Today, the first contribution and the goal reached, on one line: nothing goes in along its dashed part */
export function StartLine({ now, start, end, color }: { now: string; start: string | null; end: string | null; color: string }) {
  const { t, f } = useI18n();
  if (!start || start <= now) return null;
  const total = end ? monthsBetween(now, end) : 0;
  // in proportion, with room on both sides for its label
  const at = total > 0 ? clamp((monthsBetween(now, start) / total) * 100, 20, 80) : 50;
  return (
    <div className="mt-4 text-xs text-ink-3">
      {/* over the line: under it, it would run into today */}
      <p className="relative mb-1.5 h-4">
        <span className="absolute -translate-x-1/2 whitespace-nowrap font-medium text-ink" style={{ left: `${at}%` }}>
          {t("goals.f.firstIn", { month: f.monthYear(start) })}
        </span>
      </p>
      <div aria-hidden className="relative h-3">
        <span className="absolute left-1 top-[5px] border-t-2 border-dashed border-white/25" style={{ width: `calc(${at}% - 4px)` }} />
        <span className="absolute right-1 top-[5px] h-0.5 rounded-full" style={{ left: `${at}%`, background: color }} />
        <span className="absolute left-0 top-[1.5px] h-[9px] w-[9px] rounded-full border-2 border-white/50 bg-ticket" />
        <span className="absolute top-0 h-3 w-3 -translate-x-1/2 rounded-full ring-4 ring-ticket" style={{ left: `${at}%`, background: color }} />
        <span className="absolute right-0 top-[1.5px] h-[9px] w-[9px] rounded-full" style={{ background: color }} />
      </div>
      <div className="mt-1.5 flex justify-between">
        <span>{t("common.today")}</span>
        <span>{end ? t("goals.f.reachedIn", { month: f.monthYear(end) }) : t("goals.f.noDate")}</span>
      </div>
    </div>
  );
}

/** A month, or none */
export function MonthPick({ value, min, clear, onPick }: { value: string; min: string; /** what picking none is called, when it can be */ clear?: string; onPick: (month: string) => void }) {
  const [year, setYear] = useState(() => Number((value || min).slice(0, 4)));
  return (
    <div>
      <MonthGrid year={year} onYear={setYear} value={value} min={min} onPick={onPick} />
      {clear && value && (
        <button type="button" onClick={() => onPick("")} className="mt-3 h-9 w-full rounded-xl border border-line-strong text-[13px] text-ink-2 transition-colors hover:bg-white/5 hover:text-ink">
          {clear}
        </button>
      )}
    </div>
  );
}
