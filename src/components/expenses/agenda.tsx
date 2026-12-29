"use client";

import { Paperclip, Repeat, Split } from "lucide-react";
import { AnimatePresence, motion, type Variants } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PRIORITY_COLORS } from "@/components/charts/kit";
import { CategoryIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { MONEY_IN_LOOK, REST_COLOR } from "@/lib/defaults";
import { useI18n } from "@/lib/i18n";
import { EASE_OUT, FOLD_AWAY, FOLD_PACE, UNFOLD } from "@/lib/motion";
import { PRIORITIES, type Category, type MoneyIn, type Transaction } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { cn, dayOf, monthOf, round2, sum, todayISO } from "@/lib/utils";
import { isLanding, LANDS } from "../entry/tear-off";
import { isTurning } from "../shell/page-turn";
import { atOnce, isSliding } from "../slide-over";

const PAGE = 120;

/** Where a day starts on the page (the day strip scrolls there) */
export const dayId = (date: string) => `day-${date}`;

/**
 * The expenses as an agenda: each day's date down the side, its money in and expenses beside it. Largest
 * first has no days, so there each row says its own.
 */
export function Agenda({
  rows,
  ins,
  transactions,
  categories,
  byAmount,
  scope,
  limit,
  onMore,
}: {
  /** sorted */
  rows: Transaction[];
  ins: MoneyIn[];
  /** every expense, filtered or not: to tell whether all the parts of a split purchase are listed */
  transactions: Transaction[];
  categories: Map<string, Category>;
  byAmount: boolean;
  /** "YYYY-MM", or with its months as headings: "YYYY" or "all" */
  scope: string;
  limit: number;
  onMore: (limit: number) => void;
}) {
  const { f } = useI18n();
  const allTime = scope === "all";
  const oneMonth = scope.length === 7;
  // the first ones come in as the page does; any after that, by themselves
  const arrived = useRef(false);
  useEffect(() => {
    arrived.current = true;
  }, []);
  // parts per split purchase: a purchase shows as one row when all of its parts are listed
  const groupSize = useMemo(() => {
    const m = new Map<string, number>();
    for (const tx of transactions) if (tx.group) m.set(tx.group, (m.get(tx.group) ?? 0) + 1);
    return m;
  }, [transactions]);
  const visible = rows.slice(0, limit);
  const left = rows.length - visible.length;

  const days = useMemo(() => {
    const shown = rows.slice(0, limit);
    if (byAmount) return [{ date: "", items: shown, ins }];
    // while more expenses wait behind "show more", money in older than the last one shown waits too
    const oldest = rows.length > limit ? (shown.at(-1)?.date ?? "") : "";
    const map = new Map<string, { items: Transaction[]; ins: MoneyIn[] }>();
    const day = (date: string) => map.get(date) ?? map.set(date, { items: [], ins: [] }).get(date)!;
    for (const tx of shown) day(tx.date).items.push(tx);
    for (const m of ins) if (m.date >= oldest) day(m.date).ins.push(m);
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([date, d]) => ({ date, ...d }));
  }, [rows, ins, byAmount, limit]);

  // A split purchase shows as one row when all of its parts are in the list (a category
  // filter can leave only some — those show on their own).
  const purchases = (items: Transaction[]) => {
    const out: Transaction[][] = [];
    const done = new Set<string>();
    for (const tx of items) {
      const size = tx.group ? (groupSize.get(tx.group) ?? 0) : 0;
      if (size > 1) {
        if (done.has(tx.group)) continue;
        const parts = items.filter((x) => x.group === tx.group);
        if (parts.length === size) {
          done.add(tx.group);
          out.push(parts);
          continue;
        }
      }
      out.push([tx]);
    }
    return out;
  };

  /** The one thing on a day, when there's just one */
  const onlyOn = (d: (typeof days)[number]) => {
    const ids = [...d.ins.map((m) => m.id), ...purchases(d.items).map(homeOf)];
    return ids.length === 1 ? ids[0] : undefined;
  };

  const today = todayISO();
  // only said on the row when the days aren't down the side
  const dateOf = (date: string) => (!byAmount ? "" : allTime ? `${f.dateShort(date)}, ${date.slice(0, 4)}` : f.dateShort(date));
  const list = (d: (typeof days)[number]) => (
    <ul className="min-w-0 flex-1">
      <AnimatePresence initial={false}>
        {d.ins.map((m) => (
          <Line key={m.id} id={m.id}>
            <InRow m={m} date={dateOf(m.date)} />
          </Line>
        ))}
        {purchases(d.items).map((txs) => (
          <Line key={homeOf(txs)} id={homeOf(txs)}>
            <ExpenseRow txs={txs} date={dateOf(txs[0].date)} category={categories.get(txs[0].category)} />
          </Line>
        ))}
      </AnimatePresence>
    </ul>
  );

  return (
    <div>
      {byAmount ? (
        list(days[0])
      ) : (
        // (another month is another list)
        <AnimatePresence key={scope}>
          {days.flatMap((d, i) => [
            !oneMonth && (i === 0 || monthOf(days[i - 1].date) !== monthOf(d.date)) && (
              <motion.h2 key={monthOf(d.date)} initial={isSliding() ? false : CLOSED} animate={OPEN} variants={GOING} exit="rowGone" transition={UNFOLD} className="overflow-clip text-sm font-medium text-ink-2">
                <span className={cn("block pb-2", i > 0 && "pt-7")}>{f.monthLong(monthOf(d.date))}</span>
              </motion.h2>
            ),
            <Day
              key={d.date}
              arrived={arrived}
              id={dayId(d.date)}
              label={f.dayLong(d.date)}
              place={i}
              only={onlyOn(d)}
              className="flex scroll-mt-[calc(env(safe-area-inset-top)+4.5rem)] gap-4 border-t border-line py-2 lg:gap-6"
            >
              {/* stays in view beside a long day */}
              <div aria-hidden className="sticky top-[calc(env(safe-area-inset-top)+5rem)] w-8 shrink-0 self-start pb-1 pt-2.5 text-center">
                <span className={cn("block text-xl font-semibold leading-none tabular-nums", d.date === today ? "text-gold-bright" : "text-ink")}>{dayOf(d.date)}</span>
                <span className="mt-1 block text-[11px] leading-none text-ink-3">{weekday(d.date, f.weekday)}</span>
              </div>
              {list(d)}
            </Day>,
          ])}
        </AnimatePresence>
      )}
      {left > 0 && (
        <div className="flex justify-center pt-4">
          <Button onClick={() => atOnce(() => onMore(limit + PAGE))}>
            +{Math.min(PAGE, left)} · {left}
          </Button>
        </div>
      )}
    </div>
  );
}

/** What a purchase's row goes by: a split one's parts share it */
const homeOf = (txs: Transaction[]) => (txs.length > 1 ? txs[0].group : txs[0].id);

/** What comes and goes in the list, both the same way */
const CLOSED = { opacity: 0, height: 0 };
const OPEN = { opacity: 1, height: "auto" };
const PADS = { paddingTop: 0, paddingBottom: 0 };
// read as they start closing: with the sand, or another month, they're simply gone
const GOING: Variants = {
  rowGone: () => ({ ...CLOSED, transition: isSliding() ? { duration: 0 } : FOLD_AWAY }),
  dayGone: () => ({ ...CLOSED, ...PADS, transition: isSliding() ? { duration: 0 } : { ...FOLD_AWAY, paddingTop: FOLD_PACE, paddingBottom: FOLD_PACE } }),
};

/** One just saved: its place opens at once, and what's on it shows as its ticket lands there (tearTicket) */
const OPENS = { duration: 0.28, ease: EASE_OUT };
const LANDING = { height: OPENS, paddingTop: OPENS, paddingBottom: OPENS, opacity: { delay: LANDS, duration: 0.25 } };

function Line({ id, children }: { id: string; children: React.ReactNode }) {
  const [lands] = useState(() => isLanding(id));
  return (
    <motion.li
      data-home={id}
      className="rounded-xl [overflow-y:clip]"
      initial={!lands && isSliding() ? false : CLOSED}
      animate={OPEN}
      variants={GOING}
      exit="rowGone"
      transition={lands ? LANDING : UNFOLD}
    >
      {children}
    </motion.li>
  );
}

/**
 * A day of the list. It comes in as the page does the first time (never again when the page comes back, like the cards),
 * and after that opens and folds away like a row; one that's there for what was just saved (`only`) opens for it.
 */
function Day({ arrived, id, label, place, only, className, children }: { arrived: React.RefObject<boolean>; id: string; label: string; /** how far down the list */ place: number; /** the one thing on it */ only?: string; className: string; children: React.ReactNode }) {
  const [lands] = useState(() => !!only && isLanding(only));
  const [opens] = useState(() => lands || arrived.current);
  const box = useRef<HTMLElement>(null);
  const risen = useRef(false);
  useLayoutEffect(() => {
    if (risen.current) return;
    risen.current = true;
    // (another month slides in whole)
    if (opens || isSliding() || isTurning() || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    box.current?.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 320, delay: Math.min(place, 10) * 30, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" });
  }, [opens, place]);
  return (
    <motion.section
      ref={box}
      id={id}
      aria-label={label}
      initial={opens && (lands || !isSliding()) ? { ...CLOSED, ...PADS } : false}
      animate={{ ...OPEN, paddingTop: 8, paddingBottom: 8 }}
      variants={GOING}
      exit="dayGone"
      transition={lands ? LANDING : { ...UNFOLD, paddingTop: FOLD_PACE, paddingBottom: FOLD_PACE }}
      className={cn(className, "[overflow-y:clip]")}
    >
      {children}
    </motion.section>
  );
}

const weekday = (date: string, name: (i: number) => string) => {
  const [y, m, d] = date.split("-").map(Number);
  return name(new Date(y, m - 1, d).getDay()).replace(".", "");
};

function Row({
  icon,
  color,
  title,
  marks,
  details,
  amount,
  dot,
  className,
  onClick,
}: {
  icon: string;
  color: string;
  title: string;
  marks?: React.ReactNode;
  details: string[];
  amount: string;
  /** the priority's colour, just before the amount */
  dot?: { color: string; label: string };
  className?: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="group/row -mx-2.5 flex w-[calc(100%+1.25rem)] items-center gap-3 rounded-xl px-2.5 py-2 text-left outline-none transition-colors hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      <span className="shrink-0 transition-[scale] duration-200 ease-out group-hover/row:scale-110 motion-reduce:transition-none">
        <CategoryIcon icon={icon} color={color} size="sm" className="max-lg:h-8 max-lg:w-8 max-lg:rounded-[10px]" />
      </span>
      {/* wide enough for two columns, the details line up beside the names */}
      <span className="min-w-0 flex-1 xl:grid xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] xl:items-center xl:gap-5">
        <span className="flex items-center gap-1.5 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0 [&_svg]:text-ink-3">
          <span className="truncate text-[15px] leading-5 text-ink lg:text-sm">{title}</span>
          {marks}
        </span>
        {/* what the name already says isn't said twice */}
        <span className="block truncate text-xs leading-4 text-ink-3 xl:text-[13px]">{details.filter((d) => d && d !== title).join(" · ")}</span>
      </span>
      <span className={cn("shrink-0 text-right text-[15px] font-medium tabular-nums text-ink lg:text-sm xl:min-w-28", className)}>{amount}</span>
      {/* right after the amount, in one column down the list: the same slot, empty for money in */}
      <span className="-ml-1.5 flex w-2 shrink-0 justify-center" title={dot?.label}>
        {dot && (
          <>
            <span className="h-2 w-2 rounded-full" style={{ background: dot.color }} />
            <span className="sr-only">{dot.label}</span>
          </>
        )}
      </span>
    </button>
  );
}

function InRow({ m, date }: { m: MoneyIn; date: string }) {
  const { t, f } = useI18n();
  const openExpense = useUi((s) => s.openExpense);
  const kind = t(`in.kind.${m.kind}`);
  const goes = m.goes.map((g) => g.category).filter(Boolean).join(", ");
  return (
    <Row
      {...MONEY_IN_LOOK[m.kind]}
      title={m.description || m.from || kind}
      details={[date, kind, m.from, goes ? `→ ${goes}` : ""]}
      amount={`+${f.money(m.amount)}`}
      className="text-extra"
      onClick={() => openExpense({ editingIn: m })}
    />
  );
}

/** One purchase: a single expense, or all the parts of a split one */
/** One colour, or several as even slices */
const sharedOut = (colors: string[]) => (colors.length === 1 ? colors[0] : `conic-gradient(${colors.map((c, i) => `${c} ${(i * 360) / colors.length}deg ${((i + 1) * 360) / colors.length}deg`).join(", ")})`);

function ExpenseRow({ txs, date, category }: { txs: Transaction[]; date: string; category?: Category }) {
  const { t, f } = useI18n();
  const openExpense = useUi((s) => s.openExpense);
  const [tx] = txs;
  const split = txs.length > 1;
  const total = round2(sum(txs, (x) => x.amount));
  const priorities = PRIORITIES.filter((p) => txs.some((x) => x.priority === p));
  return (
    <Row
      icon={category?.icon ?? "Package"}
      color={category?.color ?? REST_COLOR}
      title={
        split
          ? tx.merchant || txs.map((x) => x.description).filter(Boolean).join(", ") || tx.category
          : tx.description || tx.merchant || tx.subcategory || tx.category
      }
      marks={
        <>
          {tx.recurring && <Repeat aria-label={t("exp.recurring")} />}
          {tx.group && <Split aria-label={t("exp.split")} />}
          {tx.receiptUrl && <Paperclip aria-label={t("exp.receipt")} />}
        </>
      }
      details={split ? [date, txs.map((x) => x.category).join(" + ")] : [date, tx.subcategory || tx.category, tx.merchant]}
      amount={total < 0 ? f.moneySigned(-total) : f.money(total)}
      // each part of a split purchase has its own: the dot is shared out among the ones there are
      dot={{ color: sharedOut(priorities.map((p) => PRIORITY_COLORS[p])), label: `${t("form.priority")}: ${priorities.map((p) => t(`priority.${p}`)).join(", ")}` }}
      className={total < 0 ? "text-good" : undefined}
      onClick={() => openExpense({ editing: tx })}
    />
  );
}
