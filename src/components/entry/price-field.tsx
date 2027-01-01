"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { cutPrices, putPrices, runAt, runsOf, TIMES, typedPrices } from "@/lib/split";
import { cn } from "@/lib/utils";
import { Price } from "./till";

/** 86.4 → "86.40", without the currency (it's beside it) */
export const written = (n: number, intl: string) => n.toLocaleString(intl, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Where an amount is typed in a line: as wide as most of them */
export const FIELD = "flex h-10 w-[6.75rem] shrink-0 items-center gap-1 rounded-[10px] bg-white/[0.06] px-2.5 sm:w-[7.25rem]";

/** A price in the field: the others around it, and its place among them */
interface Typing {
  others: number[];
  at: number;
  text: string;
}

/**
 * With a keyboard: a price is typed in the field, + or Enter starts another one that's added to it, and × (x or * will do)
 * is for several of the same. Click one to change it, empty it to take it off. Everything counts as it's typed, so
 * there's nothing to confirm.
 */
export function usePrices({ prices, onPrices, rest = false, onFocus, onBlur }: {
  prices: number[];
  onPrices: (prices: number[]) => void;
  /** it's what the others leave of a total: it can be typed over, but it isn't a price to add to */
  rest?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  const { f } = useI18n();
  const field = useRef<HTMLInputElement>(null);
  const [typing, setTyping] = useState<Typing | null>(null);
  // what the field opens on, when it isn't up to where it was clicked: a price (and whether to say how many of it), or something typed already
  const next = useRef<{ at: number; many?: boolean } | { typing: Typing } | null>(null);

  const start = (where: number, many = false) => {
    // several of the same are changed together
    const run = runAt(prices, where);
    const at = run?.at ?? where;
    const others = rest ? [] : prices.filter((_, i) => !run || i < at || i >= at + run.times);
    const price = run ? run.price.toLocaleString(f.intl, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }) : "";
    setTyping({ others, at: Math.min(at, others.length), text: run && (run.times > 1 || many) ? `${price}${TIMES}${run.times > 1 ? run.times : ""}` : price });
    // typed over, not after — or how many, after the price
    requestAnimationFrame(() => {
      const box = field.current;
      if (many && box) box.setSelectionRange(box.value.indexOf(TIMES) + 1, box.value.length);
      else box?.select();
    });
  };
  const go = (at: number, many = false) => {
    if (document.activeElement === field.current) return start(at, many);
    next.current = { at, many };
    field.current?.focus({ preventScroll: true });
  };
  const type = (text: string) => {
    if (!typing) return;
    let { others, at } = typing;
    const cut = cutPrices(text);
    const last = cut.pop()!;
    for (const price of cut) {
      others = putPrices(others, at, typedPrices(price));
      at = others.length;
    }
    setTyping({ others, at, text: last });
    onPrices(putPrices(others, at, typedPrices(last)));
  };
  /** The × beside the field: how many of the price being typed, else of the last one */
  const many = () => {
    if (!typing) return prices.length > 0 && go(prices.length - 1, true);
    if (typing.text && !typing.text.includes(TIMES)) type(typing.text + TIMES);
    else if (!typing.text && prices.length > 0) start(prices.length - 1, true);
  };

  return {
    prices,
    typing,
    go,
    /** Goes on here with what was being typed somewhere else */
    takeOver: (text: string) => {
      const cut = cutPrices(text);
      const last = cut.pop()!;
      const others = cut.flatMap(typedPrices);
      next.current = { typing: { others, at: others.length, text: last } };
      onPrices([...others, ...typedPrices(last)]);
      field.current?.focus({ preventScroll: true });
    },
    /** the one in the field, among the others: -1 when it's none of them yet */
    live: typing && typedPrices(typing.text).length ? (runAt(prices, typing.at)?.at ?? -1) : -1,
    add: () => (typing ? type(`${typing.text}+`) : go(prices.length)),
    many,
    input: {
      ref: field,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => type(e.target.value),
      onEnter: () => type(`${typing?.text ?? ""}+`),
      onFocus: () => {
        const on = next.current;
        next.current = null;
        if (on && "typing" in on) setTyping(on.typing);
        // one amount is typed over; a sum gets another price
        else start(on?.at ?? (prices.length > 1 ? prices.length : 0), on?.many);
        onFocus?.();
      },
      onBlur: () => {
        setTyping(null);
        onBlur?.();
      },
    },
  };
}

type Prices = ReturnType<typeof usePrices>;

/** The prices there are, each a press away from being changed */
export function PriceRun({ sum, name, className }: { sum: Prices; /** what they're the prices of */ name: string; className?: string }) {
  const { t, f } = useI18n();
  return (
    <div role="group" aria-label={t("split.prices", { name })} className={cn("flex min-h-7 flex-wrap items-center gap-x-1.5 gap-y-1.5", className)}>
      {runsOf(sum.prices).map((run) => (
        <Price key={run.at} run={run} write={(n) => written(n, f.intl)} changing={run.at === sum.live} onClick={() => run.at !== sum.live && sum.go(run.at)} />
      ))}
    </div>
  );
}

/** + and ×2, and the field a price is typed in */
export function PriceField({ sum, name, value, onKeyDown }: { sum: Prices; name: string; /** what's in it while nothing is being typed */ value: string; onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void }) {
  const { t, f } = useI18n();
  const { onEnter, ...input } = sum.input;
  return (
    <>
      <button
        type="button"
        // the field keeps the keyboard
        onMouseDown={(e) => e.preventDefault()}
        onClick={sum.add}
        aria-label={t("split.addPrice")}
        title={t("split.addPrice")}
        className="-mr-2 grid h-9 w-8 shrink-0 place-items-center rounded-lg text-ink-3 outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60"
      >
        <Plus className="h-4 w-4" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={sum.many}
        disabled={sum.prices.length === 0}
        aria-label={t("split.times")}
        title={t("split.times")}
        className="-mr-1 grid h-9 w-8 shrink-0 place-items-center rounded-lg text-sm font-medium leading-none text-ink-3 outline-none transition-colors hover:text-ink disabled:pointer-events-none disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-gold/60"
      >
        {/* not a bare ×: the one that takes a part off is on the same line */}
        {TIMES}2
      </button>
      <label className={cn(FIELD, "cursor-text transition-shadow focus-within:shadow-[0_0_0_1.5px_var(--color-gold)]")}>
        <span className="text-sm text-ink-3">{f.currencySymbol}</span>
        <input
          {...input}
          data-amount
          value={sum.typing ? sum.typing.text : value}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onEnter();
            } else onKeyDown?.(e);
          }}
          inputMode="decimal"
          autoComplete="off"
          placeholder={written(0, f.intl)}
          aria-label={`${name}, ${t("form.amount")}`}
          className="w-full min-w-0 bg-transparent text-right text-base font-semibold tabular-nums text-ink caret-gold outline-none placeholder:font-normal placeholder:text-ink-3/60"
        />
      </label>
    </>
  );
}
