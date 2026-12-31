"use client";

import { Popover } from "radix-ui";
import { cn } from "@/lib/utils";
import { Drawer } from "../ui/drawer";

/**
 * Lets the wheel (and a finger, on a tablet) scroll the panel. The form under it keeps the page still by
 * stopping every scroll outside itself, at the document, and the panel is drawn outside of it.
 */
function scrollsByItself(el: HTMLElement | null) {
  if (!el) return;
  const keep = (e: Event) => e.stopPropagation();
  el.addEventListener("wheel", keep, { passive: true });
  el.addEventListener("touchmove", keep, { passive: true });
  return () => {
    el.removeEventListener("wheel", keep);
    el.removeEventListener("touchmove", keep);
  };
}

/** Something to pick from, opened from a part of the ticket: beside it on computers, over the bottom of the screen on phones. */
export function Panel({
  phone,
  open,
  onOpenChange,
  title,
  trigger,
  side,
  align = "start",
  className,
  children,
}: {
  phone: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** the button that opens it */
  trigger: React.ReactElement;
  /** left of what opens it, for a tall one low on the page: under it, it would be cut */
  side?: "left";
  align?: "start" | "center" | "end";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <Popover.Root open={open && !phone} onOpenChange={onOpenChange}>
        <Popover.Trigger asChild>{trigger}</Popover.Trigger>
        <Popover.Portal>
          {/* above the Sheet (z-50) the ticket is in */}
          <Popover.Content
            ref={scrollsByItself}
            sideOffset={8}
            side={side}
            align={align}
            collisionPadding={12}
            aria-label={title}
            onOpenAutoFocus={(e) => {
              // on what's picked, so the arrow keys start from there
              const on = (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[tabindex="0"], [aria-checked="true"]');
              if (!on) return;
              e.preventDefault();
              on.focus({ preventScroll: true });
            }}
            className={cn(
              "z-[60] max-h-[var(--radix-popover-content-available-height)] origin-[var(--radix-popover-content-transform-origin)] overflow-y-auto overscroll-contain rounded-2xl border border-line-strong bg-[#16161b] p-3 shadow-2xl shadow-black/60 outline-none data-[side=bottom]:animate-pop-in data-[side=left]:animate-pop-in data-[side=right]:animate-pop-in data-[side=top]:animate-pop-in-up motion-reduce:animate-none",
              className,
            )}
          >
            {children}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {phone && (
        <Drawer open={open} onOpenChange={onOpenChange} title={title}>
          {children}
        </Drawer>
      )}
    </>
  );
}
