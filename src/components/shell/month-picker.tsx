"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { Popover } from "radix-ui";
import { useMemo, useState } from "react";
import { useDataset } from "@/lib/data/hooks";
import { useI18n } from "@/lib/i18n";
import { painted } from "@/lib/motion";
import { useExpenseScope, useUi } from "@/lib/ui-store";
import { askToLeave, hasUnsaved } from "@/lib/unsaved";
import { addMonths, cn, currentMonth, monthOf } from "@/lib/utils";
import { gatherPage, slideMonth } from "../slide-over";
import { MonthGrid } from "../ui/month-grid";

export function MonthPicker({ className }: { className?: string }) {
  const month = useUi((s) => s.month);
  const setMonthNow = useUi((s) => s.setMonth);
  const { t, f } = useI18n();
  const { data } = useDataset();
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const [dir, setDir] = useState(0);

  const withData = useMemo(() => new Set((data?.transactions ?? []).map((tx) => monthOf(tx.date))), [data?.transactions]);
  // The Expenses page can list all time instead of a month; picking any month goes back to months.
  const [scope, setScope] = useExpenseScope();
  const onExpenses = usePathname() === "/expenses";
  const allTime = onExpenses && scope === "all";
  /** From the calendar (`jump`), its values gather out of the others'. The arrows, tapped several times in a row, are quicker: it slides. */
  const setMonth = (m: string, jump?: boolean) => {
    if (m === month && !allTime) return;
    const swap = () => {
      if (allTime) setScope("month");
      setMonthNow(m);
    };
    const change = () => (jump ? closeThen(swap) : slideMonth(swap, m < month ? -1 : 1));
    // A month-scoped draft (the budget editor) would be dropped by switching months.
    if (hasUnsaved(true)) askToLeave(change);
    else change();
  };
  const go = (delta: number) => {
    setDir(delta);
    // from all time, the arrows first return to the month it was on
    setMonth(allTime ? month : addMonths(month, delta));
  };
  const now = currentMonth();
  // the calendar is seen closing first: drawing the page again takes a moment on a phone
  const closeThen = (swap: () => void) => {
    setOpen(false);
    void painted().then(() => gatherPage(swap));
  };

  return (
    <div className={cn("flex items-center gap-1 rounded-xl border border-line bg-surface/70 p-1 backdrop-blur", className)}>
      <button onClick={() => go(-1)} aria-label={t("month.prev")} className="grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-white/5 hover:text-ink">
        <ChevronLeft className="h-4 w-4" />
      </button>
      <Popover.Root
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (o) setYear(Number(month.slice(0, 4)));
        }}
      >
        <Popover.Trigger className="relative flex h-8 min-w-[6.5rem] items-center justify-center gap-2 overflow-hidden whitespace-nowrap rounded-lg px-2 text-sm font-medium text-ink hover:bg-white/5 min-[360px]:min-w-[7.5rem] sm:min-w-[9.5rem]">
          {/* the smallest phones need the room for the month itself */}
          <CalendarDays className="h-4 w-4 text-gold max-[359px]:hidden" />
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.span
              key={allTime ? "all" : month}
              custom={dir}
              initial={{ y: dir >= 0 ? 14 : -14, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: dir >= 0 ? -14 : 14, opacity: 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 36 }}
            >
              {/* short label on phones so the top bar never wraps */}
              <span className="sm:hidden">{allTime ? t("exp.allTimeShort") : f.monthYear(month)}</span>
              <span className="hidden sm:inline">{allTime ? t("exp.allTime") : f.monthLong(month)}</span>
            </motion.span>
          </AnimatePresence>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content sideOffset={8} align="center" className="z-50 w-72 origin-[var(--radix-popover-content-transform-origin)] rounded-2xl border border-line-strong bg-[#16161b] p-3 shadow-2xl shadow-black/60 data-[side=bottom]:animate-pop-in data-[side=top]:animate-pop-in-up motion-reduce:animate-none">
            <MonthGrid
              year={year}
              onYear={setYear}
              value={allTime ? "" : month}
              marked={withData}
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
      <button onClick={() => go(1)} aria-label={t("month.next")} className="grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-white/5 hover:text-ink">
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
