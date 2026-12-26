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
  const copies = copy.querySelectorAll("*");
  const scrolled = [...el.querySelectorAll("*")].flatMap((from, i) => (from.scrollTop || from.scrollLeft ? [{ to: copies[i], top: from.scrollTop, left: from.scrollLeft }] : []));
  const settle = () => {
    for (const { to, top, left } of scrolled) Object.assign(to, { scrollTop: top, scrollLeft: left });
  };
  return { copy, settle };
}
