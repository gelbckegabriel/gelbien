"use client";

import { Check } from "lucide-react";
import { useId, useState } from "react";
import { billPayments, chargeKey, type BillCharge } from "@/lib/bills";
import { useDataset } from "@/lib/data/hooks";
import { useI18n } from "@/lib/i18n";
import type { Dataset } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { parseAmount, round2, todayISO } from "@/lib/utils";
import { CategoryIcon } from "../icons";
import { Button } from "../ui/button";
import { MoneyInput } from "../ui/form";
import { Sheet } from "../ui/sheet";
import { useLogBills } from "./bills";

/** Asks how much the ones that change came to (Subscription.varies) before logging them; see usePayBills. */
export function BillAmountsDialog() {
  const state = useUi((s) => s.billAmounts);
  const close = useUi((s) => s.closeBillAmounts);
  const { data } = useDataset();
  if (!data || !state.charges.length) return null;
  return <AmountsForm key={state.nonce} ds={data} open={state.open} charges={state.charges} paidOn={state.paidOn} onClose={close} />;
}

/** 103.30, 95 */
const asTyped = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

function AmountsForm({ ds, open, charges, paidOn, onClose }: { ds: Dataset; open: boolean; charges: BillCharge[]; paidOn?: string; onClose: () => void }) {
  const { t, f } = useI18n();
  const log = useLogBills(ds);
  const form = useId();
  // starts from the last one: close, usually, and there to be typed over
  const [asked] = useState(() => charges.filter((c) => c.sub.varies).map((c) => ({ c, last: billPayments(c.sub, ds.transactions)[0] })));
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(asked.map(({ c, last }) => [chargeKey(c), asTyped(last?.amount ?? c.sub.amount)])));
  const rest = charges.filter((c) => !c.sub.varies);
  const amounts = new Map(asked.map(({ c }) => [chargeKey(c), round2(parseAmount(typed[chargeKey(c)]))]));
  const ready = [...amounts.values()].every((n) => n > 0);
  const total = round2([...amounts.values(), ...rest.map((c) => c.sub.amount)].reduce((a, n) => a + n, 0));
  const one = asked.length === 1;
  const today = todayISO();

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={one ? t("bills.howMuch", { name: asked[0].c.sub.name }) : t("bills.howMuchMany")}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} className="max-sm:hidden">
            {t("common.cancel")}
          </Button>
          <Button type="submit" form={form} variant="primary" disabled={!ready} className="px-6 max-sm:h-12 max-sm:flex-1">
            <Check className="h-4 w-4" /> {t("budget.rec.logAmount", { amount: f.amount(total) })}
          </Button>
        </div>
      }
    >
      <form
        id={form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          log(charges, paidOn, amounts);
          onClose();
        }}
        className="space-y-5"
      >
        {asked.map(({ c, last }, i) => {
          const key = chargeKey(c);
          const look = ds.categories.find((x) => x.name === c.sub.category);
          const when = c.date === today ? t("bills.today") : c.date < today ? t("bills.chargedOn", { date: f.dateShort(c.date) }) : t("budget.com.due", { date: f.dateShort(c.date) });
          return (
            <label key={key} className="block">
              <span className="mb-2 flex items-center gap-3">
                <CategoryIcon icon={look?.icon ?? "Repeat"} color={look?.color ?? "#6f7fe0"} size="sm" />
                <span className="min-w-0 flex-1">
                  {!one && <span className="block truncate text-sm text-ink">{c.sub.name}</span>}
                  <span className="block text-[13px] text-ink-3">
                    {when}
                    {last && ` · ${t("bills.lastTime", { amount: f.money(last.amount), date: f.dateShort(last.date) })}`}
                  </span>
                </span>
              </span>
              <MoneyInput
                value={typed[key]}
                onChange={(v) => setTyped((cur) => ({ ...cur, [key]: v }))}
                onFocus={(e) => e.currentTarget.select()}
                prefix={f.currencySymbol}
                enterKeyHint={i === asked.length - 1 ? "done" : "next"}
                aria-label={t("bills.howMuch", { name: c.sub.name })}
                data-autofocus={i === 0 ? "" : undefined}
                className="h-14 text-2xl font-semibold"
              />
            </label>
          );
        })}
        {rest.length > 0 && (
          <p className="border-t border-line pt-4 text-[13px] leading-relaxed text-ink-3">{t("bills.withThem", { names: rest.map((c) => `${c.sub.name} (${f.amount(c.sub.amount)})`).join(", ") })}</p>
        )}
      </form>
    </Sheet>
  );
}
