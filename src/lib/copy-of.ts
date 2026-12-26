/**
 * An element as it's seen, for an animation to carry off while the real one goes on (the shredder, a side
 * making way for the other): what was typed in it and how far it was scrolled come along, which a clone leaves behind. It holds still
 * (`data-copy` in globals.css), and nobody can reach it: not a tap, a key or a screen reader. Once it's on the page,
 * call `settle` to scroll it.
 */
export function copyOf(el: HTMLElement): { copy: HTMLElement; settle: () => void } {
  const copy = el.cloneNode(true) as HTMLElement;
  copy.dataset.copy = "";
  copy.inert = true;
  copy.ariaHidden = "true";
  const typed = el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input:not([type=file]), textarea");
  copy.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input:not([type=file]), textarea").forEach((field, i) => (field.value = typed[i].value));
  const settle = () => {
    const copies = copy.querySelectorAll<HTMLElement>("*");
    el.querySelectorAll<HTMLElement>("*").forEach((from, i) => {
      if (from.scrollTop) copies[i].scrollTop = from.scrollTop;
      if (from.scrollLeft) copies[i].scrollLeft = from.scrollLeft;
    });
  };
  return { copy, settle };
}
