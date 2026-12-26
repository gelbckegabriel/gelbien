"use client";

import type { LucideIcon } from "lucide-react";
import { Dialog } from "radix-ui";
import { useRef } from "react";
import { Tear } from "../entry/ticket";

export interface AskBoxProps {
  open: boolean;
  /** Escape, or a tap outside: nothing happens */
  onClose: () => void;
  icon: LucideIcon;
  tone?: "bad" | "gold";
  title: string;
  detail?: string;
  body?: string;
  /** its buttons, on the part to tear off */
  children: React.ReactNode;
}

/**
 * A small question over whatever is open: a stub of a ticket, what it asks on top and the answers under the tear.
 * In the middle on larger screens, at the bottom of phones, where the thumb is. It and its shade move with CSS (.ask in globals.css).
 */
export function AskBox({ open, onClose, icon: Icon, tone = "bad", title, detail, body, children }: AskBoxProps) {
  const before = useRef<Element | null>(null);
  const tint = tone === "bad" ? "var(--color-bad)" : "var(--color-gold)";
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        {/* on its way out it mustn't swallow the next tap (Radix puts an inline pointer-events: auto on it) */}
        <Dialog.Overlay className="drawer-shade fixed inset-0 z-[70] bg-black/65 data-[state=closed]:pointer-events-none!" />
        <Dialog.Content
          role="alertdialog"
          {...(detail || body ? {} : { "aria-describedby": undefined })}
          className="ask fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-[70] mx-auto max-w-[400px] outline-none data-[state=closed]:pointer-events-none sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2"
          style={{ ["--entry-tint" as string]: tint }}
          onOpenAutoFocus={(e) => {
            before.current = document.activeElement;
            // the answer that changes nothing, so a stray Enter doesn't delete
            const safe = (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[data-safe]");
            if (!safe) return;
            e.preventDefault();
            safe.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(e) => {
            // back to what was pressed to get here (Radix only knows its own triggers)
            e.preventDefault();
            (before.current as HTMLElement | null)?.focus?.({ preventScroll: true });
          }}
        >
          <div className="ticket-edge rounded-t-[22px] bg-ticket px-6 pb-3 pt-6 text-center">
            <span aria-hidden className="mx-auto grid h-12 w-12 place-items-center rounded-full" style={{ color: tint, background: `color-mix(in srgb, ${tint} 14%, transparent)` }}>
              <Icon className="h-5 w-5" />
            </span>
            <Dialog.Title className="mt-3.5 text-balance text-lg font-semibold leading-snug tracking-tight text-ink">{title}</Dialog.Title>
            {(detail || body) && (
              <Dialog.Description asChild>
                <div>
                  {detail && <p className="tabular mt-1 text-[15px] text-ink-2 [overflow-wrap:anywhere]">{detail}</p>}
                  {body && <p className="mt-2 text-pretty text-[13.5px] leading-relaxed text-ink-3">{body}</p>}
                </div>
              </Dialog.Description>
            )}
          </div>
          <Tear />
          <div className="-mt-px rounded-b-[22px] bg-ticket px-4 pb-4 pt-2">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
