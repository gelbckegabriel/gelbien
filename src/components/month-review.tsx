"use client";

import { ArrowRight, ClipboardCheck, Repeat, Target, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useDataset, useMutate } from "@/lib/data/hooks";
import { useI18n } from "@/lib/i18n";
import { readLocal, writeLocal } from "@/lib/local";
import { FOLD_AWAY, REVEAL } from "@/lib/motion";
import { monthReview, planWith, type LimitChange, type ReviewNote } from "@/lib/review";
import type { Dataset } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { askToLeave, hasUnsaved } from "@/lib/unsaved";
import { addMonths, cn, currentMonth, dayOf, monthOf, round2, sum, todayISO } from "@/lib/utils";
import { ReviewDifferences } from "./review/differences";
import { ReviewHead, useVerdict } from "./review/head";
import { ReviewLimits } from "./review/limits";
import { ReviewPriorities } from "./review/priorities";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/misc";
import { Sheet } from "./ui/sheet";

/** The review sheet, opened from the dashboard prompt or the budget page (see useUi().openReview). */
export function MonthReviewSheet() {
  const { open, month } = useUi((s) => s.review);
  const close = useUi((s) => s.closeReview);
  const { data } = useDataset();
  if (!data) return null;
  return <Review key={`${month}|${open}`} ds={data} month={month} open={open} onClose={close} />;
}

/**
 * A finished month, in one look: how it went (one amount), what made the difference with the plan (each category's part of
 * it, with its why a tap away), and what to change in the next one, done right here.
 */
function Review({ ds, month, open, onClose }: { ds: Dataset; month: string; open: boolean; onClose: () => void }) {
  const { t, f } = useI18n();
  const router = useRouter();
  const mutate = useMutate();
  const setMonth = useUi((s) => s.setMonth);
  const r = useMemo(() => monthReview(ds, month), [ds, month]);
  const [taken, setTaken] = useState<string[]>([]);
  const [only, setOnly] = useState(false);
  const { next } = r;
  const changes = next.changes.filter((c) => taken.includes(c.category));

  const go = (href: string, m: string) => {
    const run = () => {
      onClose();
      setMonth(m);
      router.push(href);
    };
    if (hasUnsaved()) askToLeave(run);
    else run();
  };
  const save = () => {
    const plan = planWith(ds, next.month, changes, only);
    mutate.mutate({ op: "saveBudget", month: plan.month, lines: plan.lines, income: null });
    toast.success(plan.month === "default" ? t("budget.saved") : t("review.savedPlan", { month: f.monthName(next.month) }), {
      description: changes.map((c) => `${c.category} ${f.amount(c.to)}`).join(" · "),
      action: { label: t("common.undo"), onClick: () => mutate.mutate({ op: "saveBudget", month: plan.month, lines: plan.before, income: null }) },
    });
    onClose();
  };

  const planIt = () => go("/budget?side=plan", next.month);
  const nothing = r.count === 0;
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={t("review.title", { month: f.monthLong(month) })}
      wide
      className="sm:max-w-[900px]"
      footer={
        <div className="flex items-center gap-2 sm:justify-end">
          {!next.open ? (
            <Button variant="primary" size="lg" className="flex-1 sm:flex-none sm:px-6" onClick={() => go("/expenses", month)}>
              {t("review.seeExpenses")}
            </Button>
          ) : changes.length > 0 ? (
            <>
              <Button variant="ghost" size="lg" onClick={planIt}>
                {t("review.wholePlan")}
              </Button>
              <Button variant="primary" size="lg" className="flex-1 sm:flex-none sm:px-6" onClick={save}>
                {t(changes.length === 1 ? "review.saveOne" : "review.saveMany", { n: changes.length })}
              </Button>
            </>
          ) : (
            <Button variant="primary" size="lg" className="flex-1 sm:flex-none sm:px-6" onClick={planIt}>
              {t("review.planNext", { month: f.monthName(next.month) })}
            </Button>
          )}
        </div>
      }
    >
      {nothing ? (
        <EmptyState icon={<ClipboardCheck className="h-6 w-6" />} title={t("review.empty", { month: f.monthLong(month) })} />
      ) : (
        <>
          <ReviewHead r={r} />
          {/* side by side: the month at the left, what to do about it at the right, over how much of it was needed */}
          <div className="mt-7 grid grid-cols-1 items-start gap-x-10 gap-y-8 md:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] md:grid-rows-[auto_1fr]">
            <ReviewDifferences r={r} onExpenses={(category) => go(`/expenses?category=${encodeURIComponent(category)}`, month)} className="md:row-span-2" />
            <ReviewPriorities by={r.byPriority} className={cn("md:col-start-2", next.open && "md:row-start-2")} />
            {next.open && (
              <section className="md:col-start-2 md:row-start-1">
                <ReviewLimits
                  next={next}
                  reviewed={r.planned > 0}
                  taken={taken}
                  onTake={(category) => setTaken((now) => (now.includes(category) ? now.filter((x) => x !== category) : [...now, category]))}
                  after={next.left === null ? null : round2(next.left - moreOf(changes))}
                  only={only || next.isOverride}
                  onOnly={next.isOverride ? undefined : setOnly}
                />
                <Notes notes={r.notes} go={(href) => go(href, next.month)} />
              </section>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}

/** What some changes add to the plan */
const moreOf = (changes: LimitChange[]) => sum(changes, (c) => c.to - c.from);

const NOTE = { goal: { icon: Target, href: "/goals" }, subscriptions: { icon: Repeat, href: "/budget?side=month" }} as const;

/** What else is worth doing, each a line that opens where it's done */
function Notes({ notes, go }: { notes: ReviewNote[]; go: (href: string) => void }) {
  const { t, f } = useI18n();
  if (!notes.length) return null;
  const words = (n: ReviewNote): [string, string?] =>
    n.kind === "goal"
      ? [t("review.n.goal")]
      : [t("review.n.subs", { amount: f.amount(n.monthly) }), n.names.join(", ")];
  return (
    <ul className="-mx-2 mt-2 border-t border-line/70 pt-2">
      {notes.map((n) => {
        const { icon: Icon, href } = NOTE[n.kind];
        const [title, body] = words(n);
        return (
          <li key={n.kind}>
            <button type="button" onClick={() => go(href)} className="group/note flex min-h-[52px] w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left outline-none transition-colors hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-gold/60">
              <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gold-soft text-gold">
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm leading-snug text-ink">{title}</span>
                {body && <span className="block truncate text-[12.5px] leading-snug text-ink-3">{body}</span>}
              </span>
              <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-ink-3 transition-[translate,color] group-hover/note:translate-x-0.5 group-hover/note:text-ink" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// The prompt shows in the first days of a month, for the month that just ended, until opened or dismissed.
const SEEN_KEY = "gelbien.review.seen";
const PROMPT_DAYS = 10;

export function ReviewPrompt({ ds, className }: { ds: Dataset; className?: string }) {
  const { t, f } = useI18n();
  const say = useVerdict();
  const openReview = useUi((s) => s.openReview);
  const [seen, setSeen] = useState(() => readLocal(SEEN_KEY));
  const last = addMonths(currentMonth(), -1);
  const show = dayOf(todayISO()) <= PROMPT_DAYS && seen !== last && ds.transactions.some((x) => monthOf(x.date) === last);

  const r = useMemo(() => (show ? monthReview(ds, last) : null), [show, ds, last]);

  const markSeen = () => {
    writeLocal(SEEN_KEY, last);
    setSeen(last);
  };

  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0, transition: FOLD_AWAY }} transition={REVEAL} className={cn("overflow-hidden", className)}>
          <div className="flex flex-col gap-3 rounded-2xl border border-gold/30 bg-gradient-to-r from-gold/15 to-gold/[0.03] p-4 sm:flex-row sm:items-center">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold-soft text-gold">
              <ClipboardCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ink">{t("review.prompt", { month: f.monthName(last) })}</p>
              {/* how it went, before it's even opened */}
              {r && (
                <p className="tabular text-[13px] text-ink-2">
                  {say(r).label} <span className="font-medium text-ink">{f.amount(r.verdict.amount)}</span>
                  {say(r).better && <span className={say(r).good ? "text-good" : "text-warn"}> · {say(r).better}</span>}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  markSeen();
                  openReview(last);
                }}
              >
                {t("review.open")}
              </Button>
              <button onClick={markSeen} className="grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-white/5 hover:text-ink" aria-label={t("ci.later")} title={t("ci.later")}>
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
