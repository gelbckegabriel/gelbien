"use client";

import { GripVertical } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Component, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useI18n } from "@/lib/i18n";
import { FOLD_AWAY, REVEAL } from "@/lib/motion";
import { edgeScroll, moved, placeInGrid, placeInList, shiftsFor, type Place } from "@/lib/reorder";
import { cn } from "@/lib/utils";

/** What a lifted piece looks like, for the element inside its row */
export const LIFTED = "bg-[#24242b] shadow-[0_18px_34px_-6px_#000000b3] ring-[1.5px] ring-gold";

/** How long the others take to make room, and a piece to settle where it's let go */
const ROOM = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
const SETTLE = 200;
/** How long a finger rests on the dots before the piece comes along, and how far it may stray meanwhile: sooner or further, it was scrolling */
const HOLD = 400;
const STRAY = 8;
/** A mouse only has to move this far */
const PULL = 3;

interface Props<T> {
  items: T[];
  onChange: (items: T[]) => void;
  /** said when it's moved with the keyboard, and what its dots are called */
  nameOf: (item: T) => string;
  /** in rows and columns, not one under the other */
  grid?: boolean;
  /** one has just been picked up */
  onLift?: () => void;
  className?: string;
  itemClassName?: string;
  slotClassName?: string;
  /** what goes in each place; `grip` is what it's dragged by, `held` while it is */
  children: (item: T, grip: React.ReactNode, held: boolean) => React.ReactNode;
  /** comes after the last one, in the same grid */
  after?: React.ReactNode;
}

interface Drag {
  key: string;
  from: number;
  to: number;
  /** the pointer now, and where on the piece it holds it */
  x: number;
  y: number;
  gx: number;
  gy: number;
  y0: number;
  rows: HTMLElement[];
  /** where its row was laid out a frame ago */
  top: number;
  stop: () => void;
}

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const placeOf = (el: HTMLElement): Place => ({ left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight });
const pieceOf = (row: HTMLElement) => row.firstElementChild as HTMLElement;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * A list put in order by hand: each piece is dragged by its dots, the others make room, and a dashed outline shows
 * where it will land. A finger has to rest on them for a moment first: one that's only scrolling, even from there,
 * scrolls. The arrow keys do the same on the dots. Every order in the app is set with this, so they all feel the same.
 *
 * While one is held nothing re-renders: every frame it's drawn under the pointer and the others are moved out of
 * its way with transforms, all from where the rows are laid out right then, so it follows a page that scrolls (it
 * does by itself near the edges) or a section that closes above it. The new order is told once, when it has settled.
 */
export function DragList<T extends { key: string }>({ items, onChange, nameOf, grid = false, onLift, className, itemClassName, slotClassName, children, after }: Props<T>) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLSpanElement>(null);
  const drag = useRef<Drag | null>(null);
  /** a finger resting on the dots, nothing picked up yet: how to forget it */
  const resting = useRef<(() => void) | null>(null);
  const landed = useRef(false);
  const refocus = useRef<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const order = items.map((x) => x.key).join("|");

  const latest = useRef({ items, onChange, onLift });
  useLayoutEffect(() => {
    latest.current = { items, onChange, onLift };
  });
  // left the page with one held
  useEffect(
    () => () => {
      resting.current?.();
      drag.current?.stop();
    },
    [],
  );
  // moving a row in the page can take the focus off it
  useLayoutEffect(() => {
    if (refocus.current) box.current?.querySelector<HTMLElement>(`[data-grip="${refocus.current}"]`)?.focus();
    refocus.current = null;
  }, [order]);

  const rowOf = (key: string) => box.current!.querySelector<HTMLElement>(`[data-drag="${key}"]`)!;

  const draw = () => {
    const d = drag.current!;
    const places = d.rows.map(placeOf);
    const me = places[d.from];
    // something above it closed: the page goes along, so what's around it stays in view
    if (me.top !== d.top) window.scrollBy({ top: me.top - d.top, behavior: "instant" });
    d.top = me.top;
    let area = box.current!.getBoundingClientRect();
    const bars = { top: 72, bottom: innerHeight - (innerWidth < 1024 ? 76 : 0), zone: 84 };
    const by = edgeScroll(d.y, bars, area);
    // one picked up right there stays until it's taken towards the edge
    if (by && Math.sign(d.y - d.y0) === Math.sign(by)) {
      window.scrollBy({ top: by, behavior: "instant" });
      area = box.current!.getBoundingClientRect();
    }
    const give = grid ? 14 : 8;
    const top = clamp(d.y - d.gy - area.top, -give, area.height - me.height + give);
    const pull = d.x - d.gx - area.left;
    const left = grid ? clamp(pull, -give, area.width - me.width + give) : me.left + clamp((pull - me.left) * 0.1, -4, 4);
    d.to = grid ? placeInGrid(places, left, top) : placeInList(places, d.from, top);
    const shifts = shiftsFor(places, d.from, d.to, grid);
    d.rows.forEach((row, i) => {
      const s = shifts[i];
      const tilt = still() ? "" : grid ? " rotate(-2deg) scale(1.03)" : " rotate(-0.6deg)";
      pieceOf(row).style.transform = i === d.from ? `translate3d(${left - me.left}px, ${top - me.top}px, 0)${tilt}` : s.x || s.y ? `translate3d(${s.x}px, ${s.y}px, 0)` : "";
    });
    const piece = pieceOf(d.rows[d.from]);
    const face = piece.firstElementChild as HTMLElement;
    Object.assign(slot.current!.style, {
      left: `${me.left + shifts[d.from].x + piece.offsetLeft + face.offsetLeft}px`,
      top: `${me.top + shifts[d.from].y + piece.offsetTop + face.offsetTop}px`,
      width: `${face.offsetWidth}px`,
      height: `${face.offsetHeight}px`,
    });
    slot.current!.hidden = false;
  };

  const grab = (key: string, e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !e.isPrimary || drag.current) return;
    // no text selected under what drags
    e.preventDefault();
    const { pointerId } = e;
    const finger = e.pointerType !== "mouse";
    // where it's picked up: for a finger, where it is by then
    let { clientX: x0, clientY: y0 } = e;
    let holding = 0;
    const root = document.documentElement;
    let frame = 0;
    let settling = 0;

    const clear = () => {
      for (const row of drag.current?.rows ?? []) Object.assign(pieceOf(row).style, { transform: "", transition: "", zIndex: "" });
      drag.current = null;
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      clearTimeout(settling);
      clearTimeout(holding);
      resting.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", escape, true);
      root.style.overflowAnchor = "";
      document.body.style.cursor = "";
      if (slot.current) slot.current.hidden = true;
      clear();
      setHeld(null);
    };
    const lift = () => {
      resting.current = null;
      const rows = latest.current.items.map((x) => rowOf(x.key));
      const from = latest.current.items.findIndex((x) => x.key === key);
      if (from < 0) return stop();
      const r = rows[from].getBoundingClientRect();
      drag.current = { key, from, to: from, x: x0, y: y0, y0, gx: x0 - r.left, gy: y0 - r.top, rows, top: rows[from].offsetTop, stop };
      rows.forEach((row, i) => Object.assign(pieceOf(row).style, i === from ? { zIndex: "20" } : { transition: still() ? "" : ROOM }));
      // the scroll is ours to correct
      root.style.overflowAnchor = "none";
      document.body.style.cursor = "grabbing";
      flushSync(() => {
        setHeld(key);
        latest.current.onLift?.();
      });
      const loop = () => {
        draw();
        frame = requestAnimationFrame(loop);
      };
      loop();
    };
    const settle = (keep: boolean) => {
      const d = drag.current;
      if (!d) return stop();
      // where the pointer is now, even if no frame was drawn since
      draw();
      cancelAnimationFrame(frame);
      const to = keep ? d.to : d.from;
      const shifts = shiftsFor(d.rows.map(placeOf), d.from, to, grid);
      const ms = still() ? 0 : SETTLE;
      d.rows.forEach((row, i) => {
        if (i === d.from) pieceOf(row).style.transition = `transform ${ms}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        pieceOf(row).style.transform = `translate3d(${shifts[i].x}px, ${shifts[i].y}px, 0)`;
      });
      slot.current!.hidden = true;
      setHeld(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      settling = window.setTimeout(() => {
        // each is already drawn where the new order lays it out
        landed.current = true;
        const { items: now, onChange: tell } = latest.current;
        const same = now.map((x) => x.key).join() === d.rows.map((r) => r.dataset.drag).join();
        stop();
        flushSync(() => {
          if (same && to !== d.from) tell(moved(now, d.from, to));
        });
        landed.current = false;
      }, ms);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (!drag.current) {
        const far = Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY);
        if (finger) {
          if (far > STRAY) return stop();
          [x0, y0] = [ev.clientX, ev.clientY];
        } else if (far > PULL) lift();
      }
      if (drag.current) Object.assign(drag.current, { x: ev.clientX, y: ev.clientY });
    };
    const drop = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      move(ev);
      settle(true);
    };
    const cancel = () => settle(false);
    const escape = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !drag.current) return;
      ev.stopPropagation();
      settle(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", escape, true);
    if (!finger) return;
    resting.current = stop;
    holding = window.setTimeout(lift, HOLD);
  };

  const step = (key: string, by: -1 | 1) => {
    const from = items.findIndex((x) => x.key === key);
    const to = from + by;
    if (drag.current || to < 0 || to >= items.length) return;
    refocus.current = key;
    setSaid(t("cfg.moved", { name: nameOf(items[from]), place: to + 1, total: items.length }));
    onChange(moved(items, from, to));
  };

  return (
    <div ref={box} className="relative">
      <span ref={slot} aria-hidden hidden className={cn("pointer-events-none absolute rounded-2xl border-[1.5px] border-dashed border-gold/55 bg-gold/[0.07]", slotClassName)} />
      <Glide box={box} skip={landed}>
        <ul className={className}>
          <AnimatePresence initial={false} mode={grid ? "popLayout" : "sync"}>
            {items.map((item) => (
              <Row key={item.key} id={item.key} grid={grid} className={itemClassName}>
                {children(
                  item,
                  <Grip
                    drag={drag}
                    data-grip={item.key}
                    aria-label={t("cfg.grip", { name: nameOf(item) })}
                    title={t("cfg.grip", { name: nameOf(item) })}
                    onPointerDown={(e) => grab(item.key, e)}
                    onKeyDown={(e) => {
                      const by = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : 0;
                      if (!by) return;
                      e.preventDefault();
                      step(item.key, by);
                    }}
                    // what holding a finger opens on some phones
                    onContextMenu={(e) => (resting.current || drag.current) && e.preventDefault()}
                    className="relative z-10 grid h-11 w-8 shrink-0 cursor-grab touch-pan-y select-none place-items-center rounded-lg text-ink-3/80 outline-none transition-colors [-webkit-touch-callout:none] hover:text-gold-bright focus-visible:ring-2 focus-visible:ring-gold/60 active:cursor-grabbing active:text-gold-bright"
                  >
                    <GripVertical className="h-[18px] w-[18px]" aria-hidden />
                  </Grip>,
                  held === item.key,
                )}
              </Row>
            ))}
          </AnimatePresence>
          {after}
        </ul>
      </Glide>
      <span role="status" className="sr-only">
        {said}
      </span>
    </div>
  );
}

/** The dots. The page scrolls under a finger that starts there, until it holds a piece: Safari only listens to a "no" that was there before the touch, so it's set once, here */
function Grip({ drag, ...props }: { drag: React.RefObject<Drag | null> } & React.ComponentProps<"button">) {
  const dots = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = dots.current!;
    const stay = (e: TouchEvent) => {
      if (drag.current && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchmove", stay, { passive: false });
    return () => el.removeEventListener("touchmove", stay);
  }, [drag]);
  return <button ref={dots} type="button" {...props} />;
}

/** A place in the list. What's drawn somewhere else while dragging is the piece inside, never the place. */
function Row({ id, grid, className, children, ref }: { id: string; grid: boolean; className?: string; children: React.ReactNode; ref?: React.Ref<HTMLLIElement> }) {
  return (
    <motion.li
      ref={ref}
      data-drag={id}
      initial={grid ? { opacity: 0 } : { height: 0, opacity: 0, overflow: "hidden" }}
      animate={grid ? { opacity: 1 } : { height: "auto", opacity: 1, transition: REVEAL, transitionEnd: { overflow: "visible" } }}
      exit={grid ? { opacity: 0, transition: { duration: 0.18 } } : { height: 0, opacity: 0, overflow: "hidden", transition: FOLD_AWAY }}
      className={cn("relative", className)}
    >
      <div className="relative">{children}</div>
    </motion.li>
  );
}

/**
 * Slides each piece from where it was to where a new order (the arrow keys, one taken out, "Reset") puts it. Each
 * slide adds to the ones still going, so pressing an arrow key quickly doesn't make them jump.
 */
class Glide extends Component<{ box: React.RefObject<HTMLDivElement | null>; skip: React.RefObject<boolean>; children: React.ReactNode }> {
  rows = () => [...(this.props.box.current?.querySelectorAll<HTMLElement>("[data-drag]") ?? [])].filter((el) => el.offsetParent === this.props.box.current);

  getSnapshotBeforeUpdate() {
    return new Map(this.rows().map((el) => [el, placeOf(el)]));
  }

  componentDidUpdate(_: unknown, __: unknown, before: Map<HTMLElement, Place>) {
    if (this.props.skip.current || still()) return;
    for (const el of this.rows()) {
      const was = before.get(el);
      const x = was ? was.left - el.offsetLeft : 0;
      const y = was ? was.top - el.offsetTop : 0;
      if (x || y) el.animate({ transform: [`translate3d(${x}px, ${y}px, 0)`, "translate3d(0, 0, 0)"] }, { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)", composite: "add" });
    }
  }

  render() {
    return this.props.children;
  }
}
