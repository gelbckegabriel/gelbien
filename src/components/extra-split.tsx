"use client";

import { Gift, PiggyBank } from "lucide-react";
import { REST_COLOR } from "@/lib/defaults";
import { useI18n } from "@/lib/i18n";
import { round2 } from "@/lib/utils";
import { GOLD } from "./charts/kit";
import { CategoryIcon } from "./icons";
import { FactIcon, FactLine } from "./ui/fact-line";
import { Sweep } from "./ui/sweep";

export interface ExtraCover {
  name: string;
  icon: string;
  color: string;
  /** what it went over by, before this money */
  over: number;
  /** how much of that this money pays */
  amount: number;
}

// past this many, the smallest fold into one line
const TOP = 4;

/** Where a month's extra money goes: a bar split between the categories it covers and what's saved, then a line for each. */
export function ExtraSplit({ month, amount, covers, saved }: { month: string; amount: number; covers: ExtraCover[]; saved: number }) {
  const { t, f } = useI18n();
  const shown = covers.length > TOP + 1 ? covers.slice(0, TOP) : covers;
  const rest = covers.slice(shown.length);
  const restAmount = round2(rest.reduce((a, c) => a + c.amount, 0));
  const parts = [
    ...shown.map((c) => ({ key: c.name, color: c.color, amount: c.amount })),
    ...(rest.length ? [{ key: "__rest__", color: REST_COLOR, amount: restAmount }] : []),
    ...(saved > 0 ? [{ key: "__saved__", color: GOLD, amount: saved }] : []),
  ];

  return (
    <section className="rounded-2xl border border-extra/25 bg-extra/[0.05] px-4 pb-1.5 pt-4">
      <div className="flex items-center gap-2.5">
        <Gift className="h-4 w-4 shrink-0 text-extra" aria-hidden />
        <h3 className="min-w-0 flex-1 text-sm font-medium text-ink">{t("in.split.title", { month: f.monthName(month) })}</h3>
        <span className="tabular shrink-0 text-base font-semibold text-extra">+{f.amount(amount)}</span>
      </div>

      <div aria-hidden className="mb-1.5 mt-3.5 h-2.5 overflow-hidden rounded-full">
        <Sweep className="h-full rounded-full" contentClassName="flex gap-0.5">
          {/* as the amount is typed they make room for each other, a new one from nothing */}
          {parts.map((p) => (
            <span key={p.key} className="h-full min-w-1 transition-[flex-grow] duration-500 ease-out starting:grow-0!" style={{ flexGrow: p.amount, flexBasis: 0, background: p.color }} />
          ))}
        </Sweep>
      </div>

      <ul className="divide-y divide-line">
        {shown.map((c) => {
          const left = round2(c.over - c.amount);
          return (
            <FactLine
              key={c.name}
              icon={<CategoryIcon icon={c.icon} color={c.color} size="sm" />}
              label={c.name}
              note={left > 0 ? t("in.split.partly", { over: f.amount(c.over), left: f.amount(left) }) : t("in.split.covered", { over: f.amount(c.over) })}
              value={f.amount(c.amount)}
            />
          );
        })}
        {rest.length > 0 && <FactLine icon={<CategoryIcon icon="Package" color={REST_COLOR} size="sm" />} label={t("in.split.more", { count: rest.length })} value={f.amount(restAmount)} />}
        {saved > 0 && (
          <FactLine
            icon={
              <FactIcon tone="gold">
                <PiggyBank />
              </FactIcon>
            }
            label={<span className="font-medium">{t("in.split.saved")}</span>}
            note={covers.length ? undefined : t("in.split.nothingOver")}
            value={f.amount(saved)}
            valueClassName="text-[15px] text-gold-bright"
          />
        )}
      </ul>
    </section>
  );
}
