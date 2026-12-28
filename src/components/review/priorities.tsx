"use client";

import { useI18n } from "@/lib/i18n";
import type { MonthReview } from "@/lib/review";
import { PRIORITIES } from "@/lib/types";
import { sum } from "@/lib/utils";
import { PRIORITY_COLORS } from "../charts/kit";
import { Sweep } from "../ui/sweep";
import { Title } from "./differences";

/** How much of the month was needed: one bar, with what each part of it was under it */
export function ReviewPriorities({ by, className }: { by: MonthReview["byPriority"]; className?: string }) {
  const { t, f } = useI18n();
  const total = sum(PRIORITIES, (p) => Math.max(0, by[p]));
  if (!(total > 0)) return null;
  const share = (p: (typeof PRIORITIES)[number]) => Math.max(0, by[p]) / total;
  return (
    <section className={className}>
      <Title>{t("dash.priority.title")}</Title>
      <div aria-hidden className="mt-3 h-2.5 overflow-hidden rounded-full">
        <Sweep className="h-full" contentClassName="flex gap-0.5">
          {PRIORITIES.map((p) => share(p) > 0 && <span key={p} className="h-full" style={{ background: PRIORITY_COLORS[p], width: `${share(p) * 100}%` }} />)}
        </Sweep>
      </div>
      <dl className="tabular mt-2.5 flex flex-wrap justify-between gap-x-4 gap-y-2">
        {PRIORITIES.map((p) => (
          <div key={p}>
            <dt className="flex items-center gap-1.5 text-[12.5px] text-ink-3">
              <span aria-hidden className="h-2 w-2 rounded-[2.5px]" style={{ background: PRIORITY_COLORS[p] }} />
              {t(`priority.${p}`)} <span className="max-[359px]:hidden">{f.pct(share(p))}</span>
            </dt>
            <dd className="text-sm font-medium text-ink">{f.amount(by[p])}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
