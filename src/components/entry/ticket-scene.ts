import { copyOf } from "@/lib/copy-of";
import { painted } from "@/lib/motion";

/*
 * A form's ticket leaving it as the form closes: torn off into its list (tear-off.ts), or through the shredder
 * (shredder.ts). It's made of copies laid over the app, which can be used from the start: nothing waits for it.
 */

export const box = (className: string, style: Partial<CSSStyleDeclaration> = {}, ...children: Node[]) => {
  const el = document.createElement("div");
  el.className = className;
  Object.assign(el.style, style);
  el.append(...children);
  return el;
};

/** Lifts the open form's ticket off it; nothing with reduced motion, or no ticket. The form then closes under it, on phones fading where it is instead of dropping (`data-lifted` in globals.css). */
export function liftTicket() {
  const ticket = document.querySelector<HTMLElement>('[role="dialog"][data-state="open"] [data-ticket]');
  if (!ticket || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  const from = ticket.getBoundingClientRect();
  // a form that scrolls shows only a part of it, so that's how it starts
  const form = ticket.closest(".overflow-y-auto")?.getBoundingClientRect();
  const size = { width: ticket.offsetWidth, height: ticket.offsetHeight };
  const tint = getComputedStyle(ticket).getPropertyValue("--entry-tint");
  const scene = box("over-app");
  scene.inert = true;
  const running: Animation[] = [];
  return {
    ticket,
    from,
    ...size,
    /** what's seen of it: from `head` down to `foot` */
    head: Math.max(0, form?.top ?? 0),
    foot: Math.min(from.bottom, form?.bottom ?? from.bottom),
    scene,
    running,
    /** The ticket as it's seen, at its size and in its colour, which the form gives it */
    copy: () => {
      const { copy } = copyOf(ticket);
      Object.assign(copy.style, { width: `${size.width}px`, height: `${size.height}px` });
      copy.style.setProperty("--entry-tint", tint);
      return copy;
    },
    /** Puts it on the screen where the ticket was. One at a time: whatever another was still doing is over. */
    show: (...parts: Node[]) => {
      scene.append(...parts);
      document.querySelector(".over-app")?.remove();
      document.body.append(scene);
      ticket.style.visibility = "hidden";
      document.documentElement.dataset.lifted = "";
    },
    /** An animation of it, held at its start until `start` */
    play: (el: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions) => {
      const a = el.animate(frames, { fill: "both", ...timing });
      a.pause();
      running.push(a);
      return a;
    },
    /** All of it at once, when the app has drawn itself without it: Safari's clock would run meanwhile. */
    start: () => void painted().then(() => running.forEach((a) => a.play())),
    end: () => {
      scene.remove();
      if (!document.querySelector(".over-app")) delete document.documentElement.dataset.lifted;
    },
  };
}

/** Where something lives on the screen right now: what's marked `data-home` with its id (its row in a list) */
export function homeOf(id: string) {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-home="${CSS.escape(id)}"]`)) {
    const at = el.getBoundingClientRect();
    if (at.height > 0 && at.bottom > 0 && at.top < window.innerHeight) return { el, at };
  }
  return null;
}

/** It got home: its row glows for a moment. */
export const glow = (el: HTMLElement, delay = 0) =>
  el.animate([{ backgroundColor: "#d9b45f00" }, { backgroundColor: "#d9b45f2e", offset: 0.25 }, { backgroundColor: "#d9b45f00" }], { duration: 1100, delay, easing: "ease-out" });
