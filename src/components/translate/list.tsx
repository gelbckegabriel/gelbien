"use client";

import { ChevronDown } from "lucide-react";
import { useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { isAsked, isBlank, isChanged, isOurs, nameAfter, nameGroups, rowsOf, type NameGroup, type NameRow } from "@/lib/translate-names";
import type { PaymentStyle } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "../icons";
import { Button } from "../ui/button";
import { Collapse } from "../ui/collapse";
import { Sheet } from "../ui/sheet";
import { AiStatus, ClashLine, FlagPair, KeepAll, NewName, OldName, OwnName, OwnNames } from "./parts";
import type { Review } from "./review";

/** the payment methods aren't a category, so they have no look of their own */
const PAYMENTS: PaymentStyle = { icon: "CreditCard", color: "#d9b45f" };
const lookOf = (review: Review, g: NameGroup) => (g.self ? review.look(g.self) : PAYMENTS);

/**
 * Every name and what it becomes, by category, the ones that wait for the user first. Any of them is changed where it's
 * written, and a tap on the old one keeps it. Phones: each category opens in place. Larger screens: the one picked is
 * beside the list.
 */
export function NameList({ review, open, phone, onClose }: { review: Review; open: boolean; phone: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { count, saving } = review;
  const blank = review.rows.filter(isBlank).length;
  const groups = nameGroups(review.rows);
  const save = (
    <Button variant="primary" size={phone ? "lg" : "md"} onClick={review.save} disabled={!review.canSave} className={phone ? "w-full" : "px-6"}>
      {saving ? t("common.saving") : review.ai.status === "running" ? t("cfg.tr.noWait") : count === 0 ? t("cfg.tr.go") : t(count === 1 ? "cfg.tr.goOne" : "cfg.tr.goAll", { count })}
    </Button>
  );
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={t("cfg.tr.title")}
      wide
      className="sm:max-w-[940px]"
      description={
        groups.length > 0 && (
          <span className="flex items-center gap-3 pt-0.5">
            <FlagPair review={review} className="h-6 w-6" />
            {review.upToDate ? (
              <span className="text-ink-2">{t("cfg.tr.none")}</span>
            ) : (
              <span className="text-ink-2">
                {t(count === 1 ? "cfg.tr.countOne" : "cfg.tr.count", { count })}
                {blank > 0 && <span className="text-gold-bright"> · {t(blank === 1 ? "cfg.tr.needOne" : "cfg.tr.need", { count: blank })}</span>}
              </span>
            )}
          </span>
        )
      }
      footer={
        phone ? (
          <div className="grid gap-2">
            <ClashLine review={review} className="text-center" />
            {save}
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2">
            {/* said once, for all of them */}
            <div className="mr-auto min-w-0 pr-4 text-pretty">
              {review.clash.length ? <ClashLine review={review} /> : blank ? <BlankNote review={review} /> : groups.length > 0 && <p className="text-[13px] text-ink-3">{t("cfg.tr.hint")}</p>}
            </div>
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              {t("cfg.tr.notNow")}
            </Button>
            {save}
          </div>
        )
      }
    >
      {groups.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-3">{t("cfg.tr.none")}</p>
      ) : phone ? (
        <InPlace review={review} groups={groups} />
      ) : (
        <SideBySide review={review} groups={groups} />
      )}
    </Sheet>
  );
}

function BlankNote({ review, className }: { review: Review; className?: string }) {
  const { t } = useI18n();
  return (
    <p className={cn("text-[13px] text-ink-3", className)}>
      {t("cfg.tr.blank")} {review.ai.status === "off" && t("cfg.tr.noAi")}
    </p>
  );
}

function InPlace({ review, groups }: { review: Review; groups: NameGroup[] }) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<string | null>(null);
  const own = review.rows.filter(isAsked);
  // the ones asked about are in their own section
  const ready = groups.map((g) => ({ ...g, subs: g.subs.filter(isOurs) })).filter((g) => (g.self && isOurs(g.self)) || g.subs.length);
  return (
    <>
      {own.length > 0 && (
        <section className="pb-6">
          <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
            <h3 className="text-[15px] font-medium text-ink">{t("cfg.tr.own")}</h3>
            {own.length > 1 && <KeepAll rows={own} review={review} />}
          </div>
          <AiStatus review={review} className="mb-2.5" />
          <div className="rounded-2xl border border-gold/35 bg-gold/[0.05] px-3 py-2">
            <OwnNames review={review} />
          </div>
          <BlankNote review={review} className="mt-2.5" />
        </section>
      )}
      {ready.length > 0 && (
        <section>
          <h3 className="text-[15px] font-medium text-ink">{t("cfg.tr.others")}</h3>
          <p className="mb-1.5 text-[13px] text-ink-3">{t("cfg.tr.hint")}</p>
          <ul className="-mx-2">
            {ready.map((g) => (
              <InPlaceGroup key={g.id} g={g} review={review} open={picked === g.id} onToggle={() => setPicked(picked === g.id ? null : g.id)} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function InPlaceGroup({ g, review, open, onToggle }: { g: NameGroup; review: Review; open: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  const row = useRef<HTMLLIElement>(null);
  const look = lookOf(review, g);
  const name = g.self ? nameAfter(g.self) : t("cfg.payments.title");
  const editable = g.self && isOurs(g.self) ? g.self : null;
  const clash = rowsOf(g).some((r) => review.clash.includes(r));
  return (
    <li ref={row} className="scroll-mb-3">
      <div className="relative flex min-h-14 items-center gap-3 px-2">
        <CategoryIcon icon={look.icon} color={look.color} className="h-[38px] w-[38px]" />
        <div className="min-w-0 flex-1 leading-tight">
          {editable ? (
            <NewName row={editable} review={review} locked={!open} className="font-medium" />
          ) : (
            <p className="truncate text-base font-medium text-ink">{name}</p>
          )}
          {editable && (open ? <OldName row={editable} review={review} className="min-h-6" /> : isChanged(editable) && <p className="truncate text-[12.5px] text-ink-3">{editable.from}</p>)}
        </div>
        {g.subs.length > 0 && <span className={cn("shrink-0 text-[13px] tabular-nums", clash ? "text-bad" : "text-ink-3")}>{g.subs.length}</span>}
        <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 transition-transform duration-300", clash ? "text-bad" : "text-ink-3", open && "rotate-180")} />
        {/* the whole row; open, its names lie over it */}
        <button type="button" aria-expanded={open} aria-label={name} onClick={onToggle} className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/60" />
      </div>
      <Collapse show={open} onOpened={() => row.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })}>
        <div className="relative pb-3 pl-[58px] pr-2">
          <span aria-hidden className="absolute bottom-4 left-[26px] top-1 w-0.5 rounded-full opacity-60" style={{ background: look.color }} />
          <ul>
            {g.subs.map((s) => (
              <li key={s.id} className="flex min-h-11 items-center justify-between gap-3">
                {/* it's the new one that has to be read: the old one gives way */}
                <NewName row={s} review={review} className="max-w-[70%] shrink-0" pencil="hidden group-focus-within/name:block" />
                <OldName row={s} review={review} className="min-h-10" />
              </li>
            ))}
          </ul>
          <KeepAll rows={rowsOf(g).filter(isOurs)} review={review} className="mt-1.5" />
        </div>
      </Collapse>
    </li>
  );
}

function SideBySide({ review, groups }: { review: Review; groups: NameGroup[] }) {
  const { t } = useI18n();
  const waits = (g: NameGroup) => rowsOf(g).some(isAsked);
  const ordered = [...groups.filter(waits), ...groups.filter((g) => !waits(g))];
  const [picked, setPicked] = useState(ordered[0].id);
  const shown = ordered.find((g) => g.id === picked) ?? ordered[0];
  return (
    <div className="-mx-6 -mb-5 flex h-[min(31rem,calc(90dvh-11.5rem))] flex-col border-t border-line">
      {/* about all of them, so over both sides, whichever category is open */}
      <AiStatus review={review} className="min-h-12 shrink-0 rounded-none border-0 border-b px-6" />
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,3fr)_minmax(0,7fr)]">
        <ul className="overflow-y-auto overscroll-contain border-r border-line p-3">
          {ordered.map((g) => {
            const look = lookOf(review, g);
            const on = g === shown;
            const blank = !review.upToDate && rowsOf(g).some(isBlank);
            const clash = rowsOf(g).some((r) => review.clash.includes(r));
            return (
              <li key={g.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked(g.id)}
                  className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-[7px] text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-gold/60", on ? "bg-gold-soft" : "hover:bg-white/5")}
                >
                  <CategoryIcon icon={look.icon} color={look.color} size="sm" className="h-[34px] w-[34px] rounded-[10px]" />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className={cn("block truncate text-[14.5px] font-medium", clash ? "text-bad" : on ? "text-gold-bright" : "text-ink")}>{g.self ? nameAfter(g.self) : t("cfg.payments.title")}</span>
                    {blank ? <span className="block text-[12.5px] text-gold">{t("cfg.tr.needs")}</span> : g.self && isChanged(g.self) && <span className="block truncate text-[12.5px] text-ink-3">{g.self.from}</span>}
                  </span>
                  <span className="shrink-0 text-[13px] tabular-nums text-ink-3">{g.subs.length || ""}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {/* its own scroll goes with the category */}
        <div key={shown.id} className="overflow-y-auto overscroll-contain px-7 py-6">
          <Panel g={shown} review={review} />
        </div>
      </div>
    </div>
  );
}

function Panel({ g, review }: { g: NameGroup; review: Review }) {
  const { t } = useI18n();
  const look = lookOf(review, g);
  const subs = [...g.subs.filter(isAsked), ...g.subs.filter(isOurs)];
  const names = rowsOf(g).filter((r) => isAsked(r) || isOurs(r));
  // one name, with its own "Keep" on its line: a button for all of them would be the same one twice
  const onlyOwn = names.length === 1 && names[0].kind === "sub" && isAsked(names[0]);
  return (
    <>
      <div className="mb-3 flex min-h-[60px] items-center gap-4">
        <CategoryIcon icon={look.icon} color={look.color} size="lg" className="h-[52px] w-[52px] [&>svg]:h-6 [&>svg]:w-6" />
        <div className="min-w-0 flex-1">
          {g.self ? <Pair row={g.self} review={review} big /> : <p className="text-[24px] font-semibold tracking-tight text-ink">{t("cfg.payments.title")}</p>}
        </div>
        {!onlyOwn && <KeepAll rows={names} review={review} />}
      </div>
      <ul className="grid gap-x-9 md:grid-cols-2">
        {subs.map((s) => (
          <li key={s.id} className="flex min-h-[66px] min-w-0 flex-col justify-center border-b border-line">
            <Pair row={s} review={review} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** The old name over the new one */
function Pair({ row, review, big }: { row: NameRow; review: Review; big?: boolean }) {
  if (isAsked(row)) return <OwnName row={row} review={review} alone={big} className={big ? "text-[24px] font-semibold leading-tight" : "sm:text-[15.5px]"} />;
  // a category that's called the same, with something in it that isn't
  if (!isOurs(row)) return <p className="truncate text-[24px] font-semibold tracking-tight text-ink">{row.from}</p>;
  return (
    <>
      <OldName row={row} review={review} className="max-w-full" />
      <NewName row={row} review={review} className={big ? "text-[24px] font-semibold leading-tight" : "text-[15.5px]"} pencil={cn("opacity-60 group-focus-within/name:opacity-100 group-hover/name:opacity-100", big && "h-4 w-4")} />
    </>
  );
}
