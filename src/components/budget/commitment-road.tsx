"use client";

import { useI18n } from "@/lib/i18n";
import { chargeKey } from "@/lib/bills";
import { commitmentMonths } from "@/lib/month-days";
import type { Commitments } from "@/lib/plans";
import type { Dataset, Plan } from "@/lib/types";
import { useSize } from "@/lib/use-size";
import { cn, currentMonth, todayISO } from "@/lib/utils";
import { RoadSteps, StopCoin, type Stop } from "../charts/road-steps";
import { BillCheck, PaidStamp, usePayBills, useSkippedBills } from "../dashboard/bills";
import { useStops } from "../plans/with-others";
import { light } from "./light";

type Line = Commitments["lines"][number];
interface Shared {
  lit: string | null;
  onLight: (id: string | null) => void;
  onOpen: (plan: Plan) => void;
}

/** the room each one's sign takes under the road: "$1,547.72 until Jun 2030" */
const SIGN = 150;
const COIN = 40;

/**
 * Every commitment under way: what they take together each month, down a step as each one ends (as tall as what it
 * took), over the road where they're the stops. Their names are on signs under it where they fit side by side, or listed
 * below (phones, or many of them).
 */
export function CommitmentRoad({ ds, c, ...shared }: { ds: Dataset; c: Commitments } & Shared) {
  const { t, f } = useI18n();
  const [box, { width }] = useSize<HTMLDivElement>();
  const { stops } = useStops(ds);
  const now = currentMonth();
  const lines = new Map(c.lines.map((l) => [l.plan.id, l]));
  // a loan past its last date with a payment nobody logged has nothing ahead to draw: it's still in the list
  const behind = c.lines.filter((l) => !stops.some((s) => s.id === l.plan.id));
  const signs = width >= stops.length * SIGN && width >= 480;
  const span = Math.max(0, ...stops.map((s) => s.end)) + 1;
  const last = [...stops].sort((a, b) => b.end - a.end)[0];
  const late = useLate(ds, c.lines);

  return (
    <div ref={box} style={{ ["--road-bg" as string]: "var(--color-surface)" }}>
      {width > 0 && last && (
        <RoadSteps
          stops={stops}
          span={span}
          nowMonth={now}
          phone={!signs}
          size={signs ? COIN : 32}
          signs={
            signs
              ? {
                  width: SIGN,
                  // room for a button under one that's late
                  height: late.size ? 92 : 54,
                  of: (stop) => <Sign ds={ds} line={lines.get(stop.id)!} stop={stop} late={late.get(stop.id)} {...shared} />,
                }
              : "none"
          }
          onStop={(id) => shared.onOpen(lines.get(id)!.plan)}
          ariaLabel={t("budget.com.aria", { amount: f.amount(c.thisMonth), month: f.monthYear(lines.get(last.id)!.standing.end) })}
          style={{ height: signs ? (late.size ? 268 : 230) : 172 }}
        />
      )}
      {(!signs || behind.length > 0) && width > 0 && (
        <ul className={cn("grid gap-x-8", last && "mt-1.5", width >= 560 && "grid-cols-2")}>
          {(signs ? behind : c.lines).map((line) => (
            <Listed key={line.plan.id} ds={ds} line={line} color={stops.find((s) => s.id === line.plan.id)?.color} late={late.get(line.plan.id)} {...shared} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** The earliest payment of each loan whose day passed with nothing logged (and that wasn't skipped): the one to do first */
function useLate(ds: Dataset, lines: Line[]) {
  const skipped = useSkippedBills();
  return new Map(
    lines.flatMap(({ plan, standing }) => {
      const missed = plan.kind === "installments" ? undefined : commitmentMonths(plan, standing, ds).find((m) => m.state === "missed" && m.charge && !skipped.has(chargeKey(m.charge)));
      return missed ? [[plan.id, missed] as const] : [];
    }),
  );
}
type Late = ReturnType<typeof useLate> extends Map<string, infer M> ? M : never;

/** This month's payment of a loan, to tick or take back; installments log themselves */
function thisMonth(ds: Dataset, { plan, standing }: Line) {
  if (plan.kind === "installments") return undefined;
  const month = currentMonth();
  const m = commitmentMonths(plan, standing, ds).find((x) => x.month === month);
  // one made before Gelbien knew of the loan has no expense to take back
  return m?.charge && (m.state !== "made" || m.charge.paid) ? m.charge : undefined;
}

function useSaid({ plan, standing, monthly }: Line, late?: Late) {
  const { t, f } = useI18n();
  const paid = t("budget.com.paidOf", { paid: standing.paid, count: standing.schedule.length });
  const until = standing.paid === 0 && standing.start > currentMonth() ? t("plans.c.starts", { month: f.monthYear(standing.start) }) : t("plans.c.until", { date: f.monthYear(standing.end) });
  return { amount: f.money(monthly), until: late ? t("budget.rec.wasDue", { date: f.dateShort(late.charge!.date) }) : until, label: `${plan.name}: ${f.money(monthly)} ${until}, ${paid}`, paid };
}

/** Under its stop: what it's called, how much and until when */
function Sign({ ds, line, stop, late, lit, onLight, onOpen }: { ds: Dataset; line: Line; stop: Stop; late?: Late } & Shared) {
  const { plan } = line;
  const said = useSaid(line, late);
  const charge = late ? undefined : thisMonth(ds, line);
  return (
    <div data-home={plan.id} className="group/stop relative grid grid-cols-[minmax(0,1fr)] justify-items-center [--stamp-right:calc(50%-2.25rem)]" {...light(onLight, plan.id)}>
      {/* all of the sign opens it, under what's written on it; the tick is over it */}
      <button
        type="button"
        onClick={() => onOpen(plan)}
        aria-label={said.label}
        title={said.paid}
        className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
      />
      <span className={cn("pointer-events-none relative transition-[scale] duration-200 group-hover/stop:scale-110", lit === plan.id && "scale-110")}>
        <StopCoin stop={stop} size={COIN} />
      </span>
      {/* the name stays under its coin, and the tick hangs from the end of it */}
      <span className={cn("pointer-events-none relative mt-1.5 text-[14.5px] font-medium leading-snug text-ink transition-colors group-hover/stop:text-gold-bright", charge ? "max-w-[calc(100%-3.75rem)]" : "max-w-[calc(100%-0.75rem)]")}>
        <span className="block truncate">{plan.name}</span>
        {charge && <BillCheck ds={ds} charge={charge} className="pointer-events-auto absolute left-full top-1/2 ml-[7px] h-[22px] w-[22px] -translate-y-1/2 rounded-md after:absolute after:-inset-1.5 [&_svg]:h-3.5 [&_svg]:w-3.5" />}
      </span>
      <span className="pointer-events-none relative whitespace-nowrap text-[12.5px] leading-snug text-ink-3">
        {late ? (
          <>
            <span className="text-gold-bright">{said.until}</span> · {said.amount}
          </>
        ) : (
          <>
            <span className="text-[13.5px] text-ink-2">{said.amount}</span> {said.until}
          </>
        )}
      </span>
      {late && <LogMonth ds={ds} line={line} late={late} className="relative mt-1.5" />}
      <Stamps ds={ds} line={line} />
    </div>
  );
}

function Listed({ ds, line, color, late, lit, onLight, onOpen }: { ds: Dataset; line: Line; color?: string; late?: Late } & Shared) {
  const { plan } = line;
  const said = useSaid(line, late);
  const charge = late ? undefined : thisMonth(ds, line);
  return (
    <li data-home={plan.id} className="relative -mx-2 flex min-h-11 items-center gap-2.5 px-2 py-1.5 [--stamp-right:4.75rem]" {...light(onLight, plan.id)}>
      {/* all of the line opens it, under what's written on it; the tick is over it */}
      <button
        type="button"
        onClick={() => onOpen(plan)}
        aria-label={said.label}
        className={cn("absolute inset-0 rounded-xl outline-none transition-colors hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-gold/60", lit === plan.id && "bg-white/[0.05]")}
      />
      <span aria-hidden className="pointer-events-none relative h-[9px] w-[9px] shrink-0 rounded-full" style={{ background: color ?? "var(--color-ink-3)" }} />
      <span className="pointer-events-none relative flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="line-clamp-2 text-sm leading-snug text-ink [overflow-wrap:anywhere]">{plan.name}</span>
        <span className={cn("whitespace-nowrap text-[12.5px] leading-snug", late ? "text-gold-bright" : "text-ink-3")}>{said.until}</span>
      </span>
      {/* small, by its name, like on its sign: at the end it pushed every amount away from the edge, for the one line that has it */}
      {charge && <BillCheck ds={ds} charge={charge} className="relative h-[26px] w-[26px] after:absolute after:-inset-[9px] [&_svg]:h-3.5 [&_svg]:w-3.5" />}
      {late && <LogMonth ds={ds} line={line} late={late} className="relative" />}
      <span className="tabular pointer-events-none relative ml-auto shrink-0 text-sm font-medium text-ink">{said.amount}</span>
      <Stamps ds={ds} line={line} />
    </li>
  );
}

/** "Paid", over whichever of its months was just logged: another one may have taken its place already */
function Stamps({ ds, line: { plan, standing } }: { ds: Dataset; line: Line }) {
  if (plan.kind === "installments") return null;
  return commitmentMonths(plan, standing, ds).flatMap((m) => (m.charge ? [<PaidStamp key={m.month} charge={m.charge} />] : []));
}

/** The big one, once its day has passed */
function LogMonth({ ds, line, late, className }: { ds: Dataset; line: Line; late: Late; className?: string }) {
  const { t, f } = useI18n();
  const pay = usePayBills(ds);
  const label = t("budget.com.logMonth", { month: f.monthShort(late.month) });
  return (
    <button
      type="button"
      onClick={() => pay([late.charge!], todayISO())}
      aria-label={`${label}: ${line.plan.name}`}
      className={cn("h-[30px] shrink-0 whitespace-nowrap rounded-[10px] bg-ink px-3 text-[13px] font-semibold text-[#17171c] outline-none transition-[background-color,scale] hover:bg-white active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg", className)}
    >
      {label}
    </button>
  );
}
