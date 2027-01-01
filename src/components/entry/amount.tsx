"use client";

import { useState, type Ref } from "react";
import { useI18n } from "@/lib/i18n";
import { cn, parseAmount } from "@/lib/utils";
import { fitFont, MoneyText } from "../ui/misc";

/**
 * The amount as the form's big number: typed straight into it. While typing it's the plain text; otherwise
 * it's written like every amount in the app (smaller cents). It shrinks to fit rather than being cut off.
 */
export function AmountField({
  value,
  onChange,
  size,
  share,
  readOnly,
  sums,
  invalid,
  className,
  ref,
  ...props
}: {
  value: string;
  onChange: (value: string) => void;
  /** its font size while there's room */
  size: string;
  /** how much of its box it may take, with something beside it (0–1) */
  share?: number;
  readOnly?: boolean;
  /** it can be added up: what's typed may have a + in it, or × for several of the same */
  sums?: boolean;
  invalid?: boolean;
  className?: string;
  ref?: Ref<HTMLInputElement>;
  id?: string;
  "aria-label": string;
  "data-autofocus"?: string;
}) {
  const { f } = useI18n();
  const [typing, setTyping] = useState(false);
  const symbol = f.currencySymbol;
  // "$31.61", but "31,61 $" in French
  const first = !/^\d/.test(f.money(1));
  const written = (n: number) => f.money(n).replace(symbol, "").trim();
  const amount = parseAmount(value);
  const placeholder = written(0);
  const typed = value || placeholder;
  const finished = (amount ? written(amount) : value) || placeholder;

  const sign = <span className={cn("shrink-0 self-start text-[0.5em] font-medium leading-none tracking-normal opacity-55", first ? "mr-[0.12em] mt-[0.16em]" : "ml-[0.2em] mt-[0.16em]")}>{symbol}</span>;
  return (
    <label className={cn("block cursor-text whitespace-nowrap font-semibold leading-none tracking-[-0.035em]", readOnly && "cursor-default", className)}>
      {/* sized as typed (full-size cents), so it doesn't jump when you stop typing */}
      <span className="inline-flex max-w-full align-top" style={{ fontSize: fitFont(`${symbol}${typing ? typed : finished}0`, size, share) }}>
        {first && sign}
        <span className={cn("relative min-w-0", invalid && "text-bad")}>
          {/* What gives the field its width, and what's seen unless it's being typed into. Both are always there: taking
              one away as the field is left, the dialog would think the field itself is gone and take the focus back
              (Radix's FocusScope), and the first click on another field did nothing. */}
          <span aria-hidden className={cn("block whitespace-pre pr-[0.06em]", typing && "invisible", !value && "opacity-30")}>
            <span hidden={!typing}>{typed}</span>
            <span hidden={typing}>
              <MoneyText text={finished} />
            </span>
          </span>
          {/* over it, out of the layout: Safari would give the field a width of its own */}
          <input
            ref={ref}
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="next"
            value={value}
            readOnly={readOnly}
            placeholder={placeholder}
            aria-invalid={invalid || undefined}
            onChange={(e) => onChange(e.target.value.replace(sums ? /[^\d.,\-+×x*]/gi : /[^\d.,\-]/g, ""))}
            onFocus={() => setTyping(!readOnly)}
            onBlur={() => setTyping(false)}
            className={cn("absolute inset-0 w-full min-w-0 bg-transparent p-0 caret-gold outline-none [letter-spacing:inherit] placeholder:text-ink placeholder:opacity-30", !typing && "opacity-0", readOnly && "pointer-events-none")}
            {...props}
          />
        </span>
        {!first && sign}
      </span>
    </label>
  );
}
