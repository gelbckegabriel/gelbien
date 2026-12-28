"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { Popover } from "radix-ui";
import { useMemo, useState } from "react";
import { useDataset } from "@/lib/data/hooks";
import { isYear } from "@/lib/expense-list";
import { useI18n } from "@/lib/i18n";
import { painted } from "@/lib/motion";
import { useExpenseScope, useUi } from "@/lib/ui-store";
import { askToLeave, hasUnsaved } from "@/lib/unsaved";
import { addMonths, cn, currentMonth, monthOf } from "@/lib/utils";
import { gatherPage, slideMonth } from "../slide-over";
import { MonthGrid } from "../ui/month-grid";

/** The pages that go by the month at the top (/add is the dashboard with the ticket over it). On the others it would do nothing, so it isn't there. */
const MONTHLY = ["/dashboard", "/budget", "/expenses", "/add"];
export const goesByMonth = (path: string) => MONTHLY.some((p) => path.startsWith(p));

/** `away`: this page has no use for it (it stays in its place, folded: see .month-* in globals.css) */
export function MonthPicker({ away, className }: { away: boolean; className?: string }) {
  const month = useUi((s) => s.month);
  const setMonthNow = useUi((s) => s.setMonth);
  const { t, f } = useI18n();
  const { data } = useDataset();
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const [dir, setDir] = useState(0);

  const withData = useMemo(() => new Set((data?.transactions ?? []).map((tx) => monthOf(tx.date))), [data?.transactions]);
  // The Expenses page can list a whole year or all time instead of a month; picking any month goes back to months.
  const [saved, setScope] = useExpenseScope();
  const onExpenses = usePathname() === "/expenses";
  const scope = onExpenses ? saved : "month";
  const allTime = scope === "all";
  const wholeYear = isYear(scope) ? Number(scope) : null;
  /** From the calendar (`jump`), its values gather out of the others'. The arrows, tapped several times in a row, are quicker: it slides. */
  const setMonth = (m: string, jump?: boolean) => {
    if (m === month && scope === "month") return;
    const swap = () => {
      if (scope !== "month") setScope("month");
      setMonthNow(m);
    };
    const change = () => (jump ? closeThen(swap, m < month ? -1 : 1) : slideMonth(swap, m < month ? -1 : 1));
    // A month-scoped draft (the budget editor) would be dropped by switching months.
    if (hasUnsaved(true)) askToLeave(change);
    else change();
  };
  const go = (delta: 1 | -1) => {
    setDir(delta);
    if (wholeYear) return slideMonth(() => setScope(`${wholeYear + delta}`), delta);
    // from all time, the arrows first return to the month it was on
    setMonth(allTime ? month : addMonths(month, delta));
  };
  const now = currentMonth();
  // the calendar is seen closing first: drawing the page again takes a moment on a phone
  const closeThen = (swap: () => void, way: 1 | -1 = 1) => {
    setOpen(false);
    void painted().then(() => gatherPage(swap, way));
  };

  return (
    <div data-month-picker inert={away} className={cn("relative flex items-center gap-1 p-[5px]", className)}>
      <span aria-hidden className="month-box absolute inset-0 rounded-xl border border-line bg-surface/70" />
      <button onClick={() => go(-1)} aria-label={t(wholeYear ? "month.prevYear" : "month.prev")} className="month-prev relative grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-white/5 hover:text-ink">
        <ChevronLeft className="h-4 w-4" />
      </button>
      <Popover.Root
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (o) setYear(wholeYear ?? Number(month.slice(0, 4)));
        }}
      >
        <Popover.Trigger className="month-name relative flex h-8 min-w-[6.5rem] items-center justify-center gap-2 overflow-hidden whitespace-nowrap rounded-lg px-2 text-sm font-medium text-ink hover:bg-white/5 min-[360px]:min-w-[7.5rem] sm:min-w-[9.5rem]">
          {/* the smallest phones need the room for the month itself */}
          <CalendarDays className="h-4 w-4 text-gold max-[359px]:hidden" />
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.span
              key={scope === "month" ? month : scope}
              custom={dir}
              initial={{ y: dir >= 0 ? 14 : -14, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: dir >= 0 ? -14 : 14, opacity: 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 36 }}
            >
              {/* short label on phones so the top bar never wraps */}
              <span className="sm:hidden">{allTime ? t("exp.allTimeShort") : (wholeYear ?? f.monthYear(month))}</span>
              <span className="hidden sm:inline">{allTime ? t("exp.allTime") : (wholeYear ?? f.monthLong(month))}</span>
            </motion.span>
          </AnimatePresence>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content sideOffset={8} align="center" className="z-50 w-72 origin-[var(--radix-popover-content-transform-origin)] rounded-2xl border border-line-strong bg-[#16161b] p-3 shadow-2xl shadow-black/60 data-[side=bottom]:animate-pop-in data-[side=top]:animate-pop-in-up motion-reduce:animate-none">
            <MonthGrid
              year={year}
              onYear={setYear}
              value={scope === "month" ? month : ""}
              marked={withData}
              whole={onExpenses ? { label: t("exp.wholeYear", { year }), on: year === wholeYear, onPick: () => (year === wholeYear ? setOpen(false) : closeThen(() => setScope(`${year}`))) } : undefined}
              onPick={(m) => {
                setDir(m > month ? 1 : -1);
                setMonth(m, true);
                setOpen(false);
              }}
            />
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => {
                  setMonth(now, true);
                  setOpen(false);
                }}
                className="flex-1 rounded-xl border border-line py-2 text-sm text-ink-2 hover:bg-white/5"
              >
                {t("month.thisMonth")}
              </button>
              {onExpenses && (
                <button
                  aria-pressed={allTime}
                  onClick={() => (allTime ? setOpen(false) : closeThen(() => setScope("all")))}
                  className={cn("flex-1 rounded-xl border py-2 text-sm", allTime ? "border-gold bg-gold font-semibold text-[#1b1406]" : "border-line text-ink-2 hover:bg-white/5")}
                >
                  {t("exp.allTime")}
                </button>
              )}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <button onClick={() => go(1)} aria-label={t(wholeYear ? "month.nextYear" : "month.next")} className="month-next relative grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-white/5 hover:text-ink">
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
