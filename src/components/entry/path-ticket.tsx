"use client";

import { BarChart3, ChevronLeft, ChevronRight, SlidersHorizontal, Table2, type LucideIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Legend } from "../charts/kit";
import { pourChart } from "../pour";
import { ExtraPills, Extras, type Extra } from "./extras";
import { noteTone, NoteCard, PathAcross, PathDown, type PlanPath } from "./path";
import { Part, Rule, Tear, Teeth, WideTicket } from "./ticket";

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
  /** how they share the row on larger screens, when it isn't evenly (grid columns) */
  factCols?: string;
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
  /** over the label there, what the other side comes to */
  hint?: string;
  /** over the chart instead of the legend, when it says something of its own */
  lead?: React.ReactNode;
  chart: React.ReactNode;
  /** phones: under the chart, which then has a height of its own */
  under?: React.ReactNode;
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
  /** what it comes to, at its foot: ruled cells, like the details' */
  facts?: { key: string; label: string; /** on phones */ short?: string; value: React.ReactNode; note?: string }[];
  /** something to keep in mind: at the end of the legend's line, or under the sliders on phones */
  caution?: string;
  row?: React.ReactNode;
}

/** A plan's ticket, commitments and goals alike: its details on one side, what-ifs on the other, its path on the stub all along. */
export function PathTicket(props: PathTicketProps) {
  const { wide, simulate: sim, path, actions } = props;
  const { t } = useI18n();
  const reduce = useReducedMotion();
  // phones: what needs a look has a box, over what turns it over
  const boxed = path.note?.tone === "warn" && !sim?.hint;
  const TurnIcon = sim?.icon ?? SlidersHorizontal;
  const turnLabel = sim?.label ?? t("plans.simulate");
  const id = useId();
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
      // (pourChart may have kept it long)
      el?.closest<HTMLElement>("[data-sides]")?.style.removeProperty("min-height");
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
      onClick={(e) => pourChart(() => sim.onTable(!sim.asTable), e.currentTarget, sim.asTable ? -1 : 1)}
      aria-label={sim.asTable ? t("common.chartView") : t("common.tableView")}
      title={sim.asTable ? t("common.chartView") : t("common.tableView")}
      className="grid h-[34px] w-[34px] place-items-center rounded-[10px] text-ink-3 outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      {sim.asTable ? <BarChart3 className="h-4 w-4" /> : <Table2 className="h-4 w-4" />}
    </button>
  );
  // three don't fit beside the table's button on a phone: they take the line
  const crowded = !wide && (sim?.views?.options.length ?? 0) > 2;
  const views = sim?.views && (
    <div role="radiogroup" aria-label={t("plan.charts")} className={cn("inline-flex gap-0.5 rounded-xl bg-white/[0.05] p-[3px]", crowded && "flex w-full")}>
      {sim.views.options.map((o, i) => {
        const at = sim.views!.options.findIndex((x) => x.value === sim.views!.value);
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={i === at}
            // the change comes from where the one that's on is, on its way to this one
            onClick={(e) => i !== at && pourChart(() => sim.views!.onChange(o.value), e.currentTarget, i > at ? 1 : -1)}
            className={cn("relative h-7 whitespace-nowrap rounded-[9px] px-3 text-[13px] outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-gold/60 max-[359px]:px-2 max-[359px]:text-xs", crowded && "flex-auto px-1 text-[12.5px] max-[359px]:px-0.5 max-[359px]:text-[11px]", i === at ? "text-ink" : "text-ink-3 hover:text-ink")}
          >
            {i === at && <motion.span layoutId={`charts-${id}`} className="absolute inset-0 rounded-[9px] bg-white/[0.12]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
  const legend = sim && (sim.lead ?? (
    <div className="flex min-h-[22px] items-center justify-between gap-3 text-xs text-ink-3">
      {sim.legend.length > 0 && !sim.asTable && <Legend items={sim.legend} />}
      {wide && sim.caution && !sim.asTable ? <span className="min-w-0 truncate">{sim.caution}</span> : sim.legendNote && <span className="min-w-0">{sim.legendNote}</span>}
    </div>
  ));

  if (wide)
    return (
      <div ref={box}>
        <WideTicket paper={paper} style={tall ? { minHeight: tall } : undefined} stub={<PathDown wide path={path} />} stubClass="w-[264px]" actions={actions}>
          {sim?.on ? (
            <>
              <div className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center pl-[34px] pr-6">
                {back}
                {views ?? <div className="justify-self-center">{!sim.lead && legend}</div>}
                <div className="flex gap-0.5 justify-self-end">
                  {reset}
                  {asTable}
                </div>
              </div>
              <div data-pours className="relative isolate flex flex-1 flex-col">
                {sim.lead ? <div data-stays="lead" className="px-[34px] pb-3">{sim.lead}</div> : views && <div className="pl-20 pr-[34px]">{legend}</div>}
                <div className={cn("relative mx-[34px] mb-3 min-h-[196px] flex-1 short:min-h-[160px] [&>*]:absolute [&>*]:inset-0", !sim.sliders.length && !sim.row && "mb-7")}>{sim.asTable ? <div className="overflow-auto">{sim.table}</div> : sim.chart}</div>
                {sim.sliders.length > 0 && <div data-stays="sliders" className="grid auto-cols-fr grid-flow-col border-t border-white/[0.12] [&>*+*]:border-l [&>*+*]:border-white/[0.12]">
                  {sim.sliders.map((s, i) => (
                    <div key={i} className={cn("min-w-0 pb-3.5 pt-3.5", sim.sliders.length > 2 ? "px-5" : "px-6", i === 0 && "pl-[34px]", i === sim.sliders.length - 1 && "pr-[34px]")}>
                      {s}
                    </div>
                  ))}
                </div>}
                {sim.row && <div data-stays="row" className="border-t border-white/[0.12] px-[34px] py-2.5">{sim.row}</div>}
                {!!sim.facts?.length && (
                  <Ruled stays="facts">
                    {sim.facts.map((x) => (
                      <div key={x.key} className="min-w-0 pb-3.5 pr-3 pt-3.5 first:pl-[34px]">
                        <p className="truncate text-[13px] text-ink-3">{x.label}</p>
                        <p className="tabular flex flex-wrap items-baseline gap-x-2 text-lg font-semibold leading-snug tracking-tight text-ink">
                          {x.value} {x.note && <span className="text-[13px] font-normal tracking-normal text-ink-3">{x.note}</span>}
                        </p>
                      </div>
                    ))}
                  </Ruled>
                )}
              </div>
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
                    {sim.hint && <span className="tabular -mb-2 mt-2.5 block text-[13px] text-ink-3">{sim.hint}</span>}
                    <span className="mt-2.5 flex items-center gap-2 text-sm font-medium text-ink">
                      <TurnIcon className="h-[15px] w-[15px] text-gold" /> {turnLabel}
                      <ChevronRight className="ml-auto h-4 w-4 text-ink-3 transition-transform group-hover/sim:translate-x-0.5" />
                    </span>
                  </button>
                )}
              </div>
              {props.facts && <Ruled cols={props.factCols}>{props.facts}</Ruled>}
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
            <PathAcross path={path} still={!sim.sliders.length} />
          </div>
          <Tear />
          <Part>
            {views && (
              <div className="flex min-h-11 items-center justify-between gap-2 px-4">
                {views}
                {!crowded && asTable}
              </div>
            )}
            <div data-pours className="relative isolate">
              <div className="px-4 pb-2">
                <div className={cn("flex items-center gap-2 pb-1", !views && "min-h-11", sim.lead && "pt-1.5")}>
                  <div data-stays={sim.lead ? "lead" : undefined} className="min-w-0 flex-1">{legend}</div>
                  {(crowded || !views) && (
                    <div data-stays="table" className={cn(crowded && "-my-1.5")}>
                      {asTable}
                    </div>
                  )}
                </div>
                {sim.under && !sim.asTable ? (
                  <>
                    {sim.chart}
                    {sim.under}
                  </>
                ) : (
                  <div className="relative h-[190px] [&>*]:absolute [&>*]:inset-0">{sim.asTable ? <div className="overflow-auto">{sim.table}</div> : sim.chart}</div>
                )}
              </div>
              {(sim.sliders.length > 0 || sim.caution) && (
                <div data-stays="sliders">
                  <Rule />
                  <div className="space-y-4 px-[18px] py-3.5">
                    {sim.sliders}
                    {sim.caution && <p className="text-xs leading-relaxed text-ink-3">{sim.caution}</p>}
                  </div>
                </div>
              )}
              {sim.row && (
                <div data-stays="row">
                  <Rule />
                  <div className="px-[18px] py-3">{sim.row}</div>
                </div>
              )}
              {!!sim.facts?.length && (
                <div data-stays="facts">
                  <Rule />
                  <div className="grid auto-cols-fr grid-flow-col text-center [&>*+*]:border-l [&>*+*]:border-white/[0.12]">
                    {sim.facts.map((x) => (
                      <div key={x.key} className="min-w-0 px-1.5 pb-2.5 pt-3">
                        <p className="truncate text-[11.5px] text-ink-3">{x.short ?? x.label}</p>
                        <p className="tabular text-[15px] font-semibold tracking-tight text-ink">{x.value}</p>
                        {x.note && <p className="tabular text-[11.5px] text-ink-3">{x.note}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Part>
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
            {boxed && <NoteCard note={path.note!} className="mx-4 mt-3" />}
            {sim ? (
              <div className="px-4 pb-2 pt-3">
                <button type="button" data-turn disabled={!sim.ready} onClick={() => turn(true)} className="flex w-full items-center gap-3.5 rounded-[15px] bg-white/[0.04] px-3.5 py-2.5 text-left outline-none transition-[background-color,scale] active:scale-[0.98] active:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-gold/60 disabled:opacity-45">
                  <span className="w-[104px] shrink-0">{sim.spark}</span>
                  <span className="min-w-0 flex-1">
                    {sim.hint ? <span className="tabular mb-0.5 block text-xs leading-[1.35] text-ink-3">{sim.hint}</span> : !boxed && path.note && <span className={cn("mb-1 block text-xs leading-[1.35]", noteTone(path.note.tone))}>{path.note.text}</span>}
                    <span className="flex items-center gap-2 text-sm font-medium text-ink">
                      <TurnIcon className="h-[15px] w-[15px] text-gold" /> {turnLabel}
                      <ChevronRight className="ml-auto h-4 w-4 text-ink-3" />
                    </span>
                  </span>
                </button>
              </div>
            ) : (
              !boxed && path.note && <p className={cn("px-4 pb-2 pt-3 text-center text-[12.5px]", noteTone(path.note.tone))}>{path.note.text}</p>
            )}
          </Part>
          <Rule />
          <Part className="mt-0 pb-1 pt-1">
            <div className="px-[18px] [&>:last-child]:border-b-transparent">{props.words}</div>
            {props.row && <div className="mx-[18px] border-t border-white/[0.12] pb-2 pt-2.5">{props.row}</div>}
          </Part>
          <Rule />
          <Part className="mt-0 pb-3 pt-3.5">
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
function Ruled({ stays, cols, children }: { stays?: string; cols?: string; children: React.ReactNode }) {
  return <div data-stays={stays} style={cols ? { gridTemplateColumns: cols } : undefined} className="grid auto-cols-fr grid-flow-col border-t border-white/[0.12] [&>*+*]:border-l [&>*+*]:border-white/[0.12] [&>*+*]:pl-[22px]">{children}</div>;
}
