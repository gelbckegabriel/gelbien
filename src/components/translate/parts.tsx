"use client";

import { ArrowRight, Check, Circle, CircleAlert, CircleCheck, Loader2, Sparkles, Undo2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { isAsked, isBlank, isChanged, isKept, nameAfter, nameGroups, type NameRow } from "@/lib/translate-names";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "../icons";
import { Flag } from "../shell/language";
import { Button } from "../ui/button";
import { Collapse } from "../ui/collapse";
import { NameField } from "../ui/name-field";
import type { Review } from "./review";

const MAX = { category: 60, sub: 80, payment: 60 };

/** From one language to the other, by their flags */
export function FlagPair({ review: { from, to }, className }: { review: Review; className: string }) {
  return (
    <span aria-hidden className="inline-flex shrink-0 items-center gap-2.5">
      {from && (
        <>
          <Flag locale={from} className={className} />
          <ArrowRight className="h-4 w-4 text-gold" />
        </>
      )}
      <Flag locale={to} className={className} />
    </span>
  );
}

/** The new name, typed over where it's written. Emptied, the old one shows through: it stays. */
export function NewName({ row, review, className, pencil, locked, children }: { row: NameRow; review: Review; className?: string; pencil?: string; /** only to be read, for now */ locked?: boolean; /** after the pencil */ children?: React.ReactNode }) {
  return (
    <NameField
      value={row.to}
      placeholder={row.from}
      label={row.from}
      bad={review.clash.includes(row)}
      maxLength={MAX[row.kind]}
      tabIndex={locked ? -1 : undefined}
      onChange={(to) => review.change(row.id, to)}
      className={cn("text-base", locked && "pointer-events-none z-0", className)}
      pencil={cn(locked && "hidden", pencil)}
    >
      {children}
    </NameField>
  );
}

/** The old name beside the new one: a tap keeps it. Kept, it's the translation that's here, to go back to. */
export function OldName({ row, review, className }: { row: NameRow; review: Review; className?: string }) {
  const { t } = useI18n();
  const changed = isChanged(row);
  const other = changed ? row.from : row.offered !== row.from ? row.offered : null;
  if (other === null) return null;
  return (
    <button
      type="button"
      // the field it's beside isn't left first
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => (changed ? review.keep([row]) : review.offer([row]))}
      aria-label={t(changed ? "cfg.tr.keep" : "cfg.tr.use", { name: other })}
      title={t(changed ? "cfg.tr.keep" : "cfg.tr.use", { name: other })}
      className={cn(
        "relative z-10 flex min-w-0 items-center gap-1 rounded-md text-left text-[12.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-gold/60",
        changed ? "text-ink-3 hover:text-ink" : "text-gold hover:text-gold-bright",
        className,
      )}
    >
      {!changed && <Undo2 aria-hidden className="h-3 w-3 shrink-0" />}
      <span className="truncate">{other}</span>
    </button>
  );
}

/** Beside one the user created: its name is fine as it is. A mark to set, not one more button: there can be one on every line. */
function KeepName({ row, review }: { row: NameRow; review: Review }) {
  const { t } = useI18n();
  const kept = isKept(row);
  const Icon = kept ? CircleCheck : Circle;
  return (
    <button
      type="button"
      aria-pressed={kept}
      aria-label={t("cfg.tr.keep", { name: row.from })}
      onClick={() => (kept ? review.offer([row]) : review.keep([row]))}
      className={cn(
        // more to tap than what's drawn
        "relative flex shrink-0 items-center gap-1.5 rounded-md text-left text-[13px] outline-none transition-colors after:absolute after:-inset-x-2 after:-inset-y-3 focus-visible:ring-2 focus-visible:ring-gold/60",
        kept ? "text-gold-bright" : "text-ink-3 hover:text-ink",
      )}
    >
      <Icon aria-hidden className="h-[15px] w-[15px] shrink-0" />
      <Either first={!kept} a={t("cfg.tr.keepOne")} b={t("cfg.tr.kept")} />
    </button>
  );
}

/** One of two words, as wide as the longer: what's beside it stays where it is */
const Either = ({ first, a, b }: { first: boolean; a: string; b: string }) => (
  <span className="grid *:col-start-1 *:row-start-1">
    <span className={cn(!first && "invisible")}>{a}</span>
    <span className={cn(first && "invisible")}>{b}</span>
  </span>
);

/** Keeps all of these names as they are at once, or takes that back */
export function KeepAll({ rows, review, className }: { rows: NameRow[]; review: Review; className?: string }) {
  const { t } = useI18n();
  const open = rows.some((r) => isChanged(r) || isBlank(r));
  const label = t(rows.length > 1 ? "cfg.tr.keepEvery" : "cfg.tr.keepAll");
  const undo = t("common.undo");
  return (
    <Button size="sm" variant="secondary" aria-label={open ? label : undo} className={cn("shrink-0 text-ink-2", className)} onClick={() => (open ? review.keep(rows) : review.offer(rows))}>
      <Either first={open} a={label} b={undo} />
    </Button>
  );
}

/**
 * One the user created. The line always says what it will be called: its name now until it's typed over or the AI
 * translates it (and says so), and then the old one is over it, small. `alone`: what keeps it is somewhere else.
 */
export function OwnName({ row, review, className, alone }: { row: NameRow; review: Review; /** the name's */ className?: string; alone?: boolean }) {
  const { t } = useI18n();
  // nothing says these are in another language
  const waits = isBlank(row) && !review.upToDate;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <div className="min-w-0 flex-1">
        <Collapse show={isChanged(row)}>
          <OldName row={row} review={review} className="max-w-full leading-tight" />
        </Collapse>
        <NewName row={row} review={review} className={cn("min-h-[30px]", waits ? "[&_input]:placeholder:text-ink-2" : "[&_input]:placeholder:text-ink", className)} pencil={waits ? "text-gold" : undefined}>
          {/* typed over, it's the user's */}
          {row.by === "ai" && !row.edited && <span className="shrink-0 rounded bg-gold-soft px-1.5 text-[10px] font-semibold leading-4 tracking-normal text-gold-bright">{t("form.receipt.aiTag")}</span>}
        </NewName>
      </div>
      {!alone && <KeepName row={row} review={review} />}
    </div>
  );
}

/** The ones the user created, by category: what's in one hangs from a line in its colour */
export function OwnNames({ review }: { review: Review }) {
  return (
    <ul className="space-y-2">
      {nameGroups(review.rows).map((g) => {
        const subs = g.subs.filter(isAsked);
        if (!g.self || (!isAsked(g.self) && !subs.length)) return null;
        const look = review.look(g.self);
        return (
          <li key={g.id}>
            <div className="flex min-h-[52px] items-center gap-3">
              <CategoryIcon icon={look.icon} color={look.color} size="sm" className="h-8 w-8 rounded-[10px]" />
              {isAsked(g.self) ? <OwnName row={g.self} review={review} className="font-medium" /> : <p className="min-w-0 flex-1 truncate text-base font-medium tracking-tight text-ink">{nameAfter(g.self)}</p>}
            </div>
            {subs.length > 0 && (
              <ul className="relative pl-11">
                <span aria-hidden className="absolute bottom-2 left-[15px] top-0 w-0.5 rounded-full opacity-60" style={{ background: look.color }} />
                {subs.map((s) => (
                  <li key={s.id} className="flex min-h-[52px] items-center">
                    <OwnName row={s} review={review} />
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * What the AI is doing with the ones the user created. It goes above them, where it's read before starting to type them.
 * Once they're filled in it says so in the same place, so nothing moves.
 */
export function AiStatus({ review: { ai }, className }: { review: Review; className?: string }) {
  const { t } = useI18n();
  if (ai.status === "off" || (ai.status === "idle" && !ai.filled)) return null;
  const box = "flex min-h-[58px] items-center gap-3 rounded-xl border px-3.5 py-2 text-left text-[13.5px] leading-snug";
  if (ai.status === "failed")
    return (
      // it can be done without: said, not shouted
      <div role="alert" className={cn(box, "border-line bg-white/[0.03] text-ink-2", className)}>
        <CircleAlert aria-hidden className="h-[18px] w-[18px] shrink-0 text-bad" />
        <span className="min-w-0 flex-1">{t("cfg.tr.aiFailed", { error: ai.error ?? "" })}</span>
        <Button size="sm" variant="outline" onClick={ai.retry} className="shrink-0">
          {t("common.retry")}
        </Button>
      </div>
    );
  const running = ai.status === "running";
  const Icon = running ? Loader2 : ai.status === "set" ? Check : Sparkles;
  return (
    <p role="status" className={cn(box, "border-gold/25 bg-gold-soft text-ink", className)}>
      <Icon aria-hidden className={cn("h-[18px] w-[18px] shrink-0 text-gold-bright", running && "animate-spin")} />
      <span className="min-w-0">{running ? t("cfg.tr.aiRunning") : ai.status === "set" ? t("cfg.tr.aiSet") : t(ai.filled === 1 ? "cfg.tr.aiDoneOne" : "cfg.tr.aiDone", { count: ai.filled })}</span>
    </p>
  );
}

/** Why it can't be saved: the name two of them would have */
export function ClashLine({ review: { clash }, className }: { review: Review; className?: string }) {
  const { t } = useI18n();
  if (!clash.length) return null;
  return (
    <p role="alert" className={cn("text-[13px] text-bad", className)}>
      {t("cfg.tr.clash", { name: nameAfter(clash[0]) })}
    </p>
  );
}
