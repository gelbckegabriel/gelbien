"use client";

import { Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Collapse } from "../ui/collapse";

/** What's picked gives the form its colour; a soft line until something is. */
export const NO_TINT = "#57544e";

export interface TicketProps {
  /** larger screens: the ticket on its side, with a stub to tear off; else it hangs like a till receipt */
  wide: boolean;
  /** what's being entered: the category, or the kind of money in */
  name: string;
  /** nothing picked yet: `name` asks for it */
  unnamed?: boolean;
  /** over the name: which part of a split it is */
  over?: React.ReactNode;
  /** beside the name (read by AI, not sure) */
  mark?: React.ReactNode;
  /** what makes the name a button, when it opens something */
  nameButton?: (name: React.ReactNode) => React.ReactNode;
  amount: React.ReactNode;
  /** finer choices of what was picked */
  chips?: React.ReactNode;
  /** a line under them: what went wrong, or where it was filled in from */
  notes?: React.ReactNode;
  /** a purchase split across categories */
  parts?: React.ReactNode;
  /** what it comes to over time: between the amount and the words on larger screens, a part of its own on phones */
  ahead?: React.ReactNode;
  /** where and what: typed */
  words: React.ReactNode;
  /** when, how, how needed: picked */
  facts: React.ReactNode;
  factsClassName?: string;
  extras: React.ReactNode;
  /** rows that open for the extras that are on */
  details?: React.ReactNode;
  receipt?: React.ReactNode;
  /** save, on the stub (phones have it at the bottom of the screen) */
  actions?: React.ReactNode;
}

/** An expense, or money that came in, written on a ticket. */
export function Ticket({ wide, name, unnamed, over, mark, nameButton = (n) => n, amount, chips, notes, parts, ahead, words, facts, factsClassName, extras, details, receipt, actions }: TicketProps) {
  const { t } = useI18n();
  const title = (
    <div>
      {over && <p className={cn("text-xs text-ink-3", wide ? "mb-1" : "mb-0.5")}>{over}</p>}
      <div className={cn("flex items-center gap-2", !wide && "justify-center")}>
        {nameButton(
          <h2 data-entry-name className={cn("font-semibold leading-tight tracking-tight transition-colors", unnamed ? "text-ink-3" : "text-ink", wide ? "text-2xl" : "text-[17px]")}>
            {name}
          </h2>,
        )}
        {mark}
      </div>
    </div>
  );

  if (wide)
    return (
      <WideTicket
        actions={actions}
        stub={
          <>
            {receipt && <div className="mb-5 pl-1.5 short:mb-3.5">{receipt}</div>}
            <h3 className="mb-2 px-2.5 short:mb-1 text-[15px] font-semibold text-ink">{t("form.extras")}</h3>
            {extras}
          </>
        }
      >
        <div className={cn("@container flex flex-1 flex-col items-start justify-center px-[34px]", ahead ? "py-4 short:py-3" : "py-6 short:py-4")}>
          {title}
          <div className={cn("w-full", ahead ? "mt-2.5 short:mt-1.5" : "mt-3.5")}>{amount}</div>
          {chips && <div className={cn("w-full", ahead ? "mt-2.5 short:mt-1" : "mt-4 short:mt-3")}>{chips}</div>}
          {notes}
        </div>
        {/* splitting and back: the parts and the words fold into each other */}
        <Collapse show={!!parts} swap>
          {parts}
        </Collapse>
        {ahead && <div className="border-t border-white/[0.12] px-[34px] pb-3.5 pt-[15px] short:pb-2.5 short:pt-2.5">{ahead}</div>}
        <Collapse show={!!words} swap>
          <div className="grid grid-cols-2 border-t border-white/[0.12] [&>*+*]:border-l [&>*+*]:border-white/[0.12] [&>*+*]:pl-[30px]">{words}</div>
        </Collapse>
        <div className={cn("grid grid-cols-3 border-t border-white/[0.12] [&>*+*]:border-l [&>*+*]:border-white/[0.12] [&>*+*]:pl-[22px]", factsClassName)}>{facts}</div>
        {details}
      </WideTicket>
    );

  return (
    <div data-ticket>
      <div className="ticket-edge @container rounded-t-[22px] bg-ticket px-[18px] pb-2 pt-4 text-center">
        {title}
        {chips && <div className="mt-2.5">{chips}</div>}
        {notes}
        <div className={cn("pb-3.5", chips ? "pt-3.5" : "pt-5")}>{amount}</div>
      </div>
      <Collapse show={!!parts} className="-mt-px">
        <div className="bg-ticket pt-1">{parts}</div>
      </Collapse>
      <div className="-mt-px bg-ticket px-[18px] pb-2 text-left [&>:last-child]:border-b-transparent">{words}</div>
      <Rule />
      {/* three even cells, ruled like the rest of a ticket */}
      <div className={cn("grid grid-cols-3 bg-ticket [&>*+*]:border-l [&>*+*]:border-white/[0.12]", factsClassName)}>{facts}</div>
      {ahead && (
        <>
          <Rule />
          <Part className="mt-0 px-4 pb-3 pt-3.5">{ahead}</Part>
        </>
      )}
      <Tear />
      <div className="-mt-px bg-ticket pb-3 pt-2.5">
        <div className="px-1.5 pb-1">{extras}</div>
        {details}
      </div>
      <Teeth />
    </div>
  );
}

/** Larger screens: the ticket lying on its side, what's written on it and a stub to tear off */
export function WideTicket({ stub, stubClass, actions, children, paper, style }: { stub: React.ReactNode; stubClass?: string; actions?: React.ReactNode; children: React.ReactNode; /** the part that's written on, without the stub */ paper?: React.Ref<HTMLDivElement>; style?: React.CSSProperties }) {
  return (
    <div data-ticket className="flex min-h-[464px] short:min-h-[410px]" style={style}>
      <div ref={paper} className="ticket-edge flex min-w-0 flex-1 flex-col overflow-hidden rounded-l-[22px] bg-ticket">
        {children}
      </div>
      <div aria-hidden className="ticket-edge tear-v" />
      <div className={cn("ticket-edge flex w-[232px] shrink-0 flex-col rounded-r-[22px] bg-ticket pb-3 pl-2.5 pr-5 pt-5 short:pb-2 short:pt-4", stubClass)}>
        {stub}
        {/* always in reach: a ticket taller than the window scrolls behind it */}
        <div className="sticky bottom-0 -mb-3 mt-auto rounded-br-[22px] bg-ticket pb-3 pl-1.5 pt-4 short:-mb-2 short:pb-2 short:pt-2.5">{actions}</div>
      </div>
    </div>
  );
}

/** Phones: one part of the ticket, between two tears */
export function Part({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("-mt-px bg-ticket", className)}>{children}</div>;
}

/** Where a till receipt was cut */
export function Teeth() {
  return <div aria-hidden className="ticket-teeth -mt-px" />;
}

/** Phones: a line across the ticket between two parts of it */
export function Rule() {
  return <div aria-hidden data-rule className="-mt-px border-b border-white/[0.12] bg-ticket" />;
}

/** Where a ticket tears: a dashed line between two bites out of its sides. Once on each ticket, where its stub starts; what's left apart is ruled (`Rule`). */
export function Tear() {
  return <div aria-hidden className="tear-h -mt-px" />;
}

/** Saves; gold for an expense, green for money in, changing over as the coin lands. */
export function SaveButton({ green, saving, disabled, onClick, className, children }: { green?: boolean; saving?: boolean; disabled?: boolean; onClick: () => void; className?: string; /** instead of "Save" */ children?: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <Button variant="primary" size="lg" onClick={onClick} disabled={disabled} className={cn("relative overflow-hidden", green && "shadow-[0_8px_24px_-8px_#7ff5e066]", className)}>
      {green !== undefined && <span aria-hidden className={cn("mint-fill absolute inset-0 transition-opacity duration-500", !green && "opacity-0")} />}
      <span className="relative">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : (children ?? t("common.save"))}</span>
    </Button>
  );
}
