"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";

/** 2× … 48×: typed, or nudged with − and + */
export function CountStepper({ value, onChange, min, max }: { value: number; onChange: (n: number) => void; min: number; max: number }) {
  const { t } = useI18n();
  const [text, setText] = useState(String(value));
  // follow − and + (and a reset from outside) unless a number is being typed
  const [typing, setTyping] = useState(false);
  const shown = typing ? text : String(value);
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  const step = (d: number) => onChange(clamp(value + d));
  const commit = () => {
    setTyping(false);
    const n = Number.parseInt(text, 10);
    onChange(Number.isFinite(n) ? clamp(n) : value);
  };
  return (
    <div className="flex h-11 items-center justify-between rounded-xl border border-line bg-surface-2/80 px-1.5 focus-within:border-gold/50">
      <button type="button" onClick={() => step(-1)} disabled={value <= min} className="grid h-8 w-8 place-items-center rounded-lg text-ink-2 hover:bg-white/5 disabled:opacity-30" aria-label="−">
        <Minus className="h-4 w-4" />
      </button>
      <label className="flex items-baseline gap-0.5">
        <input
          inputMode="numeric"
          value={shown}
          aria-label={t("plans.f.installments")}
          onFocus={(e) => {
            setText(String(value));
            setTyping(true);
            e.target.select();
          }}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 3);
            setText(digits);
            // the preview follows as long as it's a count that works
            const n = Number.parseInt(digits, 10);
            if (n >= min && n <= max) onChange(n);
          }}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className="tabular w-10 bg-transparent text-right text-base font-semibold text-ink outline-none"
        />
        <span className="text-base font-semibold text-ink-3">×</span>
      </label>
      <button type="button" onClick={() => step(1)} disabled={value >= max} className="grid h-8 w-8 place-items-center rounded-lg text-ink-2 hover:bg-white/5 disabled:opacity-30" aria-label="+">
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
