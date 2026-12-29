"use client";

import { ArrowRight, ChevronRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useStillPage } from "@/lib/use-still-page";
import { isAsked, isChanged, isOurs, nameAfter } from "@/lib/translate-names";
import { CategoryIcon } from "../icons";
import { Button } from "../ui/button";
import { Drawer } from "../ui/drawer";
import { Sheet } from "../ui/sheet";
import { AiStatus, ClashLine, FlagPair, KeepAll, OwnNames } from "./parts";
import type { Review } from "./review";

interface QuickProps {
  review: Review;
  open: boolean;
  phone: boolean;
  onClose: () => void;
  onSeeAll: () => void;
}

/**
 * After the language changes, from "Review" in the message that offers it: a few of the names as they'd be, the ones only the user can translate, and one
 * button for all of them. Checking every name is `NameList`, one tap away.
 */
export function QuickReview({ review, open, phone, onClose, onSeeAll }: QuickProps) {
  const { t } = useI18n();
  const title = t("cfg.tr.ask");
  // names are typed in it, and only a Sheet does this by itself
  useStillPage(open && phone);
  const flags = <FlagPair review={review} className="h-[34px] w-[34px]" />;
  const save = (
    <Button variant="primary" size={phone ? "lg" : "md"} onClick={review.save} disabled={!review.canSave} className={phone ? "w-full short:w-auto short:grow short:px-3" : "px-7"}>
      {review.saving ? t("common.saving") : t(review.ai.status === "running" ? "cfg.tr.noWait" : "cfg.tr.go")}
    </Button>
  );
  const notNow = (
    <Button variant="ghost" onClick={onClose} disabled={review.saving} className={phone ? "w-full short:w-auto short:grow short:px-3" : undefined}>
      {t("cfg.tr.notNow")}
    </Button>
  );
  if (phone)
    return (
      <Drawer
        open={open}
        onOpenChange={(o) => !o && onClose()}
        title={t("cfg.tr.title")}
        header={flags}
        footer={
          <>
            <ClashLine review={review} className="mb-2.5 text-center" />
            {/* side by side where there's little height for what they're about */}
            <div className="flex flex-wrap items-center gap-1">
              {save}
              {notNow}
            </div>
          </>
        }
      >
        <Question title={title} review={review} onSeeAll={onSeeAll} />
      </Drawer>
    );
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={t("cfg.tr.title")}
      header={flags}
      footer={
        <div className="flex items-center justify-end gap-2">
          <ClashLine review={review} className="mr-auto" />
          {notNow}
          {save}
        </div>
      }
    >
      <Question title={title} review={review} onSeeAll={onSeeAll} />
    </Sheet>
  );
}

const SHOWN = 3;

function Question({ title, review, onSeeAll }: { title: string; review: Review; onSeeAll: () => void }) {
  const { t } = useI18n();
  const { rows, count } = review;
  const ready = rows.filter((r) => isOurs(r) && isChanged(r));
  // the categories say it best; with none of them changing, whatever does
  const categories = ready.filter((r) => r.kind === "category");
  const examples = categories.length ? categories : ready;
  const more = examples.length - SHOWN;
  const own = rows.filter(isAsked);
  return (
    <>
      <div className="pb-4 text-center">
        <h3 className="text-balance text-[21px] font-semibold leading-tight tracking-tight text-ink">{title}</h3>
        <p className="mt-1.5 text-pretty text-[15px] leading-snug text-ink-2">
          {t(count === 1 ? "cfg.tr.readyOne" : "cfg.tr.ready", { count })} {ready.some((r) => r.kind === "payment") && t("cfg.tr.readyPay")}
        </p>
        <AiStatus review={review} className="mt-3.5" />
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-white/[0.02]">
        <ul className="py-1.5">
          {examples.slice(0, SHOWN).map((r) => {
            const look = review.look(r);
            return (
              <li key={r.id} className="flex items-center gap-3 px-3.5 py-2 text-[15px]">
                <CategoryIcon icon={look.icon} color={look.color} size="sm" className="h-[34px] w-[34px] rounded-[10px]" />
                <span className="min-w-0 truncate text-ink-3">{r.from}</span>
                <ArrowRight aria-hidden className="h-3.5 w-3.5 shrink-0 text-ink-3" />
                <span className="max-w-[65%] shrink-0 truncate font-medium text-ink">{nameAfter(r)}</span>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          onClick={onSeeAll}
          className="flex min-h-11 w-full items-center justify-between gap-3 border-t border-line px-3.5 text-[13.5px] text-ink-2 outline-none transition-colors hover:bg-white/[0.03] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/60"
        >
          <span>{more > 0 && t("cfg.tr.more", { count: more })}</span>
          <span className="flex items-center gap-0.5 font-medium text-gold-bright">
            {t("cfg.tr.seeAll")} <ChevronRight aria-hidden className="h-4 w-4" />
          </span>
        </button>
      </div>
      {own.length > 0 && (
        <section className="pt-5">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h4 className="text-[15px] font-medium leading-snug text-ink">{t(own.length === 1 ? "cfg.tr.mineOne" : "cfg.tr.mine", { count: own.length })}</h4>
            {own.length > 1 && <KeepAll rows={own} review={review} />}
          </div>
          <OwnNames review={review} />
          <p className="mt-2.5 text-[13px] text-ink-3">{t("cfg.tr.blank")}</p>
        </section>
      )}
    </>
  );
}
