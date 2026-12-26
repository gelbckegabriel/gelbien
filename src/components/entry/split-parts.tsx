"use client";

import { Plus, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { cutPrices, partTotal, putPrices, runAt, runsOf, TIMES, typedPrices, type PriceAt, type SplitPart } from "@/lib/split";
import type { Category, Priority } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PRIORITY_COLORS } from "../charts/kit";
import { priorityOptions } from "../pickers";
import { Collapse, Fold } from "../ui/collapse";
import { ColorDot } from "../ui/misc";
import { Select, type Option } from "../ui/select";
import { Disc, type PickItem } from "./picker";
import { NO_TINT } from "./ticket";
import { Price, Till, type PriceTo } from "./till";

/**
 * A purchase split across categories: one line each, what it was and how much of the total. The line
 * that's on is the one the categories and subcategories above belong to, so a part is picked the same way
 * as any expense. One part can take whatever the others leave (`rest`).
 *
 * An amount can be added up from the receipt's prices. On phones it opens the till, with the prices in it;
 * with room for them (and a keyboard) they're typed right in the line and always in view under it.
 */
export function SplitParts({
  wide,
  phone,
  parts,
  active,
  rest,
  looks,
  items,
  missing,
  priorityOf,
  onActive,
  onChange,
  onPrices,
  onPlace,
  onRemove,
  onAdd,
  onMerge,
}: {
  wide: boolean;
  /** amounts are typed on the till */
  phone: boolean;
  parts: SplitPart[];
  active: string;
  /** the part that takes the rest of the total */
  rest: string | null;
  looks: Map<string, Category>;
  /** what the till offers for a category that isn't in the split yet */
  items: PickItem[];
  /** with an amount but no category, after trying to save */
  missing: ReadonlySet<string>;
  /** the one picked for it, else the usual one */
  priorityOf: (part: SplitPart) => Priority;
  onActive: (key: string) => void;
  onChange: (key: string, patch: Partial<Omit<SplitPart, "prices">>) => void;
  onPrices: (key: string, prices: number[]) => void;
  onPlace: (to: PriceTo, typed: number[], changing: PriceAt | null) => void;
  onRemove: (key: string) => void;
  onAdd: () => void;
  onMerge: () => void;
}) {
  const { t } = useI18n();
  const [till, setTill] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const pad = wide ? "px-[34px]" : "px-[18px]";
  const itemOf = (p: SplitPart): PickItem => {
    const look = looks.get(p.category);
    return { value: p.category, name: p.category || t("form.requiredCategory"), icon: look?.icon ?? "", color: look?.color ?? NO_TINT };
  };

  return (
    <div role="group" aria-label={t("split.title")} className="text-left">
      {/* how the total divides, in their colours */}
      <div ref={bar} aria-hidden className={cn("flex h-1.5 gap-[3px]", pad)}>
        {parts.map((p) => {
          const share = Math.max(0, partTotal(p));
          return <span key={p.key} className={cn("h-full rounded-full transition-opacity", p.key !== active && "opacity-60")} style={{ background: itemOf(p).color, flexGrow: share, flexBasis: share ? 6 : 0 }} />;
        })}
        {parts.every((p) => partTotal(p) <= 0) && <span className="h-full flex-1 rounded-full bg-white/10" />}
      </div>
      {/* a part added unfolds, one taken away folds up */}
      <div role="list" className="mt-3 border-t border-white/[0.12]">
        <AnimatePresence initial={false}>
          {parts.map((p, i) => {
            const line = {
              wide,
              pad,
              part: p,
              index: i,
              item: itemOf(p),
              on: p.key === active,
              rest: p.key === rest,
              bad: missing.has(p.key),
              priority: priorityOf(p),
              onActive: () => onActive(p.key),
              onChange: (patch: Partial<Omit<SplitPart, "prices">>) => onChange(p.key, patch),
              onRemove: () => onRemove(p.key),
            };
            return (
              <Fold key={p.key} role="listitem">
                {phone ? (
                  <PhoneLine
                    {...line}
                    onTill={() => {
                      onActive(p.key);
                      setTill(true);
                    }}
                  />
                ) : (
                  <TypedLine {...line} onPrices={(prices) => onPrices(p.key, prices)} />
                )}
              </Fold>
            );
          })}
        </AnimatePresence>
      </div>
      <div className={cn("flex items-center justify-between gap-3 py-2 text-[13px]", pad)}>
        <button type="button" onClick={onAdd} className="-ml-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-2 font-medium text-gold outline-none transition-colors hover:bg-gold-soft/60 focus-visible:ring-2 focus-visible:ring-gold/60">
          <Plus className="h-4 w-4" /> {t("split.addPart")}
        </button>
        <button type="button" onClick={onMerge} className="-mr-2 h-9 rounded-lg px-2 text-ink-3 outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60">
          {t("split.merge")}
        </button>
      </div>
      {phone && <Till open={till} onOpenChange={setTill} parts={parts} active={active} rest={rest} items={items} itemOf={itemOf} onActive={onActive} onPlace={onPlace} above={bar} />}
    </div>
  );
}

interface LineProps {
  wide: boolean;
  pad: string;
  part: SplitPart;
  index: number;
  item: PickItem;
  on: boolean;
  rest: boolean;
  bad: boolean;
  priority: Priority;
  onActive: () => void;
  onChange: (patch: Partial<Omit<SplitPart, "prices">>) => void;
  onRemove: () => void;
}

/** What every part's line has: its category, then its amount (`children`), and what opens under it */
function Line({ pad, item, index, on, rest, bad, priority, onActive, onChange, onRemove, note, under, children }: Omit<LineProps, "wide" | "part"> & { /** under the name, after "takes the rest" */ note: string; under: React.ReactNode; children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div className={cn("relative border-b border-white/[0.12] transition-colors duration-200", on ? "bg-white/[0.045]" : "hover:bg-white/[0.02]")}>
      {/* the one that's on, in its category's colour like the ticket's edge */}
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-[3px] origin-center transition-[scale,opacity] duration-300", !on && "scale-y-0 opacity-0")} style={{ background: item.color }} />
      <div className={cn("flex items-center gap-3 py-2.5", pad)}>
        <div className="relative flex min-w-0 flex-1 items-center gap-3 text-left">
          {/* all of it picks the part, but for the dot, which is over it */}
          <button type="button" onClick={onActive} aria-pressed={on} aria-label={`${t("split.category", { n: index + 1 })}: ${item.name}`} className="absolute inset-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gold/60" />
          <Disc item={item} on={on && !!item.value} className="h-9 w-9 shrink-0 max-[359px]:hidden" />
          <span className="min-w-0">
            <span className={cn("block text-[15px] font-medium leading-tight [overflow-wrap:anywhere]", bad ? "text-bad" : item.value ? "text-ink" : "text-ink-3")}>
              {item.name}
              {item.value && (
                <>
                  {/* it never starts a line of its own */}
                  {"\u00a0"}
                  <Select
                    value={priority}
                    onChange={(p) => onChange({ priority: p })}
                    options={priorityOptions(t) as Option<Priority>[]}
                    label={`${t("form.priority")} · ${item.name}`}
                    className="relative z-10 ml-0.5 inline-block h-2.5 w-2.5 cursor-pointer rounded-full outline-none transition-[scale] duration-200 after:absolute after:-inset-y-3.5 after:-left-2.5 after:-right-3 after:content-[''] hover:scale-[1.35] active:scale-90 focus-visible:ring-2 focus-visible:ring-gold/60 focus-visible:ring-offset-2 focus-visible:ring-offset-ticket"
                  >
                    <ColorDot color={PRIORITY_COLORS[priority]} className="block" />
                  </Select>
                </>
              )}
            </span>
            <span className="mt-0.5 block truncate text-xs text-ink-3">
              {rest && <span className="text-gold">{t("split.rest")}</span>}
              {rest && note && " · "}
              {note}
            </span>
          </span>
        </div>
        {children}
        <button type="button" onClick={onRemove} aria-label={t("split.removePart")} className="-mx-2 grid h-9 w-8 shrink-0 place-items-center rounded-lg text-ink-3 outline-none transition-colors hover:text-bad focus-visible:ring-2 focus-visible:ring-gold/60">
          <X className="h-4 w-4" />
        </button>
      </div>
      {under}
    </div>
  );
}

const FIELD = "flex h-10 w-[6.75rem] shrink-0 items-center gap-1 rounded-[10px] bg-white/[0.06] px-2.5 sm:w-[7.25rem]";

/** Phones: the amount opens the till, where the prices it's made of are */
function PhoneLine({ part, onTill, ...line }: LineProps & { onTill: () => void }) {
  const { t, f } = useI18n();
  const total = partTotal(part);
  const count = part.prices.length > 1 ? t("split.items", { n: part.prices.length }) : "";
  return (
    <Line
      {...line}
      note={[count, part.subcategory].filter(Boolean).join(" · ")}
      under={
        // what was bought, for the part that's on (one closes as another opens, at the same pace)
        <Collapse show={line.on} swap>
          <div className="pb-3 pl-[66px] pr-[18px] max-[359px]:pl-[18px]">
            <What part={part} onChange={line.onChange} onActive={line.onActive} />
          </div>
        </Collapse>
      }
    >
      <button type="button" onClick={onTill} aria-label={`${t("split.till", { name: line.item.name })}: ${f.money(total)}`} className={cn(FIELD, "outline-none transition-[background-color,scale] active:scale-[0.97] active:bg-white/10 focus-visible:ring-2 focus-visible:ring-gold/60")}>
        <span className="text-sm text-ink-3">{f.currencySymbol}</span>
        <span className={cn("min-w-0 flex-1 truncate text-right text-base tabular-nums", total ? "font-semibold text-ink" : "text-ink-3/60")}>{written(total, f.intl)}</span>
      </button>
    </Line>
  );
}

/** A price in the field: the others around it, and its place among them */
interface Typing {
  others: number[];
  at: number;
  text: string;
}

/**
 * With a keyboard: the amount is typed in its field, + or Enter starts another price that's added to it, and × (x or
 * * will do) is for several of the same.
 * The prices stay in view under the line; click one to change it, empty it to take it off. Everything counts
 * as it's typed, so there's nothing to confirm.
 */
function TypedLine({ part, onPrices, ...line }: LineProps & { onPrices: (prices: number[]) => void }) {
  const { t, f } = useI18n();
  const { prices } = part;
  const field = useRef<HTMLInputElement>(null);
  const [typing, setTyping] = useState<Typing | null>(null);
  // which price the field opens on, when it isn't up to where it was clicked, and whether to say how many of it
  const next = useRef<{ at: number; many?: boolean } | null>(null);

  const start = (where: number, many = false) => {
    // several of the same are changed together
    const run = runAt(prices, where);
    const at = run?.at ?? where;
    // what the rest came to can be typed over, but it isn't a price to add to
    const others = line.rest ? [] : prices.filter((_, i) => !run || i < at || i >= at + run.times);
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
    field.current?.focus();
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
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      type(`${typing?.text ?? ""}+`);
    } else if (e.key === "Tab" && !e.shiftKey) {
      // down the amounts, one category after another
      const fields = [...(e.currentTarget.closest('[role="list"]')?.querySelectorAll<HTMLInputElement>("[data-amount]") ?? [])];
      const below = fields[fields.indexOf(e.currentTarget) + 1];
      if (!below) return;
      e.preventDefault();
      below.focus();
    }
  };

  const total = partTotal(part);
  const live = typing && typedPrices(typing.text).length ? (runAt(prices, typing.at)?.at ?? -1) : -1;
  const pl = line.wide ? "pl-[82px]" : "pl-[66px]";
  const what = <What part={part} onChange={line.onChange} onActive={line.onActive} />;
  return (
    <Line
      {...line}
      note={part.subcategory}
      under={
        <>
          {/* what adds up to it, for every part. The sum is in the field above, until something's typed there. */}
          <Collapse show={prices.length > 1 || (!!typing && typing.others.length > 0)}>
            <div className={cn("flex items-start justify-between gap-4 pb-3", pl, line.wide ? "pr-[72px]" : "pr-[56px]")}>
              <div role="group" aria-label={t("split.prices", { name: line.item.name })} className="flex min-h-7 flex-wrap items-center gap-x-1.5 gap-y-1.5">
                {runsOf(prices).map((run) => (
                  <Price key={run.at} run={run} write={(n) => written(n, f.intl)} changing={run.at === live} onClick={() => run.at !== live && go(run.at)} />
                ))}
              </div>
              {/* hidden, not taken away, as the field is left: see AmountField */}
              <span hidden={!typing} className="shrink-0 whitespace-nowrap text-sm font-semibold leading-7 tabular-nums text-ink">
                = {f.money(total)}
              </span>
            </div>
          </Collapse>
          {!line.wide && (
            <Collapse show={line.on} swap>
              <div className={cn("pb-3", pl, "pr-[18px]")}>{what}</div>
            </Collapse>
          )}
        </>
      }
    >
      {line.wide && <span className="w-[30%] shrink-0">{what}</span>}
      <button
        type="button"
        // the field keeps the keyboard
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => (typing ? type(`${typing.text}+`) : go(prices.length))}
        aria-label={t("split.addPrice")}
        title={t("split.addPrice")}
        className="-mr-2 grid h-9 w-8 shrink-0 place-items-center rounded-lg text-ink-3 outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60"
      >
        <Plus className="h-4 w-4" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={many}
        disabled={prices.length === 0}
        aria-label={t("split.times")}
        title={t("split.times")}
        className="-mr-1 grid h-9 w-8 shrink-0 place-items-center rounded-lg text-sm font-medium leading-none text-ink-3 outline-none transition-colors hover:text-ink disabled:pointer-events-none disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-gold/60"
      >
        {/* not a bare ×: the one that takes the part off is on the same line */}
        {TIMES}2
      </button>
      <label className={cn(FIELD, "cursor-text transition-shadow focus-within:shadow-[0_0_0_1.5px_var(--color-gold)]")}>
        <span className="text-sm text-ink-3">{f.currencySymbol}</span>
        <input
          ref={field}
          data-amount
          value={typing ? typing.text : total ? written(total, f.intl) : ""}
          onChange={(e) => type(e.target.value)}
          onKeyDown={onKeyDown}
          onFocus={() => {
            // one amount is typed over; a sum gets another price
            start(next.current?.at ?? (prices.length > 1 ? prices.length : 0), next.current?.many);
            next.current = null;
            line.onActive();
          }}
          onBlur={() => setTyping(null)}
          inputMode="decimal"
          autoComplete="off"
          placeholder={written(0, f.intl)}
          aria-label={`${line.item.name}, ${t("form.amount")}`}
          className="w-full min-w-0 bg-transparent text-right text-base font-semibold tabular-nums text-ink caret-gold outline-none placeholder:font-normal placeholder:text-ink-3/60"
        />
      </label>
    </Line>
  );
}

/** What was bought, in words */
function What({ part, onChange, onActive }: { part: SplitPart; onChange: LineProps["onChange"]; onActive: () => void }) {
  const { t } = useI18n();
  return (
    <input
      value={part.what}
      onChange={(e) => onChange({ what: e.target.value })}
      onFocus={onActive}
      placeholder={t("split.whatPh")}
      aria-label={t("form.what")}
      autoComplete="off"
      maxLength={200}
      className="h-9 w-full min-w-0 border-b border-white/[0.12] bg-transparent text-base text-ink caret-gold outline-none transition-colors placeholder:text-ink-3/60 focus:border-gold sm:text-[15px]"
    />
  );
}

/** 86.4 → "86.40", without the currency (it's beside it) */
const written = (n: number, intl: string) => n.toLocaleString(intl, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
