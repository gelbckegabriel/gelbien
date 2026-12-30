"use client";

import { Popover } from "radix-ui";
import { useRef, useState } from "react";
import { useTaps } from "@/lib/use-media";
import { cn } from "@/lib/utils";
import { CardBody, type CardBodyProps } from "./charts/chart-card";
import { TapAway } from "./ui/tap-away";

export interface ExplainedProps {
  /** in words, for who can't see the card */
  label: string;
  card: CardBodyProps;
  className?: string;
  style?: React.CSSProperties;
  /** something else on the page opens the same card: this one is only for the mouse */
  mouseOnly?: boolean;
  children?: React.ReactNode;
}

/** A figure that says where it comes from: when it's pointed at, or on phones when it's tapped */
export function Explained({ label, card, className, style, mouseOnly, children }: ExplainedProps) {
  const taps = useTaps();
  const [open, setOpen] = useState(false);
  // opened by pointing at it: the click that follows mustn't close it
  const hovering = useRef(false);
  const point = (e: React.PointerEvent, on: boolean) => {
    if (taps || e.pointerType !== "mouse") return;
    hovering.current = on;
    setOpen(on);
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <TapAway open={open} onClose={() => setOpen(false)} />
      <Popover.Trigger
        aria-label={label}
        aria-hidden={mouseOnly}
        tabIndex={mouseOnly ? -1 : undefined}
        onPointerEnter={(e) => point(e, true)}
        onPointerLeave={(e) => point(e, false)}
        onClick={(e) => {
          if (hovering.current) e.preventDefault();
        }}
        style={style}
        className={cn("relative z-10 outline-none focus-visible:ring-2 focus-visible:ring-gold/60", taps ? "cursor-pointer" : "cursor-help", className)}
      >
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          sideOffset={8}
          collisionPadding={12}
          // it's a tooltip: the focus stays where it was
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          className="z-[80] w-max min-w-[13rem] max-w-[min(19rem,calc(100vw-1.5rem))] origin-[var(--radix-popover-content-transform-origin)] rounded-2xl border border-line-strong bg-[#16161b] p-3.5 text-xs shadow-2xl shadow-black/60 data-[side=bottom]:animate-pop-in data-[side=top]:animate-pop-in-up motion-reduce:animate-none"
        >
          <Popover.Arrow width={14} height={7} className="fill-[#16161b]" />
          <CardBody {...card} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
