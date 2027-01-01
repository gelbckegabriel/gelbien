"use client";

import { Delete, Plus, X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { inkOn } from "@/lib/entry";
import { useI18n } from "@/lib/i18n";
import { movedTo, partTotal, putPrices, runAt, runsOf, TIMES, typedPrices, typeKey, type PriceAt, type Run, type SplitPart } from "@/lib/split";
import { cn } from "@/lib/utils";
import { Drawer } from "../ui/drawer";
import { PickAll, PickIcon, type PickItem } from "./picker";

/** Where a price goes: a part of the split, or a category that may not be in it yet */
export type PriceTo = { part: string } | { category: string };

/**
 * Phones: a till for a split purchase. Type a price and tap the category it belongs to, or + for the one
 * that's lit, going down the receipt in its own order. × is for several of the same: 10.00 × 2. Tap a price to
 * change it, or then another category to move it there. A price is nowhere until it's put somewhere, so the totals in view always add up.
 */
export function Till({
  open,
  onOpenChange,
  parts,
  active,
  rest,
  items,
  itemOf,
  onActive,
  onPlace,
  above,
  alone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parts: SplitPart[];
  /** the part that's lit */
  active: string;
  /** the part that takes the rest of the total */
  rest: string | null;
  /** every category, for one that isn't in the split yet */
  items: PickItem[];
  itemOf: (part: SplitPart) => PickItem;
  onActive: (key: string) => void;
  /** `typed` is empty when nothing was: a price being changed is taken off */
  onPlace: (to: PriceTo, typed: number[], changing: PriceAt | null) => void;
  /** what has to stay in view over it: the purchase's total */
  above: React.RefObject<HTMLElement | null>;
  /** it isn't a split: there's only one thing to put prices in, and no categories to pick */
  alone?: boolean;
}) {
  const { t, f } = useI18n();
  const reduce = useReducedMotion();
  const [typed, setTyped] = useState("");
  // the price being changed: its place, and how many of it
  const [at, setAt] = useState<Pick<Run, "at" | "times"> | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const tape = useRef<HTMLDivElement>(null);
  const now = useRef<HTMLSpanElement>(null);
  const ghost = useRef<HTMLSpanElement>(null);

  const lit = parts.find((p) => p.key === active) ?? parts[0];
  const look = itemOf(lit);
  // what the rest came to was worked out, not typed
  const prices = lit.key === rest ? [] : lit.prices;
  const sep = (1.5).toLocaleString(f.intl).charAt(1);
  const write = (n: number) => n.toLocaleString(f.intl, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const plain = (n: number) => n.toLocaleString(f.intl, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

  // a little air around the ×, thin so a long one fits
  const shown = (text: string) => text.replace("-", "−").replace(TIMES, `\u2009${TIMES}\u2009`);

  /** The number goes up into its category, which takes it with a little nod */
  const fly = (key: string) => {
    const from = now.current?.getBoundingClientRect();
    const to = box.current?.querySelector(`[data-tile="${CSS.escape(key)}"] [data-sum]`);
    if (reduce || !from || !to || !ghost.current) return;
    const end = to.getBoundingClientRect();
    ghost.current.textContent = shown(typed);
    ghost.current.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0.15, transform: `translate(${end.left + end.width / 2 - (from.left + from.width / 2)}px, ${end.top + end.height / 2 - (from.top + from.height / 2)}px) scale(0.4)` },
      ],
      { duration: 300, easing: "cubic-bezier(0.3, 0.1, 0.2, 1)" },
    );
    to.animate([{ transform: "none" }, { transform: "scale(1.25)", offset: 0.4 }, { transform: "none" }], { duration: 300, delay: 220, easing: "ease-out" });
  };

  const put = (to: PriceTo) => {
    const some = typedPrices(typed);
    const changing = at && { part: lit.key, ...at };
    const key = "part" in to ? to.part : parts.find((p) => p.category === to.category)?.key;
    if (some.length && key) fly(key);
    if (some.length || "category" in to || (changing && key === lit.key)) onPlace(to, some, changing);
    else if (key) onActive(key);
    setTyped("");
    setAt(null);
  };
  const change = (i: number) => {
    if (i === at?.at) return;
    // what was being typed isn't lost: it goes where + would put it, and the ones after it move
    const some = typedPrices(typed);
    const next = at ? putPrices(prices.filter((_, k) => k < at.at || k >= at.at + at.times), at.at, some) : [...prices, ...some];
    if (some.length || at) onPlace({ part: lit.key }, some, at && { part: lit.key, ...at });
    const run = runAt(next, movedTo(i, some, at));
    setAt(run ? { at: run.at, times: run.times } : null);
    setTyped(run ? plain(run.price) + (run.times > 1 ? TIMES + run.times : "") : "");
  };
  const press = (key: string) => {
    if (key === "+") return put({ part: lit.key });
    if (key !== "<" || typed) return setTyped((v) => typeKey(v, key, sep));
    // nothing left to delete: the price being changed goes, or the last one comes back
    if (at) put({ part: lit.key });
    else if (prices.length) change(prices.length - 1);
  };
  const close = () => {
    if (typed || at) put({ part: lit.key });
    onOpenChange(false);
  };

  // a keyboard, where there is one
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || ((e.key === "Enter" || e.key === " ") && (e.target as HTMLElement).closest("button"))) return;
    const key = { Enter: "+", "=": "+", Backspace: "<", ".": sep, ",": sep, "*": TIMES, x: TIMES, X: TIMES }[e.key] ?? e.key;
    if (!/^[\d+<×-]$/.test(key) && key !== sep) return;
    e.preventDefault();
    press(key);
  };

  // the last ones are what was just typed
  useEffect(() => {
    if (tape.current && at === null) tape.current.scrollTop = tape.current.scrollHeight;
  }, [open, active, prices.length, at]);

  // a part nobody picked a category for yet only takes up a place while it's the one that's on
  const tiles = parts.filter((p) => p.category || p.prices.length || p.key === lit.key);
  const rows = Math.ceil((tiles.length + 1) / 4);

  // the ticket behind moves so its total sits right over the till, also once the till has another row
  useLayoutEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const bar = above.current;
      const page = bar?.closest(".overflow-y-auto");
      const total = bar?.closest("[data-entry]")?.querySelector("#amount, #in-amount");
      const till = box.current?.closest<HTMLElement>(".drawer");
      if (!bar || !page || !total || !till) return;
      const under = bar.getBoundingClientRect().bottom + 14 - (window.innerHeight - till.offsetHeight);
      // with little room, the total comes before the bar under it
      const most = total.getBoundingClientRect().top - 4 - page.getBoundingClientRect().top;
      page.scrollBy({ top: Math.min(under, most), behavior: reduce ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, rows, above, reduce]);
  useEffect(() => {
    box.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, active]);
  const key = "grid place-items-center rounded-[13px] bg-surface-3 text-[23px] font-medium text-ink outline-none transition-[background-color,scale] duration-100 active:scale-95 active:bg-[#3a3a43] focus-visible:ring-2 focus-visible:ring-gold/60";
  // the keyboard's focus stays where it was, or Enter would press the last key again
  const keep = (e: React.MouseEvent) => e.preventDefault();

  return (
    <Drawer open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())} title={t("split.till", { name: look.name })} bare onKeyDown={onKeyDown}>
      <div ref={box} className="select-none">
        <p role="status" className="sr-only">
          {t("split.putIn", { name: look.name, amount: f.money(partTotal(lit)) })}
        </p>
        {/* two rows of them at most: then they scroll, the next row peeking out */}
        {!alone && <div role="group" aria-label={t("split.title")} className="grid max-h-[158px] grid-cols-4 gap-2 overflow-y-auto overscroll-contain short:max-h-[140px] tiny:max-h-[84px]">
          {tiles.map((p) => {
            const item = itemOf(p);
            const on = p.key === lit.key;
            const total = partTotal(p);
            return (
              <button
                key={p.key}
                type="button"
                data-tile={p.key}
                aria-pressed={on}
                aria-label={t("split.putIn", { name: item.name, amount: f.money(total) })}
                onMouseDown={keep}
                onClick={() => put({ part: p.key })}
                className={cn("flex h-[66px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[15px] border-[1.5px] outline-none short:h-[58px] transition-[background-color,border-color,scale] duration-200 active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60", !on && "border-line bg-[#1d1d22]")}
                style={on ? { background: item.color, borderColor: item.color, color: inkOn(item.color) } : { color: item.color }}
              >
                <PickIcon item={item} className="h-[21px] w-[21px]" />
                <span data-sum className={cn("block max-w-full truncate px-1 text-sm font-semibold leading-none tabular-nums", !on && (total ? "text-ink" : "text-ink-3"))}>
                  {total ? write(total) : "–"}
                </span>
              </button>
            );
          })}
          <PickAll items={items} value="" onPick={(category) => put({ category })} label={t("form.allCategories")} phone>
            <button type="button" onMouseDown={keep} className="flex h-[66px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[15px] border-[1.5px] border-dashed short:h-[58px] border-line-strong text-ink-3 outline-none transition-[scale] duration-200 active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60">
              <Plus className="h-5 w-5" />
              <span className="max-w-full truncate px-1 text-[12.5px] leading-none">{t("split.another")}</span>
            </button>
          </PickAll>
        </div>}

        {/* everything in it so far; its height never changes, so nothing moves under a finger */}
        <div ref={tape} role="group" aria-label={t("split.prices", { name: look.name })} className="mt-2.5 flex h-[62px] flex-wrap content-start items-center gap-x-1 gap-y-1.5 overflow-y-auto overscroll-contain tiny:h-7">
          {prices.length === 0 && <p className="w-full self-center pt-5 text-center text-[13px] text-ink-3 tiny:pt-1">{t(alone ? "sum.tillHint" : "split.tillHint")}</p>}
          {runsOf(prices).map((run) => (
            <Price key={run.at} run={run} write={write} changing={run.at === at?.at} onClick={() => change(run.at)} />
          ))}
        </div>

        <div className="relative flex h-[52px] items-center short:h-[46px] justify-between gap-3 px-1">
          <span className="min-w-0 truncate text-[15px] font-medium text-ink-2">{look.name}</span>
          <span ref={now} className={cn("shrink-0 text-4xl font-semibold leading-none tracking-[-0.03em] tabular-nums", typed ? "text-ink" : "text-ink/30")}>
            {shown(typed) || write(0)}
          </span>
          <span ref={ghost} aria-hidden className="pointer-events-none absolute right-1 z-10 text-4xl font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink opacity-0" />
        </div>

        <div className="grid auto-rows-[50px] short:auto-rows-[44px] grid-cols-4 gap-[7px] text-ink" onMouseDown={keep}>
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", sep, "0", "-"].map((k, i) => (
            <button key={k} type="button" onClick={() => press(k)} aria-label={k === "-" ? t("split.discount") : undefined} className={key} style={{ gridColumn: (i % 3) + 1, gridRow: Math.floor(i / 3) + 1 }}>
              {k === "-" ? "−" : k}
            </button>
          ))}
          <button type="button" onClick={() => press("<")} aria-label={t("common.delete")} className={cn(key, "col-start-4 row-start-1")}>
            <Delete className="h-[22px] w-[22px]" />
          </button>
          <button type="button" onClick={() => press(TIMES)} aria-label={t("split.times")} title={t("split.times")} className={cn(key, "col-start-4 row-start-2")}>
            <X className="h-[21px] w-[21px]" />
          </button>
          <button
            type="button"
            onClick={() => press("+")}
            aria-label={t("split.plus", { name: look.name })}
            className="col-start-4 row-start-3 grid place-items-center rounded-[13px] outline-none transition-[background-color,scale] duration-200 active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60"
            style={{ background: look.color, color: inkOn(look.color) }}
          >
            <Plus className="h-7 w-7" />
          </button>
          <button type="button" onClick={close} className="col-start-4 row-start-4 rounded-[13px] bg-gold-soft px-1 text-base font-semibold text-gold-bright outline-none transition-[scale] duration-100 active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60">
            {t("common.done")}
          </button>
        </div>
      </div>
    </Drawer>
  );
}

/** One price of the ones a category adds up, or several of the same ("10.00 × 2"): tap it to change it. The sign before it is part of the sum. */
export function Price({ run: { price, at, times }, write, changing, onClick }: { run: Run; /** a number as it's written here, without its sign */ write: (n: number) => string; /** in the field right now */ changing?: boolean; onClick: () => void }) {
  const { t, f } = useI18n();
  const many = times > 1 ? ` ${TIMES} ${times}` : "";
  return (
    <span className="inline-flex items-center gap-1 text-sm text-ink-3">
      {(at > 0 || price < 0) && <span aria-hidden>{price < 0 ? "−" : "+"}</span>}
      <button
        type="button"
        // what's being typed keeps its place
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
        aria-label={t("split.changePrice", { amount: f.money(price) + many })}
        className={cn(
          "h-7 rounded-[9px] px-2 text-sm font-medium tabular-nums outline-none transition-[background-color,color,scale] active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60",
          changing ? "bg-gold-soft text-gold-bright" : "bg-white/[0.07] text-ink-2 hover:bg-white/[0.13] hover:text-ink",
        )}
      >
        {write(Math.abs(price))}
        {many && <span className={cn("font-semibold", changing ? "text-gold-bright" : "text-gold")}>{many}</span>}
      </button>
    </span>
  );
}
