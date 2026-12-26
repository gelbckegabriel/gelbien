import { SHRED, shredPlan } from "@/lib/shred";
import { box, glow, homeOf, liftTicket } from "./ticket-scene";

const EASE = { up: "cubic-bezier(0.3, 0.9, 0.3, 1)", through: "cubic-bezier(0.45, 0.1, 0.6, 0.95)", fall: "cubic-bezier(0.5, 0, 0.9, 0.6)" };

/**
 * Deletes what's on the ticket for the eye: call it as the form is closed. The ticket leaves it, goes through a
 * shredder over the app, and is gone. Only transforms and opacity, all of them started at once.
 */
export function shredTicket() {
  const lifted = liftTicket();
  if (!lifted) return;
  const { width, height, from, head, foot, scene, running } = lifted;
  const { slot, scale, left, strips } = shredPlan({ width, height }, { width: window.innerWidth, height: window.innerHeight });
  const tall = height * scale;
  const { lift, feed, fall, apart } = SHRED;
  const all = lift + feed + fall + apart;
  const at = (ms: number) => ms / all;

  // Over the slot: the ticket, cut off at it. It starts as much of it as the form showed: while it's lifted the cut
  // under it comes up to the slot, and the one over it to the top of the screen.
  const deep = height + window.innerHeight;
  const whole = box("shred-whole", {}, lifted.copy());
  const over = box("shred-over", { top: `${slot - deep - head}px`, height: `${deep}px` }, whole);
  const uncovered = box("shred-over", { top: `${head}px`, height: "100%" }, over);
  const y = (top: number) => top - slot + deep;

  // Under it: a copy per strip, showing its own part. It hangs from the slot, so that's where it turns.
  const under = box("shred-under", { top: `${slot}px` });
  // off the screen, turned as they are by then
  const below = window.innerHeight - slot + 40;
  const hanging = strips.map((s) => {
    const copy = lifted.copy();
    copy.style.transform = `scale(${scale}) translateX(${-s.x}px)`;
    const paper = box("shred-paper", { height: `${tall}px` }, copy);
    const strip = box("shred-strip", { left: `${left + s.x * scale}px`, width: `${s.width * scale}px` }, paper);
    under.append(strip);
    return { ...s, strip, paper };
  });

  const dark = box("shred-dark");
  const shade = box("shred-shade", {}, dark);
  const mouth = box("shred-slot", { top: `${slot}px`, left: `${left - 22}px`, width: `${width * scale + 44}px` });
  lifted.show(shade, under, uncovered, mouth);

  const play = (el: HTMLElement, frames: Keyframe[]) => lifted.play(el, frames, { duration: all });
  // a box that clips moves one way, what's in it as much the other: only its edge is seen to move
  const cut = (el: HTMLElement, start: number, end: number) =>
    play(el, [{ transform: `translateY(${start}px)`, easing: EASE.up }, { transform: `translateY(${end}px)`, offset: at(lift) }, { transform: `translateY(${end}px)` }]);
  cut(uncovered, 0, -head);
  cut(over, foot - slot, head);
  play(whole, [
    { transform: `translate(${from.left}px, ${y(from.top) - (foot - slot)}px) scale(1)`, easing: EASE.up },
    { transform: `translate(${left}px, ${y(slot - tall)}px) scale(${scale})`, offset: at(lift), easing: EASE.through },
    { transform: `translate(${left}px, ${y(slot)}px) scale(${scale})`, offset: at(lift + feed) },
    { transform: `translate(${left}px, ${y(slot)}px) scale(${scale})` },
  ]);
  for (const { strip, paper, turn, late } of hanging) {
    play(paper, [
      { transform: `translateY(${-tall}px)` },
      { transform: `translateY(${-tall}px)`, offset: at(lift), easing: EASE.through },
      { transform: "translateY(0px)", offset: at(lift + feed) },
      { transform: "translateY(0px)" },
    ]);
    const go = lift + feed + late * apart;
    play(strip, [
      { transform: "translateY(0px) rotate(0deg)" },
      { transform: "translateY(0px) rotate(0deg)", offset: at(lift), easing: "ease-in" },
      { transform: `translateY(0px) rotate(${turn}deg)`, offset: at(go), easing: EASE.fall },
      { transform: `translateY(${below}px) rotate(${turn * 3}deg)`, offset: at(go + fall) },
      { transform: `translateY(${below}px) rotate(${turn * 3}deg)` },
    ]);
  }
  play(mouth, [
    { transform: "scaleX(0)", opacity: 0 },
    { transform: "scaleX(0)", opacity: 0, offset: at(lift * 0.4), easing: EASE.up },
    { transform: "scaleX(1)", opacity: 1, offset: at(lift) },
    { transform: "scaleX(1)", opacity: 1, offset: at(lift + feed), easing: EASE.fall },
    { transform: "scaleX(0)", opacity: 0, offset: at(lift + feed + 220) },
    { transform: "scaleX(0)", opacity: 0 },
  ]);
  // it dims right away, as the form goes: waiting too, the app would show bright for a moment
  dark.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
  const last = play(shade, [{ opacity: 1 }, { opacity: 1, offset: at(lift + feed) }, { opacity: 0 }]);
  last.onfinish = lifted.end;
  lifted.start();

  clearTimeout(kept?.timer);
  kept = { scene, running, last, over: [uncovered, over], whole, mouth, shade, at: { left, top: y(slot - tall), scale }, y, height, timer: window.setTimeout(() => (kept = null), KEEP_MS) };
}

// what went through the shredder last, for as long as its message offers Undo
const KEEP_MS = 12_000;
let kept: {
  scene: HTMLElement;
  running: Animation[];
  last: Animation;
  over: HTMLElement[];
  whole: HTMLElement;
  mouth: HTMLElement;
  shade: HTMLElement;
  /** where the ticket stands over the slot, before it goes in */
  at: { left: number; top: number; scale: number };
  /** from the screen's height to the one it's placed by */
  y: (top: number) => number;
  height: number;
  timer: number;
} | null = null;

/** Quicker than it went in: it's already decided */
const BACK = { rate: 1.5, home: 340 };

/**
 * Undo, for the eye: the strips come back up through the slot, whole again, and the ticket goes home: to what's
 * marked `data-home` with its id, wherever that is on the screen (its row in a list), or it fades where it is.
 */
export function unshredTicket(id: string) {
  const back = kept;
  kept = null;
  if (!back) return;
  const { scene, running, last, over, whole, mouth, shade, at, y, height } = back;
  clearTimeout(back.timer);
  last.onfinish = null;
  if (!scene.isConnected) document.body.append(scene);
  for (const a of running) {
    a.playbackRate = BACK.rate;
    a.reverse();
  }
  const fade = (el: HTMLElement, duration: number) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration, fill: "forwards", easing: "ease-out" });
  const home = () => {
    // out of the slot: that's as far back as it goes, the form it was lifted from is closed
    for (const a of running) a.pause();
    fade(mouth, 180);
    fade(shade, BACK.home);
    for (const el of over) el.style.overflow = "visible";
    const row = homeOf(id);
    const start = { transform: `translate(${at.left}px, ${at.top}px) scale(${at.scale})`, opacity: 1 };
    const width = whole.offsetWidth;
    const small = row ? Math.min(at.scale, (row.at.height * 1.5) / height) : at.scale;
    const end = row
      ? `translate(${row.at.left + (row.at.width - width * small) / 2}px, ${y(row.at.top + (row.at.height - height * small) / 2)}px) scale(${small})`
      : `translate(${at.left}px, ${at.top - 18}px) scale(${at.scale})`;
    whole.animate([start, { opacity: row ? 1 : 0.4, offset: 0.6 }, { transform: end, opacity: 0 }], { duration: BACK.home, easing: "cubic-bezier(0.5, 0, 0.3, 1)", fill: "forwards" }).onfinish = () => scene.remove();
    if (row) glow(row.el, BACK.home * 0.75);
  };
  const watch = () => {
    if (Number(running[0].currentTime) <= SHRED.lift) home();
    else requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
}
