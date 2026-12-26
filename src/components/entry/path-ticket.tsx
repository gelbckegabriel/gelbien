"use client";

import { BarChart3, ChevronLeft, ChevronRight, SlidersHorizontal, Table2, type LucideIcon } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Legend } from "../charts/kit";
import { ExtraPills, Extras, type Extra } from "./extras";
import { noteTone, PathAcross, PathDown, type PlanPath } from "./path";
import { Part, Tear, Teeth, WideTicket } from "./ticket";

export interface PathTicketProps {
  wide: boolean;
  /** what it is (a mortgage, a trip): the form's big title */
  name: string;
  /** what makes the name a button, when it opens something */
  nameButton?: (name: React.ReactNode) => React.ReactNode;
  /** beside it, on the same line */
  beside?: React.ReactNode;
  /** over the amount: what it is, maybe a way to enter another one */
  amountLabel?: React.ReactNode;
  amount: React.ReactNode;
  /** finer choices of what was picked */
  chips?: React.ReactNode;
  /** what's missing, what a change means */
  notes?: React.ReactNode;
  /** its figures: ruled cells (phones: even cells over the path) */
  facts?: React.ReactNode;
  /** what it's called, how it's paid: ruled cells (phones: lines) */
  words?: React.ReactNode;
  /** a row of its own under them */
  row?: React.ReactNode;
  extras: Extra[];
  details?: React.ReactNode;
  path: PlanPath;
  /** the other side of the ticket, when it can be simulated */
  simulate?: Simulation;
  /** save, on the stub (phones have it at the bottom of the screen) */
  actions?: React.ReactNode;
}

export interface Simulation {
  /** it's turned over */
  on: boolean;
  onTurn: (on: boolean) => void;
  /** there's enough filled in to simulate */
  ready: boolean;
  /** what turns it over, when it isn't a simulation (an account's history) */
  label?: string;
  icon?: LucideIcon;
  /** the plan's line, small: on the details side */
  spark: React.ReactNode;
  chart: React.ReactNode;
  table: React.ReactNode;
  /** showing the numbers instead of the chart */
  asTable: boolean;
  onTable: (on: boolean) => void;
  /** which chart, with more than one */
  views?: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] };
  legend: { label: string; color: string; kind?: "line" | "rect" }[];
  /** at the end of the legend's line; said instead of it when it's empty */
  legendNote?: React.ReactNode;
  /** something was changed here: there's something to go back to */
  changed: boolean;
  onReset: () => void;
  /** the two or three things to play with (none, for a side that's only to look at) */
  sliders: React.ReactNode[];
  /** something to keep in mind: at the end of the legend's line, or under the sliders on phones */
  caution?: string;
  row?: React.ReactNode;
}

/** A plan's ticket, commitments and goals alike: its details on one side, what-ifs on the other, its path on the stub all along. */
export function PathTicket(props: PathTicketProps) {
  const { wide, simulate: sim, path, actions } = props;
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const TurnIcon = sim?.icon ?? SlidersHorizontal;
  const turnLabel = sim?.label ?? t("plans.simulate");
  const box = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const turning = useRef(false);
  // as tall as the side it was turned from, so the window stays where it is
  const [tall, setTall] = useState(0);

  // Turned over like a card: up to its edge, the other side drawn, and down again. The stub stays.
  const turn = (on: boolean) => {
    if (!sim || turning.current) return;
    const swap = () => {
      const el = box.current;
      const scroller = el?.closest(".overflow-y-auto");
      // no taller than what's in view: a long details side scrolls, its other side doesn't have to
      const room = el && scroller ? scroller.clientHeight - (el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop) - 20 : Infinity;
      setTall(wide && on && el ? Math.min(el.offsetHeight, room) : 0);
      if (wide) scroller?.scrollTo({ top: 0 });
      sim.onTurn(on);
      // phones: the other side starts at its top
      if (!wide) box.current?.closest(".overflow-y-auto")?.scrollTo({ top: 0 });
    };
    const el = wide ? paper.current : box.current;
    if (reduce || !el) return swap();
    turning.current = true;
    const up = el.animate([{ transform: "perspective(1800px) rotateY(0deg)" }, { transform: "perspective(1800px) rotateY(88deg)" }], { duration: 190, easing: "cubic-bezier(0.5, 0, 0.9, 0.5)", fill: "forwards" });
    up.onfinish = () => {
      swap();
      up.cancel();
      el.animate([{ transform: "perspective(1800px) rotateY(-88deg)" }, { transform: "perspective(1800px) rotateY(0deg)" }], { duration: 300, easing: "cubic-bezier(0.16, 0.8, 0.3, 1)" });
      turning.current = false;
    };
  };
  // the button that turned it is gone: the one that turns it back is where the keyboard goes on from
  const on = !!sim?.on;
  const was = useRef(on);
  useLayoutEffect(() => {
    if (was.current === on) return;
    was.current = on;
    box.current?.querySelector<HTMLElement>("[data-turn]")?.focus({ preventScroll: true });
  }, [on]);

  const back = sim && (
    <button type="button" data-turn onClick={() => turn(false)} className="-ml-2 inline-flex h-[34px] items-center gap-1 justify-self-start rounded-[10px] pl-1.5 pr-3 text-sm text-ink-2 outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60">
      <ChevronLeft className="h-[17px] w-[17px]" /> {t("plan.details")}
    </button>
  );
  const reset = sim && (
    <button type="button" onClick={sim.onReset} className={cn("h-[34px] rounded-[10px] px-2.5 text-[13px] text-ink-2 outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60", !sim.changed && "invisible")}>
      {t("common.reset")}
    </button>
  );
  const asTable = sim && (
    <button
      type="button"
      onClick={() => sim.onTable(!sim.asTable)}
      aria-label={sim.asTable ? t("common.chartView") : t("common.tableView")}
      title={sim.asTable ? t("common.chartView") : t("common.tableView")}
      className="grid h-[34px] w-[34px] place-items-center rounded-[10px] text-ink-3 outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      {sim.asTable ? <BarChart3 className="h-4 w-4" /> : <Table2 className="h-4 w-4" />}
    </button>
  );
  const views = sim?.views && (
    <div role="radiogroup" aria-label={t("plan.charts")} className="inline-flex gap-0.5 rounded-xl bg-white/[0.05] p-[3px]">
      {sim.views.options.map((o) => {
        const picked = o.value === sim.views!.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={picked}
            onClick={() => sim.views!.onChange(o.value)}
            className={cn("h-7 whitespace-nowrap rounded-[9px] px-3 text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-gold/60 max-[359px]:px-2 max-[359px]:text-xs", picked ? "bg-white/[0.12] text-ink" : "text-ink-3 hover:text-ink")}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
  const legend = sim && (
    <div className="flex min-h-[22px] items-center justify-between gap-3 text-xs text-ink-3">
      {sim.legend.length > 0 && !sim.asTable && <Legend items={sim.legend} />}
      {wide && sim.caution && !sim.asTable ? <span className="min-w-0 truncate">{sim.caution}</span> : sim.legendNote && <span className="min-w-0">{sim.legendNote}</span>}
    </div>
  );

  if (wide)
    return (
      <div ref={box}>
        <WideTicket paper={paper} style={tall ? { minHeight: tall } : undefined} stub={<PathDown wide path={path} />} actions={actions}>
          {sim?.on ? (
            <>
              <div className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center pl-[34px] pr-6">
                {back}
                {views ?? <div className="justify-self-center">{legend}</div>}
                <div className="flex gap-0.5 justify-self-end">
                  {reset}
                  {asTable}
                </div>
              </div>
              {views && <div className="pl-20 pr-[34px]">{legend}</div>}
              <div className={cn("relative mx-[34px] mb-3 min-h-[196px] flex-1 short:min-h-[160px] [&>*]:absolute [&>*]:inset-0", !sim.sliders.length && !sim.row && "mb-7")}>{sim.asTable ? <div className="overflow-auto">{sim.table}</div> : sim.chart}</div>
              {sim.sliders.length > 0 && <div className="grid auto-cols-fr grid-flow-col border-t border-white/[0.12] [&>*+*]:border-l [&>*+*]:border-white/[0.12]">
                {sim.sliders.map((s, i) => (
                  <div key={i} className={cn("min-w-0 pb-3.5 pt-3.5", sim.sliders.length > 2 ? "px-5" : "px-6", i === 0 && "pl-[34px]", i === sim.sliders.length - 1 && "pr-[34px]")}>
                    {s}
                  </div>
                ))}
              </div>}
              {sim.row && <div className="border-t border-white/[0.12] px-[34px] py-2.5">{sim.row}</div>}
            </>
          ) : (
            <>
              <div className="flex flex-1 items-center justify-between gap-7 px-[34px] py-5">
                <div className="@container min-w-0 flex-1">
                  <Title {...props} />
                  {props.amountLabel && <div className="mt-3.5 flex h-6 items-center text-sm text-ink-3">{props.amountLabel}</div>}
                  <div className={props.amountLabel ? "mt-0.5" : "mt-3"}>{props.amount}</div>
                  {props.chips && <div className="mt-4">{props.chips}</div>}
                  {props.notes}
                </div>
                {sim && (
                  <button type="button" data-turn disabled={!sim.ready} onClick={() => turn(true)} className="group/sim w-[244px] shrink-0 rounded-[18px] bg-white/[0.04] px-4 pb-3 pt-3.5 text-left outline-none transition-[background-color,translate,scale] duration-200 hover:-translate-y-0.5 hover:bg-white/[0.08] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-gold/60 motion-reduce:hover:translate-y-0 disabled:pointer-events-none disabled:opacity-45">
                    {sim.spark}
                    <span className="mt-2.5 flex items-center gap-2 text-sm font-medium text-ink">
                      <TurnIcon className="h-[15px] w-[15px] text-gold" /> {turnLabel}
                      <ChevronRight className="ml-auto h-4 w-4 text-ink-3 transition-transform group-hover/sim:translate-x-0.5" />
                    </span>
                  </button>
                )}
              </div>
              {props.facts && <Ruled>{props.facts}</Ruled>}
              {props.words && <Ruled>{props.words}</Ruled>}
              {props.row && <div className="border-t border-white/[0.12] px-[34px] py-3">{props.row}</div>}
              <div className="border-t border-white/[0.12] px-[34px] pb-[18px] pt-4">
                <ExtraPills items={props.extras} />
              </div>
              {props.details}
            </>
          )}
        </WideTicket>
      </div>
    );

  return (
    <div ref={box} data-ticket>
      {sim?.on ? (
        <>
          <div className="ticket-edge rounded-t-[22px] bg-ticket">
            <div className="flex items-center justify-between pl-[18px] pr-2 pt-1.5">
              {back}
              {reset}
            </div>
            <PathAcross path={path} />
          </div>
          <Tear />
          <Part className="px-4 pb-2">
            <div className="flex h-11 items-center justify-between gap-2">
              {views ?? legend}
              {asTable}
            </div>
            {views && <div className="pb-1">{legend}</div>}
            <div className="relative h-[190px] [&>*]:absolute [&>*]:inset-0">{sim.asTable ? <div className="overflow-auto">{sim.table}</div> : sim.chart}</div>
          </Part>
          {(sim.sliders.length > 0 || sim.caution) && (
            <>
              <Tear />
              <Part className="space-y-4 px-[18px] pb-3 pt-2">
                {sim.sliders}
                {sim.caution && <p className="text-xs leading-relaxed text-ink-3">{sim.caution}</p>}
              </Part>
            </>
          )}
          {sim.row && (
            <>
              <Tear />
              <Part className="px-[18px] pb-3 pt-1.5">{sim.row}</Part>
            </>
          )}
          <Teeth />
        </>
      ) : (
        <>
          <div className="ticket-edge @container rounded-t-[22px] bg-ticket px-[18px] pb-3 pt-4 text-center">
            <Title {...props} />
            {props.chips && <div className="mt-2.5">{props.chips}</div>}
            {props.amountLabel && <div className="mt-2 flex h-7 items-center justify-center text-[13px] text-ink-3">{props.amountLabel}</div>}
            <div className={props.amountLabel ? "mt-1" : "mt-3.5"}>{props.amount}</div>
            {props.notes}
          </div>
          <Tear />
          <Part className="pb-1">
            {props.facts && <div className="grid auto-cols-fr grid-flow-col [&>*+*]:border-l [&>*+*]:border-white/[0.12]">{props.facts}</div>}
            <PathDown wide={false} path={path} />
            {sim ? (
              <div className="px-4 pb-2 pt-3">
                <button type="button" data-turn disabled={!sim.ready} onClick={() => turn(true)} className="flex w-full items-center gap-3.5 rounded-[15px] bg-white/[0.04] px-3.5 py-2.5 text-left outline-none transition-[background-color,scale] active:scale-[0.98] active:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-gold/60 disabled:opacity-45">
                  <span className="w-[104px] shrink-0">{sim.spark}</span>
                  <span className="min-w-0 flex-1">
                    {path.note && <span className={cn("mb-1 block text-xs leading-[1.35]", noteTone(path.note.tone))}>{path.note.text}</span>}
                    <span className="flex items-center gap-2 text-sm font-medium text-ink">
                      <TurnIcon className="h-[15px] w-[15px] text-gold" /> {turnLabel}
                      <ChevronRight className="ml-auto h-4 w-4 text-ink-3" />
                    </span>
                  </span>
                </button>
              </div>
            ) : (
              path.note && <p className={cn("px-4 pb-2 pt-3 text-center text-[12.5px]", noteTone(path.note.tone))}>{path.note.text}</p>
            )}
          </Part>
          <Tear />
          <Part className="pb-1">
            <div className="px-[18px] [&>:last-child]:border-b-transparent">{props.words}</div>
            {props.row && <div className="mx-[18px] border-t border-white/[0.12] pb-2 pt-2.5">{props.row}</div>}
          </Part>
          <Tear />
          <Part className="pb-3 pt-2.5">
            <div className="px-1.5 pb-1">
              <Extras items={props.extras} />
            </div>
            {props.details}
          </Part>
          <Teeth />
        </>
      )}
    </div>
  );
}

function Title({ wide, name, nameButton = (n) => n, beside }: PathTicketProps) {
  return (
    <div className={cn("flex items-center gap-3", !wide && "justify-center gap-2")}>
      {nameButton(
        <h2 data-entry-name className={cn("min-w-0 font-semibold leading-tight tracking-tight text-ink", wide ? "text-2xl" : "text-[17px]")}>
          {name}
        </h2>,
      )}
      {beside}
    </div>
  );
}

/** A ruled row of even cells */
function Ruled({ children }: { children: React.ReactNode }) {
  return <div className="grid auto-cols-fr grid-flow-col border-t border-white/[0.12] [&>*+*]:border-l [&>*+*]:border-white/[0.12] [&>*+*]:pl-[22px]">{children}</div>;
}
