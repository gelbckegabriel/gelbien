"use client";

import { ChevronDown, ChevronLeft, LayoutGrid, Package, Palette, Shapes } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import { inkOn, withPicked } from "@/lib/entry";
import { cn } from "@/lib/utils";
import { isSliding } from "../slide-over";
import { ICONS } from "../icons";
import { Panel } from "./panel";

export interface PickItem {
  /** "" stands for nothing picked yet */
  value: string;
  name: string;
  icon: string;
  color: string;
}

export interface PickerProps {
  items: PickItem[];
  value: string;
  onPick: (value: string) => void;
  label: string;
  /** nothing picked when trying to save */
  invalid?: boolean;
  /** one of your own, last among all of them: what it's called, and what makes it */
  custom?: { label: string; panel: React.ReactNode };
}

/** The colour the ticket takes from what's picked; EntryForm sets it, the strip moves it while it's swiped. */
const TINT = "--entry-tint";

/** Its category's icon; plain shapes while nothing's picked */
export function PickIcon({ item, className }: { item: PickItem; className?: string }) {
  const Icon = item.value === "" ? Shapes : (ICONS[item.icon] ?? Package);
  return <Icon className={className} />;
}

export function Disc({ item, on, className }: { item: PickItem; /** filled with its colour; the strip fills it itself as it passes the middle */ on?: boolean; className?: string }) {
  return (
    <span className={cn("relative grid place-items-center overflow-hidden rounded-full border border-white/[0.12] bg-[#1d1d22]", className)} style={{ color: item.color }}>
      <PickIcon item={item} className="h-[44%] w-[44%]" />
      <span data-fill className="absolute inset-0 grid place-items-center transition-opacity duration-200" style={{ background: item.color, color: inkOn(item.color), opacity: on === undefined ? undefined : on ? 1 : 0 }}>
        <PickIcon item={item} className="h-[44%] w-[44%]" />
      </span>
    </span>
  );
}

/** Left and right (and Home, End) move to another one, like any group of options. */
export function arrowKeys(e: React.KeyboardEvent, items: PickItem[], value: string, onPick: (value: string) => void) {
  const i = items.findIndex((x) => x.value === value);
  const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  const next = items[Math.max(0, Math.min(items.length - 1, to))];
  onPick(next.value);
  (e.currentTarget.querySelector(`[data-value="${CSS.escape(next.value)}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
}

// what the strip moves by: the width of one icon's place
const STEP = 66;

export interface StripHandle {
  /** Picks what's in the middle right now, if it hasn't been yet (still gliding). Says whether it did. */
  settle: () => boolean;
}

/**
 * Phones: the categories on a strip to swipe. Whichever stops in the middle is the one picked, and the ticket
 * hanging from it takes its colour on the way. Tapping one brings it to the middle.
 *
 * While it moves nothing renders: sizes, colour and name are set on the elements straight from the scroll
 * position, and the form hears about it once, when it stops. (No `scrollend`: Safari only just got it.)
 */
export function PickStrip({ items, value, onPick, label, invalid, ref }: PickerProps & { ref?: Ref<StripHandle> }) {
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<number>(undefined);
  const reduce = useReducedMotion();
  const at = items.findIndex((x) => x.value === value);

  const middle = () => Math.max(0, Math.min(items.length - 1, Math.round(box.current!.scrollLeft / STEP)));
  const paint = () => {
    const el = box.current!;
    const p = el.scrollLeft / STEP;
    for (let i = 0; i < el.children.length; i++) {
      const near = Math.max(0, 1 - Math.abs(i - p));
      const disc = el.children[i].firstElementChild as HTMLElement;
      disc.style.transform = `scale(${1 + 0.28 * near})`;
      (disc.querySelector("[data-fill]") as HTMLElement).style.opacity = String(Math.min(1, near * 1.6));
    }
  };
  // where it's gliding to after a value set some other way (tapped, a receipt, a known shop): the ones it passes
  // on the way aren't picks, even when the glide stutters (a busy phone) and seems to stop on one
  const heading = useRef<number | null>(null);
  const settle = () => {
    window.clearTimeout(timer.current);
    const i = middle();
    if (heading.current !== null) {
      if (i !== heading.current) return false;
      heading.current = null;
    }
    const next = items[i];
    if (!next || next.value === value) return false;
    onPick(next.value);
    return true;
  };
  // the latest one, for the timer
  const latest = useRef(settle);
  useLayoutEffect(() => {
    latest.current = settle;
  });
  useImperativeHandle(ref, () => ({ settle: () => latest.current() }), []);

  const passed = useRef(at);
  const onScroll = () => {
    paint();
    const i = middle();
    if (i !== passed.current) {
      passed.current = i;
      const form = box.current!.closest<HTMLElement>("[data-entry]");
      form?.style.setProperty(TINT, items[i].color);
      const name = form?.querySelector("[data-entry-name]");
      if (name) name.textContent = items[i].name;
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => latest.current(), 110);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // brings what's picked to the middle: at once when it opens or another side of the coin does, gliding when it's picked
  // some other way (tapped, the arrow keys, a receipt, a known merchant)
  const opened = useRef(false);
  const listed = items.map((x) => x.value).join("|");
  useLayoutEffect(() => {
    const el = box.current!;
    if (at >= 0 && Math.round(el.scrollLeft / STEP) !== at) {
      const glide = opened.current && !reduce && !isSliding();
      heading.current = glide ? at : null;
      el.scrollTo({ left: at * STEP, behavior: glide ? "smooth" : "auto" });
    }
    if (!opened.current || isSliding()) {
      opened.current = true;
      passed.current = at;
      paint();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when another one is picked, or it lists others
  }, [at, listed]);

  return (
    <div>
      <div
        ref={box}
        data-picks
        role="radiogroup"
        aria-label={label}
        aria-invalid={invalid || undefined}
        onScroll={onScroll}
        // a finger or the wheel takes over from a glide: wherever it stops is picked again
        onPointerDown={() => (heading.current = null)}
        onWheel={() => (heading.current = null)}
        onKeyDown={(e) => arrowKeys(e, items, value, onPick)}
        className="entry-strip flex h-[4.5rem] items-center"
        style={{ paddingInline: `calc(50% - ${STEP / 2}px)` }}
      >
        {items.map((item) => (
          <button
            key={item.value}
            type="button"
            role="radio"
            data-value={item.value}
            aria-checked={item.value === value}
            aria-label={item.name}
            tabIndex={item.value === value ? 0 : -1}
            onClick={() => onPick(item.value)}
            className="grid h-[4.25rem] shrink-0 snap-center place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
            style={{ width: STEP }}
          >
            <Disc item={item} className="h-[46px] w-[46px] [&_[data-fill]]:transition-none" />
          </button>
        ))}
      </div>
      <Pointer className="mx-auto mt-0.5" />
    </div>
  );
}

/** The strip on phones, the row with names on larger screens: what a form starts from. */
export function Picker({ swipe, strip, moreLabel, ...picker }: PickerProps & { swipe: boolean; strip: Ref<StripHandle>; moreLabel: { more: string; all: string } }) {
  return swipe ? (
    <div className="-mx-5">
      <PickStrip ref={strip} {...picker} />
    </div>
  ) : (
    <PickRow {...picker} moreLabel={moreLabel} />
  );
}

/** Saves what's on screen: a strip still gliding counts as picked, so that's settled first. */
export function useSettled<A extends unknown[]>(strip: React.RefObject<StripHandle | null>, save: (...args: A) => unknown) {
  const latest = useRef(save);
  useLayoutEffect(() => {
    latest.current = save;
  });
  return (...args: A) => {
    flushSync(() => {
      strip.current?.settle();
    });
    void latest.current(...args);
  };
}

// narrower than this and names run into each other
const COLUMN = 76;

/**
 * Larger screens: in view with their names, nothing to scroll (a mouse can't do it sideways); the pointer
 * moves. Every name has a column to itself. When there are more than fit, the first ones show, in the
 * user's order, and the last place opens all of them.
 */
export function PickRow({ items, value, onPick, label, invalid, custom, moreLabel }: PickerProps & { /** "More", and what all of them are called */ moreLabel: { more: string; all: string } }) {
  const box = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const pointer = useRef<HTMLSpanElement>(null);
  const opened = useRef(false);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = box.current!;
    setWidth(el.offsetWidth);
    const watch = new ResizeObserver(() => setWidth(el.offsetWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const columns = width ? Math.max(3, Math.floor(width / COLUMN)) : items.length;
  // a narrow window (or a tablet with a mouse) gets two rows
  const room = columns * (width && width < 700 ? 2 : 1);
  const fits = items.length <= room;
  const shown = fits ? items : withPicked(items, room - 1, items.find((x) => x.value === value));
  const places = shown.length + (fits ? 0 : 1);
  // even rows, rather than one left alone on the last
  const perRow = Math.ceil(places / Math.ceil(places / columns));
  const place = width ? Math.min(92, Math.floor(width / perRow)) : COLUMN;

  useLayoutEffect(() => {
    const on = row.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    const el = pointer.current;
    if (!el || !width) return;
    el.style.opacity = on ? "1" : "0";
    if (on) {
      // at once as it opens or the window changes; it glides when another is picked
      el.style.transition = opened.current ? "" : "none";
      el.style.transform = `translateX(${on.offsetLeft + on.offsetWidth / 2}px)`;
      opened.current = true;
    }
  }, [value, width, place, shown.length]);

  const tabbable = items.some((x) => x.value === value) ? value : items[0]?.value;
  return (
    <div ref={box} className="relative">
      <div
        ref={row}
        data-picks
        role="radiogroup"
        aria-label={label}
        onKeyDown={(e) => arrowKeys(e, shown, value, onPick)}
        className={cn("mx-auto flex min-h-24 flex-wrap justify-center gap-y-3 rounded-2xl pt-1.5 transition-shadow short:min-h-[5.5rem]", invalid && "shadow-[0_0_0_1.5px_#f2605f80]")}
        style={{ maxWidth: perRow * place }}
      >
        {shown.map((item) => (
          <NamedDisc key={item.value} item={item} on={item.value === value} tabbable={item.value === tabbable} onPick={onPick} width={place} />
        ))}
        {!fits && (
          <PickAll items={items} value={value} onPick={onPick} label={moreLabel.all} phone={false} align="end" custom={custom}>
            <button type="button" className="group/pick flex flex-col items-center gap-2.5 rounded-xl text-center text-ink-3 outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60" style={{ width: place }}>
              <span className="grid h-12 w-12 place-items-center rounded-full border border-dashed border-white/25 transition-[border-color,translate] duration-300 group-hover/pick:-translate-y-0.5 group-hover/pick:border-white/50">
                <LayoutGrid className="h-[18px] w-[18px]" />
              </span>
              <span className="px-1 text-[11.5px] leading-tight">
                {moreLabel.more} <span className="tabular-nums">({items.length - shown.length})</span>
              </span>
            </button>
          </PickAll>
        )}
      </div>
      <div className="mt-2 h-2.5">
        <span ref={pointer} className="absolute bottom-0 left-0 -ml-2.5 opacity-0 transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.3,1.25,0.5,1)] motion-reduce:transition-none">
          <Pointer />
        </span>
      </div>
    </div>
  );
}

export function NamedDisc({ item, on, tabbable, onPick, width }: { item: PickItem; on: boolean; tabbable: boolean; onPick: (value: string) => void; width?: number }) {
  return (
    <button
      type="button"
      role="radio"
      data-value={item.value}
      aria-checked={on}
      tabIndex={tabbable ? 0 : -1}
      title={item.name}
      onClick={() => onPick(item.value)}
      className={cn("group/pick flex min-w-0 flex-col items-center gap-2.5 rounded-xl text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-gold/60", on ? "text-ink" : "text-ink-3 hover:text-ink")}
      style={{ width }}
    >
      <span
        className={cn(
          "transition-[scale,translate] duration-300 ease-[cubic-bezier(0.3,1.5,0.5,1)] group-active/pick:scale-95 motion-reduce:transition-none",
          on ? "scale-[1.2]" : "group-hover/pick:-translate-y-0.5 group-hover/pick:scale-105",
        )}
      >
        <Disc item={item} on={on} className="h-12 w-12" />
      </span>
      {/* inside its own column, always: two lines at most, a word too long for it broken */}
      <span className={cn("line-clamp-2 w-full px-0.5 text-[11.5px] leading-tight tracking-tight [overflow-wrap:break-word]", on && "font-semibold")}>{item.name}</span>
    </button>
  );
}

/** A phone's form name, opening all of them: the strip is a long swipe with many. */
export function AllPicksButton({ children, ...picker }: PickerProps & { children: React.ReactNode }) {
  return (
    <PickAll {...picker} phone>
      <button type="button" aria-label={picker.label} className="-my-1.5 inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-lg px-2 outline-none transition-colors active:bg-white/5 focus-visible:ring-2 focus-visible:ring-gold/60">
        {children}
        <ChevronDown className="h-4 w-4 shrink-0 text-ink-3" />
      </button>
    </PickAll>
  );
}

/** All of them at once, in a grid: opened from the strip's name on phones, from "More" in the row. */
export function PickAll({ items, value, onPick, label, phone, align, custom, children }: PickerProps & { phone: boolean; align?: "start" | "center" | "end"; /** the button that opens it */ children: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  const [making, setMaking] = useState(false);
  const pick = (v: string) => {
    setOpen(false);
    onPick(v);
  };
  const named = items.filter((x) => x.value !== "");
  const tabbable = named.some((x) => x.value === value) ? value : named[0]?.value;
  return (
    <Panel
      phone={phone}
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setMaking(false);
      }}
      title={making && custom ? custom.label : label}
      trigger={children}
      align={align}
      className={cn("p-4", making ? "w-[35rem]" : "w-[27rem]")}
    >
      {making && custom ? (
        // as tall as there's room for: the colours stay, only the icons scroll
        <div className={cn(!phone && "flex h-[min(25rem,calc(var(--radix-popover-content-available-height)-2.25rem))] flex-col")}>
          <button type="button" onClick={() => setMaking(false)} className="-ml-2 mb-3 inline-flex h-9 shrink-0 items-center gap-1 self-start rounded-[10px] pl-1.5 pr-3 text-sm text-ink-2 outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60">
            <ChevronLeft className="h-[17px] w-[17px]" /> {label}
          </button>
          <div className={cn(!phone && "min-h-0 flex-1")}>{custom.panel}</div>
        </div>
      ) : (
      <div role="radiogroup" aria-label={label} onKeyDown={(e) => arrowKeys(e, named, value, (v) => onPick(v))} className={cn("grid gap-y-4 pt-1.5", phone ? "grid-cols-4" : "grid-cols-5")}>
        {named.map((item) => (
          <NamedDisc key={item.value} item={item} on={item.value === value} tabbable={item.value === tabbable} onPick={pick} />
        ))}
        {custom && (
          <button
            type="button"
            onClick={(e) => {
              setMaking(true);
              // the list may have been scrolled down to it
              e.currentTarget.closest(".overflow-y-auto")?.scrollTo({ top: 0 });
            }}
            className="group/pick flex flex-col items-center gap-2.5 rounded-xl text-center text-ink-2 outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60">
            <span className="grid h-12 w-12 place-items-center rounded-full border border-dashed border-white/30 text-gold transition-[border-color,translate] duration-300 group-hover/pick:-translate-y-0.5 group-hover/pick:border-gold/60">
              <Palette className="h-5 w-5" />
            </span>
            <span className="px-0.5 text-[11.5px] leading-tight">{custom.label}</span>
          </button>
        )}
      </div>
      )}
    </Panel>
  );
}

/** The little arrow the ticket hangs from */
function Pointer({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block h-0 w-0 border-x-[10px] border-b-[10px] border-x-transparent border-b-[var(--entry-tint)] transition-colors duration-200", className)} />;
}
