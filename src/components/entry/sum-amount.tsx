"use client";

import { Plus, X } from "lucide-react";
import { useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import { useI18n } from "@/lib/i18n";
import { partTotal, placePrices, type SplitPart } from "@/lib/split";
import { amountText, cn, parseAmount, round2, sum as addUp } from "@/lib/utils";
import { Collapse } from "../ui/collapse";
import { AmountField } from "./amount";
import type { PickItem } from "./picker";
import { PriceField, PriceRun, usePrices } from "./price-field";
import { Till } from "./till";

/** An amount as it's typed, and the prices it was added up from, when it was */
export interface Summed {
  amount: string;
  prices: number[];
}

const totalOf = (prices: number[]): Summed => ({ amount: prices.length ? amountText(round2(addUp(prices, (n) => n))) : "", prices });
/** What's typed in an amount that makes it a sum: a + , several of the same, or something taken off */
const ADDS = /[+×x*]|\d\s*-/i;

/**
 * The amount of an expense that isn't split, or of money in. It's typed like any other; with a + it's added up from the
 * receipt's prices, the same way as a part of a split: on the till on phones, and with a keyboard right under it. The big
 * number is always the total.
 */
export function SumAmount({ id, value, prices, onChange, item, wide, phone, size, invalid, className, autoFocus, flag, ref }: {
  id: string;
  value: string;
  prices: number[];
  onChange: (to: Summed) => void;
  /** what it's the amount of: its name and colour on the till */
  item: PickItem;
  wide: boolean;
  /** prices are typed on the till */
  phone: boolean;
  size: string;
  invalid?: boolean;
  className?: string;
  autoFocus?: boolean;
  /** beside it: read by AI, not sure */
  flag?: React.ReactNode;
  ref?: Ref<HTMLInputElement>;
}) {
  const { t, f } = useI18n();
  const [open, setOpen] = useState(false);
  const [till, setTill] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  // one amount is a price too, for the next one to go after it
  const typed = round2(parseAmount(value));
  const own = prices.length ? prices : typed ? [typed] : [];
  const summed = prices.length > 1;
  const put = (next: number[]) => onChange(totalOf(next));
  const sum = usePrices({ prices: own, onPrices: put, onBlur: () => setOpen(false) });

  const more = () => {
    if (phone) {
      // its own keyboard, if that's up, makes way for the till
      (document.activeElement as HTMLElement | null)?.blur?.();
      return setTill(true);
    }
    flushSync(() => setOpen(true));
    sum.go(own.length);
  };
  const type = (text: string) => {
    if (!ADDS.test(text)) return onChange({ amount: text, prices: [] });
    if (phone) setTill(true);
    else flushSync(() => setOpen(true));
    sum.takeOver(text);
  };
  const part: SplitPart = { key: "one", category: item.value, subcategory: "", what: "", prices: own };

  return (
    <div data-field className="rounded-xl">
      <div ref={bar} className={cn("relative flex items-center gap-3", !wide && "justify-center")}>
        {/* added up, pressing it is for another price: typed over, they'd be gone */}
        <div onClick={summed ? more : undefined} className={cn("min-w-0", summed && "cursor-pointer")}>
          <AmountField
            ref={ref}
            id={id}
            aria-label={t("form.amount")}
            value={value}
            onChange={type}
            sums
            readOnly={summed}
            size={size}
            // with the + at its side
            share={wide ? 0.82 : 0.74}
            invalid={invalid}
            className={cn(summed && "pointer-events-none", className)}
            data-autofocus={autoFocus ? "" : undefined}
          />
        </div>
        {flag}
        {(phone || !(summed || open)) && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={more}
            aria-label={summed ? t("split.addPrice") : t("sum.start")}
            className={cn(
              "flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full text-[13px] font-medium text-ink-3 outline-none transition-[background-color,color,scale] hover:bg-white/[0.06] hover:text-ink active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60",
              wide ? "px-3" : "absolute -right-1 top-1/2 w-9 -translate-y-1/2 bg-white/[0.06]",
            )}
          >
            <Plus className="h-4 w-4" />
            {wide && t("sum.start")}
          </button>
        )}
      </div>
      {phone ? (
        <Collapse show={summed}>
          <button type="button" onClick={more} className="mx-auto block rounded-md px-2 pt-1.5 text-[13px] text-ink-3 outline-none focus-visible:ring-2 focus-visible:ring-gold/60">
            {t("sum.count", { n: prices.length })}
          </button>
        </Collapse>
      ) : (
        <Collapse show={summed || open}>
          <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 pb-0.5 pt-3.5", !wide && "justify-center")}>
            {own.length > 0 && <PriceRun sum={sum} name={item.name} className={cn(!wide && "justify-center")} />}
            <div className="flex items-center gap-3">
              <PriceField sum={sum} name={item.name} value="" />
              {summed && (
                <button
                  type="button"
                  onClick={() => onChange({ amount: value, prices: [] })}
                  aria-label={t("sum.only")}
                  title={t("sum.only")}
                  className="-ml-1 grid h-9 w-8 shrink-0 place-items-center rounded-lg text-ink-3 outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </Collapse>
      )}
      {phone && (
        <Till
          alone
          open={till}
          onOpenChange={setTill}
          parts={[part]}
          active={part.key}
          rest={null}
          items={[]}
          itemOf={() => item}
          onActive={() => {}}
          onPlace={(_, some, changing) => put(placePrices({ parts: [part], total: null }, part.key, some, changing).parts[0].prices)}
          above={bar}
        />
      )}
      <span role="status" className="sr-only">
        {summed && `${t("sum.count", { n: prices.length })}, ${f.money(partTotal(part))}`}
      </span>
    </div>
  );
}
