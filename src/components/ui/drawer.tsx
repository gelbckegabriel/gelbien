"use client";

import { animate, motion, useDragControls, useMotionValue } from "motion/react";
import { Dialog } from "radix-ui";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  /** beside the title */
  action?: React.ReactNode;
  /** in the middle, instead of the title (which is still read out) */
  header?: React.ReactNode;
  footer?: React.ReactNode;
  /** only its handle on top (the title is for screen readers), and what's behind it stays in plain sight */
  bare?: boolean;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  children: React.ReactNode;
}

/**
 * Phones: a panel that comes up over the bottom of the page, for quick choices about what's behind it
 * (filters), or the keys to type into it (`bare`). Forms and anything longer are a Sheet. Slides with CSS (.drawer in globals.css); pulling its
 * top down, tapping outside or Escape puts it away.
 */
export function Drawer({ open, onOpenChange, onKeyDown, ...panel }: DrawerProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        {/* on its way out it mustn't swallow the next tap (Radix puts an inline pointer-events: auto on it) */}
        <Dialog.Overlay className={cn("fixed inset-0 z-50 data-[state=closed]:pointer-events-none!", !panel.bare && "drawer-shade bg-black/65")} />
        <Dialog.Content
          aria-describedby={undefined}
          className="drawer fixed inset-x-0 bottom-0 z-50 mx-auto max-w-xl outline-none data-[state=closed]:pointer-events-none"
          onKeyDown={onKeyDown}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus({ preventScroll: true });
          }}
        >
          <Panel {...panel} close={() => onOpenChange(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Panel({ title, action, header, footer, bare, children, close }: Omit<DrawerProps, "open" | "onOpenChange" | "onKeyDown"> & { close: () => void }) {
  const drag = useDragControls();
  const y = useMotionValue(0);
  return (
    <motion.div
      style={{ y }}
      drag="y"
      dragControls={drag}
      dragListener={false}
      dragConstraints={{ top: 0 }}
      dragElastic={0}
      dragMomentum={false}
      onDragEnd={(_, info) => {
        // let go low or quickly, it goes on down from there; otherwise it comes back up
        if (info.offset.y > 90 || info.velocity.y > 500) close();
        else animate(y, 0, SPRING);
      }}
      className="flex max-h-[86dvh] flex-col rounded-t-3xl border border-b-0 border-line-strong bg-[#141418]"
    >
      <div className={cn("shrink-0 touch-none px-5 pt-2.5", bare && "pb-2.5")} onPointerDown={(e) => drag.start(e)}>
        <span aria-hidden className="mx-auto block h-1 w-9 rounded-full bg-white/15" />
        {bare || header ? (
          <>
            <Dialog.Title className="sr-only">{title}</Dialog.Title>
            {header && <div className="flex justify-center pb-1 pt-5">{header}</div>}
          </>
        ) : (
          <div className="flex h-12 items-center justify-between gap-3">
            <Dialog.Title className="text-[17px] font-semibold tracking-tight text-ink">{title}</Dialog.Title>
            {action}
          </div>
        )}
      </div>
      <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", bare ? "px-3.5 pb-[calc(env(safe-area-inset-bottom)+0.875rem)]" : "px-5 pb-5 pt-1")}>{children}</div>
      {footer && <div className="shrink-0 border-t border-line px-5 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">{footer}</div>}
    </motion.div>
  );
}
