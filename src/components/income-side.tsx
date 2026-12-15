"use client";

import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { growX } from "@/lib/motion";
import { cn, parseAmount } from "@/lib/utils";
import { MoneyInput } from "./ui/form";

/** A money field that reads like a figure (5,750) until it's being typed in. */
function FigureInput({ value, className, ...props }: { id: string; value: string; onChange: (v: string) => void; className?: string }) {
  const { f } = useI18n();
  const [typing, setTyping] = useState(false);
  const amount = parseAmount(value);
  const shown = useMemo(() => {
    const cents = Math.round(amount * 100) % 100 === 0 ? 0 : 2;
    return new Intl.NumberFormat(f.intl, { minimumFractionDigits: cents, maximumFractionDigits: cents }).format(amount);
  }, [amount, f.intl]);
  return (
    <MoneyInput
      {...props}
      prefix={f.currencySymbol}
      value={typing || !amount ? value : shown}
      onFocus={() => setTyping(true)}
      onBlur={() => setTyping(false)}
      placeholder="0.00"
      className={className}
    />
  );
}

/**
 * The month's income: what reaches the account is the big number (typed right there), the bar shows how
 * much of the gross that is, and the gross and the taxes sit under their ends of it.
 */
export function IncomeSide({ gross, net, onGross, onNet, className }: { gross: string; net: string; onGross: (v: string) => void; onNet: (v: string) => void; className?: string }) {
  const { t, f } = useI18n();
  const before = parseAmount(gross);
  const after = parseAmount(net);
  const taxes = before > 0 && after > 0 ? before - after : 0;
  const kept = after > 0 ? (before > after ? after / before : 1) : 0;

  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-4", className)}>
      <h2 className="sr-only">{t("budget.income.title")}</h2>
      <div>
        <label htmlFor="income-net" className="flex items-baseline gap-1.5 text-sm font-medium text-ink-2">
          {t("dash.kpi.income")}
          <span className="text-xs font-normal text-ink-3">{t("budget.income.afterTaxes")}</span>
        </label>
        <div className="mt-1.5 text-lg">
          <FigureInput id="income-net" value={net} onChange={onNet} className="h-11 text-2xl font-semibold tracking-tight text-good" />
        </div>
      </div>

      <div aria-hidden className="flex h-3 gap-[2px] overflow-hidden rounded-full bg-white/5">
        {kept > 0 && <motion.div className="h-full origin-left bg-good" style={{ width: `${kept * 100}%` }} {...growX(0, 90, 20)} />}
        {taxes > 0 && <div className="h-full flex-1 bg-bad/55" />}
      </div>

      <div className="flex items-start justify-between gap-4">
        <div className="w-36 min-w-0">
          <label htmlFor="income-gross" className="block text-xs text-ink-3">
            {t("budget.income.gross")}
          </label>
          <div className="mt-1.5">
            <FigureInput id="income-gross" value={gross} onChange={onGross} className="h-10 font-medium" />
          </div>
        </div>
        {taxes !== 0 && (
          <div className="min-w-0 text-right">
            <p className="text-xs text-ink-3">{t("budget.income.tax")}</p>
            <p className={cn("tabular mt-1 whitespace-nowrap text-base font-medium", taxes > 0 ? "text-bad" : "text-ink-2")}>
              {taxes > 0 ? "−" : "+"}
              {f.amount(Math.abs(taxes))}
            </p>
            <p className="text-xs text-ink-3">{t("budget.income.taxRate", { pct: f.pct1(taxes / before) })}</p>
          </div>
        )}
      </div>
    </div>
  );
}
