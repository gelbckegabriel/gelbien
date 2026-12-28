import { box, glow, homeOf, liftTicket } from "./ticket-scene";

/** In ms: the tear, and the way to the list; the stub falls meanwhile, and the form's edges let go of the ticket */
const TORN = { tear: 190, pause: 30, home: 540, stub: 640, free: 160 };
const EASE = { out: "ease-out", fall: "cubic-bezier(0.5, 0, 0.9, 0.6)", home: "cubic-bezier(0.5, 0, 0.2, 1)" };

// what was just saved, while its ticket is on its way: its row opens for it (Agenda)
let landing: string | null = null;
export const isLanding = (id: string) => landing === id;
/** In s, from when its row is there: when what's on it shows, as the ticket gets to it */
export const LANDS = 0.62;

/** Where its stub tears off, from the ticket's own corner: its dotted line, down its side or across it, or the last of its other lines while that one is out of view */
function tearOf(ticket: HTMLElement, from: DOMRect, head: number, foot: number) {
  const down = ticket.querySelector(".tear-v")?.getBoundingClientRect();
  if (down) return { x: down.left + down.width / 2 - from.left, y: 0 };
  const across = (lines: string) =>
    [...ticket.querySelectorAll(lines)]
      .map((el) => el.getBoundingClientRect())
      .map((r) => r.top + r.height / 2)
      .findLast((y) => y > head + 80 && y < foot - 24);
  const y = across(".tear-h") ?? across("[data-rule]");
  return y === undefined ? null : { x: 0, y: y - from.top };
}

/** The way to the Expenses page that's in view: its tab on phones, its line in the sidebar */
const expensesTab = () => [...document.querySelectorAll<HTMLElement>('nav a[href="/expenses"]')].find((a) => a.getClientRects().length > 0);

/**
 * Something new was saved, for the eye: call it as its form is closed. The ticket tears along its dotted line, the
 * stub falls, and the rest goes to where it's now kept: its row (`data-home`), which opens for it, or the Expenses
 * tab when that isn't on the screen.
 */
export function tearTicket(id: string) {
  const lifted = liftTicket();
  if (!lifted) return;
  const { ticket, from, width, height, head, foot, play } = lifted;
  const screen = window.innerHeight;
  const cut = tearOf(ticket, from, head, foot);
  const main = { width: cut?.x || width, height: cut?.y || height };
  const kept = box("torn", { left: `${from.left}px`, top: `${from.top}px`, width: `${main.width}px`, height: `${main.height}px` }, lifted.copy());
  const parts = [kept];
  if (cut) {
    const rest = lifted.copy();
    rest.style.transform = `translate(${-cut.x}px, ${-cut.y}px)`;
    const stub = box("torn", { left: `${from.left + cut.x}px`, top: `${from.top + cut.y}px`, width: `${width - cut.x}px`, height: `${height - cut.y}px` }, rest);
    parts.unshift(stub);
    const below = screen - from.top - cut.y + 60;
    // it gives on one side first: at the top of a line down its side, at the right of one across
    if (cut.x) stub.style.transformOrigin = "0 100%";
    play(
      stub,
      cut.x
        ? [{ transform: "none", easing: EASE.out }, { transform: "translate(7px, 0px) rotate(1.8deg)", offset: 0.3, easing: EASE.fall }, { transform: `translate(46px, ${below}px) rotate(13deg)` }]
        : [{ transform: "none", easing: EASE.out }, { transform: "translate(2px, 9px) rotate(2.4deg)", offset: 0.3, easing: EASE.fall }, { transform: `translate(-14px, ${below}px) rotate(15deg)` }],
      { duration: TORN.stub },
    );
  }

  // It starts as much of it as the form showed, and the form's edges let go of it: two boxes that clip, each moving
  // one way and what's in it as much the other, so that only their edges are seen to move.
  const inside = box("torn-view", { height: `${screen}px` }, ...parts);
  const under = box("torn-view torn-view--cut", { top: `${-head}px`, height: `${screen}px` }, inside);
  const over = box("torn-view torn-view--cut", { top: `${head}px`, height: `${screen * 2}px` }, under);
  const free = { duration: TORN.free, easing: EASE.out };
  const slide = (el: HTMLElement, a: number, b: number) => play(el, [{ transform: `translateY(${a}px)` }, { transform: `translateY(${b}px)` }], free);
  slide(over, 0, -head);
  slide(under, foot - screen, head);
  slide(inside, screen - foot, 0);

  landing = id;
  window.setTimeout(() => (landing = landing === id ? null : landing), 2000);
  lifted.show(over);
  const pulled = cut?.x ? "translate(-5px, 0px)" : "translate(0px, -7px)";
  play(kept, [{ transform: "translate(0px, 0px) scale(1)" }, { transform: `${pulled} scale(1)` }], { duration: TORN.tear, easing: EASE.out }).onfinish = () => {
    const home = homeOf(id);
    const tab = home ? undefined : expensesTab();
    const at = home?.at ?? (tab?.querySelector("svg") ?? tab)?.getBoundingClientRect();
    const timing = { duration: TORN.home, delay: TORN.pause, easing: EASE.home, fill: "both" } as const;
    let last: Animation;
    if (at) {
      const small = Math.min(0.5, (home ? at.height * 1.4 : 34) / main.height);
      const x = at.left + (at.width - main.width * small) / 2 - from.left;
      const y = at.top + (at.height - main.height * small) / 2 - from.top;
      last = kept.animate(
        [
          { transform: `${pulled} scale(1)`, opacity: 1 },
          { transform: `translate(${x * 0.35}px, ${y * 0.2 - 14}px) scale(${1 - (1 - small) * 0.55})`, opacity: 1, offset: 0.45 },
          { opacity: 1, offset: 0.93 },
          { transform: `translate(${x}px, ${y}px) scale(${small})`, opacity: 0 },
        ],
        timing,
      );
    } else last = kept.animate([{ transform: `${pulled} scale(1)`, opacity: 1 }, { transform: "translate(0px, -40px) scale(0.96)", opacity: 0 }], { ...timing, duration: 260 });
    const there = TORN.pause + TORN.home * 0.8;
    if (home) glow(home.el, there);
    // the tab takes it with a small bounce
    tab?.querySelector("svg")?.parentElement?.animate([{ transform: "none" }, { transform: "translateY(4px) scale(0.92)", offset: 0.3 }, { transform: "translateY(-4px) scale(1.12)", offset: 0.62 }, { transform: "none" }], { duration: 420, delay: there, easing: EASE.out });
    last.onfinish = lifted.end;
  };
  lifted.start();
}
