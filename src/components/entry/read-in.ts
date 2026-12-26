/**
 * What the AI read off a receipt being written into the form, field after field: each one it filled in (marked
 * `data-read`) comes in with a touch of gold, top to bottom, left to right. Call it once they're drawn, in the same go.
 */
export function readIn(form: HTMLElement | null) {
  if (!form || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const fields = new Set([...form.querySelectorAll("[data-read]")].map((mark) => mark.closest<HTMLElement>("label, button, [data-field]") ?? mark.parentElement!));
  const placed = [...fields].map((el) => ({ el, at: el.getBoundingClientRect() })).sort((a, b) => a.at.top - b.at.top || a.at.left - b.at.left);
  placed.forEach(({ el }, i) => {
    const timing = { delay: 120 + i * 110, fill: "backwards" } as const;
    el.animate([{ opacity: 0, transform: "translateY(7px)" }, { opacity: 1, transform: "translateY(0px)" }], { ...timing, duration: 340, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    // only on the ruled cells and lines, which are boxes already
    if (el.matches("label, button")) el.animate([{ backgroundColor: "#d9b45f2b" }, { backgroundColor: "#d9b45f00" }], { ...timing, duration: 800, easing: "ease-out" });
  });
}
