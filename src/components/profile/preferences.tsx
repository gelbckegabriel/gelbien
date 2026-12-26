"use client";

import { Bell, ChevronDown, Coins } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Flag, LANGUAGES, useChangeLanguage } from "@/components/shell/language";
import { RiseSection, Section } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { useDataset, useMutate } from "@/lib/data/hooks";
import { CURRENCIES, LOCALES, useI18n, usePrefs } from "@/lib/i18n";
import type { Dataset } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LINE, PRESS, Round, TILE } from "./tile";

export function Preferences() {
  const { t } = useI18n();
  return (
    <Section title={t("prof.prefs")} note={t("prof.prefs.note")}>
      <RiseSection className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <LanguageTile />
        <CurrencyTile />
        <WarnTile />
      </RiseSection>
    </Section>
  );
}

/** A tile that opens the list its value is picked from */
function PickTile<T extends string>({ icon, detail, ...select }: { icon: React.ReactNode; detail?: string } & Omit<React.ComponentProps<typeof Select<T>>, "className" | "children" | "cell">) {
  return (
    <Select {...select} className={cn(TILE, PRESS, LINE, "w-full")}>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] text-ink-2">{select.label}</span>
        <span className="block truncate text-[17px] font-semibold leading-6 text-ink">
          {select.options.find((o) => o.value === select.value)?.label} {detail && <span className="text-sm font-normal text-ink-3">{detail}</span>}
        </span>
      </span>
      <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-ink-3 transition-transform duration-200 group-data-[state=open]/select:rotate-180" />
    </Select>
  );
}

function LanguageTile() {
  const { t, locale } = useI18n();
  const change = useChangeLanguage();
  return (
    <PickTile
      icon={<Flag locale={locale} className="h-10 w-10" />}
      label={t("prof.language")}
      value={locale}
      onChange={change}
      options={LANGUAGES.map((l) => ({ value: l, label: LOCALES[l].label, icon: <Flag locale={l} className="h-7 w-7" /> }))}
    />
  );
}

/** A currency's symbol on a coin */
const Coin = ({ symbol }: { symbol: string }) => (
  <span
    className={cn(
      "grid h-7 w-7 place-items-center rounded-full border border-gold/30 bg-gold-soft font-semibold text-gold group-data-[state=checked]/option:border-gold/60 group-data-[state=checked]/option:text-gold-bright",
      symbol.length > 1 ? "text-[10px]" : "text-xs",
    )}
  >
    {symbol}
  </span>
);

function CurrencyTile() {
  const ds = useDataset().data as Dataset;
  const { t, f } = useI18n();
  const mutate = useMutate();
  const setCurrency = usePrefs((s) => s.setCurrency);
  const { currency } = ds.settings;
  const { nameOf, symbolOf } = useMemo(() => {
    const names = new Intl.DisplayNames([f.intl], { type: "currency" });
    // a code typed into the sheet that isn't one has neither
    const or = (get: () => string | undefined) => {
      try {
        return get() ?? "";
      } catch {
        return "";
      }
    };
    return {
      nameOf: (code: string) => {
        const name = or(() => names.of(code));
        return name === code ? "" : name.charAt(0).toLocaleUpperCase() + name.slice(1);
      },
      symbolOf: (code: string) =>
        or(() => new Intl.NumberFormat(f.intl, { style: "currency", currency: code, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((p) => p.type === "currency")?.value) || "¤",
    };
  }, [f.intl]);
  return (
    <PickTile
      icon={<Round icon={Coins} className="text-gold-bright" />}
      detail={nameOf(currency)}
      label={t("prof.currency")}
      value={currency}
      onChange={(code) => {
        setCurrency(code);
        mutate.mutate({ op: "saveSettings", settings: { ...ds.settings, currency: code } });
      }}
      options={[...new Set([currency, ...CURRENCIES])].map((c) => ({ value: c, label: c, note: nameOf(c), icon: <Coin symbol={symbolOf(c)} /> }))}
    />
  );
}

const LOWEST = 50;
const STEP = 5;

/**
 * When a category turns to "Watch out", as one of the Budget page's bars: filled as far as the warning and
 * dragged by its edge. Saved once let go, not at every step on the way. The slider under it is for the
 * keyboard and screen readers: its own dragging has the thumb stop short of the ends, off the bar's edge.
 */
function WarnTile() {
  const ds = useDataset().data as Dataset;
  const { t, f } = useI18n();
  const mutate = useMutate();
  // where it's been dragged to, until it's let go
  const [dragged, setDragged] = useState<number | null>(null);
  const saved = Math.round(ds.settings.warnAt * 100);
  const shown = dragged ?? saved;
  // the press being made: where it started, and how far from the edge it took hold of it
  const press = useRef<{ x: number; hold: number; moving: boolean } | null>(null);

  const save = (pct: number) => {
    setDragged(null);
    if (pct !== saved) mutate.mutate({ op: "saveSettings", settings: { ...ds.settings, warnAt: pct / 100 } });
  };
  const at = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const pct = ((e.clientX + (press.current?.hold ?? 0) - r.left) / r.width) * 100;
    return Math.min(100, Math.max(LOWEST, Math.round(pct / STEP) * STEP));
  };

  return (
    <div
      className={cn(
        TILE,
        LINE,
        "cursor-ew-resize touch-pan-y select-none hover:border-line-strong has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-gold/60 sm:max-xl:col-span-2",
      )}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const r = e.currentTarget.getBoundingClientRect();
        const off = r.left + (r.width * shown) / 100 - e.clientX;
        // held near its edge, it doesn't jump to the pointer
        press.current = { x: e.clientX, hold: Math.abs(off) < 28 ? off : 0, moving: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const p = press.current;
        // a tap, or the start of a scroll, moves nothing
        if (!p || (!p.moving && Math.abs(e.clientX - p.x) < 4)) return;
        p.moving = true;
        setDragged(at(e));
      }}
      onPointerUp={(e) => {
        // a click with the mouse puts it there; a tap doesn't, it's too easily made by accident
        if (press.current?.moving || (press.current && e.pointerType === "mouse")) save(at(e));
        press.current = null;
      }}
      // the page scrolled instead
      onPointerCancel={() => {
        press.current = null;
        setDragged(null);
      }}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 border-b-[3px] border-gold bg-[linear-gradient(90deg,#d9b45f14,#d9b45f30)]" style={{ width: `${shown}%` }} />
      {/* its edge, kept whole at 100% */}
      <span
        aria-hidden
        className="absolute top-1/2 h-9 w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold-bright shadow-[0_0_0_4px_#d9b45f33]"
        style={{ left: `min(${shown}%, calc(100% - 0.6rem))` }}
      />
      <Round icon={Bell} className="relative bg-surface-2/70 text-gold-bright" />
      <span className="relative min-w-0">
        <span className="block truncate text-[13px] text-ink-2">{t("prof.warnAt")}</span>
        <span className="block text-[17px] font-semibold leading-6 tabular-nums text-ink">{f.pct(shown / 100)}</span>
      </span>
      <input
        type="range"
        min={LOWEST}
        max={100}
        step={STEP}
        value={shown}
        onChange={(e) => save(Number(e.target.value))}
        aria-label={t("prof.warnAt")}
        aria-valuetext={f.pct(shown / 100)}
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      />
    </div>
  );
}
