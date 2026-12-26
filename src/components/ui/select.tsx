"use client";

import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { Select as Primitive } from "radix-ui";
import { useState } from "react";
import { useMediaQuery } from "@/lib/use-media";
import { cn } from "@/lib/utils";
import { Drawer } from "./drawer";

export interface Option<T extends string = string> {
  value: T;
  label: string;
  /** what it means, quieter, at the end of its line: "Canadian Dollar" beside CAD */
  note?: string;
  /** recognises it at a glance, in the list and in the field (a category's icon, a flag) */
  icon?: React.ReactNode;
  /** the one in the field, when there's only room for a smaller one */
  fieldIcon?: React.ReactNode;
}

/** The panel the app's lists open in, and a line of one: shared with the language menu in the top bar */
export const LIST =
  "overflow-hidden rounded-2xl border border-line-strong bg-[#16161b] shadow-2xl shadow-black/60 data-[side=bottom]:animate-pop-in data-[side=top]:animate-pop-in-up motion-reduce:animate-none";
export const LIST_ROW =
  "flex min-h-11 w-full cursor-pointer select-none items-center gap-3 rounded-xl px-2.5 py-1.5 text-left text-[15px] text-ink outline-none data-[highlighted]:bg-white/[0.06] data-[state=checked]:bg-gold/10 data-[state=checked]:font-medium data-[state=checked]:text-gold-bright data-[state=checked]:data-[highlighted]:bg-gold/20";

const BOX =
  "flex h-11 w-full items-center gap-2.5 rounded-xl border border-line bg-surface-2/80 px-3.5 text-left text-base text-ink outline-none transition-colors hover:border-line-strong focus-visible:border-gold/60 focus-visible:ring-2 focus-visible:ring-gold/20 data-[state=open]:border-gold/60";

/** An option's icon, in a place of the same width whatever it is, so the names line up */
const Slot = ({ children }: { children: React.ReactNode }) => (children ? <span className="grid w-7 shrink-0 place-items-center">{children}</span> : null);
const Note = ({ children }: { children?: string }) => (children ? <span className="shrink-0 pl-3 text-[13px] font-normal text-ink-3 group-data-[state=checked]/option:text-gold-bright/70">{children}</span> : null);
/** a place kept for it, so nothing moves as it's picked */
const Tick = () => <Check aria-hidden strokeWidth={2.6} className="h-4 w-4 shrink-0 text-gold-bright opacity-0 group-data-[state=checked]/option:opacity-100" />;

/**
 * The app's one way to pick from a list, instead of the browser's own. Computers: a panel by the field, with the
 * keyboard, type-to-find and screen readers a native one has (Radix Select). Phones: a Drawer named by `label`,
 * with lines a thumb can't miss. The field is a box of its own, a `cell` of a ticket, or whatever `children`
 * draw (then `className` is all of its look).
 */
export function Select<T extends string>({
  value,
  onChange,
  options,
  label,
  placeholder = label,
  className,
  id,
  cell,
  several,
  children,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Option<T>[];
  /** what's being picked: for screen readers, and the title on phones */
  label: string;
  /** shown while nothing is picked */
  placeholder?: string;
  className?: string;
  id?: string;
  /** a title over the value, styled by `className` (the expense ticket's cells) */
  cell?: { title: React.ReactNode; className?: string; chevron: boolean };
  /** what the field says when it stands for things that differ (then `value` is none of the options) */
  several?: { label: string; icon?: React.ReactNode };
  children?: React.ReactNode;
}) {
  const phone = useMediaQuery("(max-width: 639px)");
  const [open, setOpen] = useState(false);
  const current: Pick<Option, "label" | "icon" | "fieldIcon"> | undefined = options.find((o) => o.value === value) ?? several;
  const icon = current?.fieldIcon ?? current?.icon;
  const name = <span className={cn("min-w-0 truncate", (!cell || cell.chevron) && "flex-1", !current && "text-ink-3")}>{current?.label ?? placeholder}</span>;
  const chevron = (look: string) => <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 transition-transform duration-200 group-data-[state=open]/select:rotate-180", look)} />;

  const look = cn("group/select", !cell && !children && BOX, className);
  const inside =
    children ??
    (cell ? (
      <>
        {cell.title}
        <span className={cn("flex min-w-0 items-center gap-2 text-ink", cell.className)}>
          {icon}
          {name}
          {cell.chevron && chevron("text-ink-3/70")}
        </span>
      </>
    ) : (
      <>
        {icon}
        {name}
        {chevron("text-ink-3")}
      </>
    ));

  if (phone) {
    return (
      <>
        <button
          id={id}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={current ? `${label}: ${current.label}` : label}
          data-state={open ? "open" : "closed"}
          onClick={() => setOpen(true)}
          className={look}
        >
          {inside}
        </button>
        <Drawer open={open} onOpenChange={setOpen} title={label}>
          {/* out to the panel's edges, so the names sit under its title */}
          <div role="listbox" aria-label={label} className="-mx-2.5">
            {options.map((o) => (
              <button
                key={o.value}
                // a long list opens at the one picked
                ref={o.value === value ? toMiddle : undefined}
                type="button"
                role="option"
                aria-selected={o.value === value}
                data-state={o.value === value ? "checked" : "unchecked"}
                onClick={() => {
                  setOpen(false);
                  if (o.value !== value) onChange(o.value);
                }}
                className={cn(LIST_ROW, "group/option min-h-[52px] transition-colors focus-visible:bg-white/[0.06] active:bg-white/[0.08]")}
              >
                <Slot>{o.icon}</Slot>
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                <Note>{o.note}</Note>
                <Tick />
              </button>
            ))}
          </div>
        </Drawer>
      </>
    );
  }

  return (
    <Primitive.Root value={value} onValueChange={(v) => onChange(v as T)}>
      <Primitive.Trigger id={id} aria-label={label} className={look}>
        {inside}
      </Primitive.Trigger>
      <Primitive.Portal>
        {/* above the Sheet (z-50) these fields live in; as wide as the field, more if a name needs it */}
        <Primitive.Content
          position="popper"
          sideOffset={6}
          collisionPadding={12}
          className={cn(
            LIST,
            "z-[60] max-h-[min(var(--radix-select-content-available-height),24rem)] w-max min-w-[max(14rem,var(--radix-select-trigger-width))] max-w-[var(--radix-select-content-available-width)] origin-[var(--radix-select-content-transform-origin)]",
          )}
        >
          <Primitive.ScrollUpButton className="flex h-6 items-center justify-center text-ink-3">
            <ChevronUp className="h-4 w-4" />
          </Primitive.ScrollUpButton>
          <Primitive.Viewport className="rise-list p-1.5">
            {options.map((o) => (
              <Primitive.Item key={o.value} value={o.value} textValue={o.note ? `${o.label} ${o.note}` : o.label} className={cn(LIST_ROW, "group/option")}>
                <Slot>{o.icon}</Slot>
                <span className="min-w-0 flex-1 truncate">
                  <Primitive.ItemText>{o.label}</Primitive.ItemText>
                </span>
                <Note>{o.note}</Note>
                <Tick />
              </Primitive.Item>
            ))}
          </Primitive.Viewport>
          <Primitive.ScrollDownButton className="flex h-6 items-center justify-center text-ink-3">
            <ChevronDown className="h-4 w-4" />
          </Primitive.ScrollDownButton>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

function toMiddle(el: HTMLElement | null) {
  // only the drawer's own box: scrollIntoView would move the page behind it too
  const box = el?.closest<HTMLElement>(".overflow-y-auto");
  if (el && box) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - (box.clientHeight - el.offsetHeight) / 2;
}
