"use client";

import { ArrowRight, CalendarDays, ChevronDown, Circle, CircleCheck, Pencil } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { balancesOf, checkInBefore, checkInRows, checkInWorth, paceOf, yearOf, type CheckInRow, type Typed } from "@/lib/check-in";
import { useMutate, useSaving } from "@/lib/data/hooks";
import { signedBalance } from "@/lib/goals";
import { useI18n, type Formatters } from "@/lib/i18n";
import { isDebt, type Account, type Dataset } from "@/lib/types";
import { useMediaQuery } from "@/lib/use-media";
import { amountText, cn, todayISO } from "@/lib/utils";
import { BalanceLine } from "../charts/balance-line";
import { Panel } from "../entry/panel";
import { ACCOUNT_TYPE_ICON, CategoryIcon } from "../icons";
import { Button } from "../ui/button";
import { Calendar } from "../ui/calendar";
import { Collapse } from "../ui/collapse";
import { Sheet } from "../ui/sheet";

/** An account going up is good news and a debt going up is bad; an account going down is only worth a quiet note */
const toneOf = (a: Account, change: number) => (isDebt(a.type) ? (change > 0 ? "text-bad" : "text-good") : change > 0 ? "text-good" : "text-ink-3");

const fieldId = (account: string) => `check-in-${account}`;

/** What one account's line needs to be typed, from the list or beside it */
interface Line {
  ds: Dataset;
  row: CheckInRow;
  date: string;
  typed: string;
  onType: (text: string) => void;
  /** it's the same as last time, or not after all */
  onSame: () => void;
  /** Enter: on to the next one that waits */
  onNext: () => void;
}

/**
 * The monthly check-in, laid out like the list of translated names: every account with its balance, the ones to type
 * first, and the one picked with how it moved over the year: beside the list where there's room, in place under its line
 * where there isn't. Nothing has to be gone through: what isn't changed is saved as it was.
 */
export function CheckInDialog({ ds, open, onClose }: { ds: Dataset; open: boolean; onClose: () => void }) {
  const { t, f } = useI18n();
  const phone = useMediaQuery("(max-width: 639px)");
  // a tablet upright has the window, without the room for both sides
  const beside = useMediaQuery("(min-width: 820px)");
  const mutate = useMutate();
  const [saving, run] = useSaving();
  const [date, setDate] = useState(todayISO);
  const [typed, setTyped] = useState<Typed>({});
  const rows = checkInRows(ds, date, typed);
  const [picked, setPicked] = useState<string | null>(rows[0]?.account.id ?? null);

  const waiting = rows.filter((r) => r.state === "needs").length;
  const { before, after } = checkInWorth(ds, rows, date);
  const balances = balancesOf(rows, date);

  const type = (id: string, text: string | null) =>
    setTyped((now) => {
      const rest = { ...now };
      if (text === null) delete rest[id];
      else rest[id] = text;
      return rest;
    });
  const same = (r: CheckInRow) => {
    if (r.state === "same") type(r.account.id, null);
    else if (r.last) type(r.account.id, amountText(r.last.balance));
  };
  /** The one under it that waits, or the first one that does; with none left, the keyboard goes */
  const next = (r: CheckInRow) => {
    const i = rows.indexOf(r);
    const to = [...rows.slice(i + 1), ...rows.slice(0, i)].find((x) => x.state === "needs");
    // in the same press: a phone's keyboard stays only if the next field has it right away
    flushSync(() => {
      // left as it was, on purpose
      if (r.state === "needs") same(r);
      if (to) setPicked(to.account.id);
    });
    if (to) typeInto(to);
    else (document.activeElement as HTMLElement | null)?.blur();
  };
  /** Beside the list, picking an account goes into its balance */
  const pick = (r: CheckInRow) => {
    flushSync(() => setPicked(r.account.id));
    typeInto(r);
  };
  /** In place, opening one is only looking: its balance waits for a tap, and the keyboard of the one before goes */
  const toggle = (r: CheckInRow) => {
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    setPicked(picked === r.account.id ? null : r.account.id);
  };
  /** By its id: the one folding away still has its own field for a moment */
  const typeInto = (r: CheckInRow) => document.getElementById(fieldId(r.account.id))?.focus({ preventScroll: !beside });
  const save = async () => {
    if (!balances.length || saving) return;
    if (!(await run(() => mutate.save({ op: "saveBalances", balances })))) return;
    toast.success(t("ci.saved"), { description: `${t("nw.total")}: ${f.amount(after)}` });
    onClose();
  };

  const line = (row: CheckInRow): Line => ({
    ds,
    row,
    date,
    typed: typed[row.account.id] ?? "",
    onType: (text) => type(row.account.id, text),
    onSame: () => same(row),
    onNext: () => next(row),
  });
  const when = <When before={checkInBefore(ds.balances, date)} date={date} onDate={setDate} phone={phone} />;
  const count = (
    <span className="shrink-0 text-[13px] text-ink-2 sm:text-[13.5px]">
      {rows.length > waiting && t(rows.length - waiting === 1 ? "ci.readyOne" : "ci.ready", { count: rows.length - waiting })}
      {waiting > 0 && (
        <span className="text-gold-bright">
          {rows.length > waiting && " · "}
          {t(waiting === 1 ? "cfg.tr.needOne" : "cfg.tr.need", { count: waiting })}
        </span>
      )}
    </span>
  );
  const worth = (
    <p className="text-[13.5px] text-ink-3">
      {t("nw.total")} <span className={cn("tabular ml-1 text-base font-semibold tracking-tight", after < 0 ? "text-bad" : "text-ink")}>{f.amount(after)}</span>
      {after !== before && <span className={cn("tabular ml-1.5", after > before ? "text-good" : "text-bad")}>{signedAmount(f, after - before)}</span>}
    </p>
  );
  // its place is kept: nothing moves as the last one is typed
  const asIs = <p className={cn("text-[12.5px] text-ink-3", !waiting && "invisible")}>{t("ci.asIs")}</p>;
  const button = (
    <Button variant="primary" size={phone ? "lg" : "md"} className={phone ? "w-full" : "px-6"} onClick={save} disabled={!balances.length || saving}>
      {saving ? t("common.saving") : t("ci.save")}
    </Button>
  );

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && !saving && onClose()}
      title={
        phone ? (
          t("ci.title")
        ) : (
          <span className="flex min-h-8 flex-wrap items-center gap-x-5 gap-y-2">
            {t("ci.title")}
            <span className="flex items-center gap-5 font-normal tracking-normal">
              {when}
              {count}
            </span>
          </span>
        )
      }
      wide
      className="sm:max-w-[960px]"
      footer={
        phone ? (
          <div className="grid gap-2.5 text-center">
            <div>
              {worth}
              {asIs}
            </div>
            {button}
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2">
            <div className="mr-auto min-w-0 pr-4">
              {worth}
              {asIs}
            </div>
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              {t("cfg.tr.notNow")}
            </Button>
            {button}
          </div>
        )
      }
    >
      {!beside ? (
        <>
          {phone && (
            <div className="mb-2.5 flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              {when}
              {count}
            </div>
          )}
          <ul className="-mx-2">
            {rows.map((r) => (
              <InPlace key={r.account.id} {...line(r)} open={picked === r.account.id} onToggle={() => toggle(r)} />
            ))}
          </ul>
        </>
      ) : (
        <SideBySide
          rows={rows}
          picked={picked}
          onPick={pick}
          line={line}
        />
      )}
    </Sheet>
  );
}

const signedAmount = (f: Formatters, n: number) => `${n > 0 ? "+" : "−"}${f.amount(Math.abs(n))}`;

/** From the check-in before to the day of this one, which can be changed */
function When({ before, date, onDate, phone }: { before: string | null; date: string; onDate: (date: string) => void; phone: boolean }) {
  const { t, f } = useI18n();
  const [open, setOpen] = useState(false);
  const today = todayISO();
  const write = (d: string) => (d.slice(0, 4) === today.slice(0, 4) ? f.dateShort(d) : f.date(d));
  const written = date !== today ? write(date) : phone ? t("common.today") : `${t("common.today")}, ${f.dateShort(date)}`;
  return (
    <span className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-[13.5px] text-ink-3">
      {before && (
        <>
          {write(before)}
          <ArrowRight aria-hidden className="h-3.5 w-3.5 shrink-0 text-gold" />
        </>
      )}
      <Panel
        phone={phone}
        open={open}
        onOpenChange={setOpen}
        title={t("ci.date")}
        className="w-[19rem]"
        trigger={
          <button
            type="button"
            aria-label={`${t("ci.date")}: ${written}`}
            className="group/when flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-line-strong px-3 text-ink outline-none transition-colors hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-gold/60 data-[state=open]:border-gold/60"
          >
            <CalendarDays aria-hidden className="h-3.5 w-3.5 text-gold" />
            {written}
            <ChevronDown aria-hidden className="h-3.5 w-3.5 text-ink-3 transition-transform duration-200 group-data-[state=open]/when:rotate-180" />
          </button>
        }
      >
        <Calendar
          value={date}
          max={today}
          onPick={(d) => {
            onDate(d);
            setOpen(false);
          }}
        />
      </Panel>
    </span>
  );
}

/** What was done with it, in a word or an amount */
function State({ row }: { row: CheckInRow }) {
  const { t, f } = useI18n();
  if (row.state === "needs") return <span className="block text-[12.5px] text-gold">{t("cfg.tr.needs")}</span>;
  if (row.state === "typed" && row.change) return <span className={cn("tabular block text-[12.5px]", toneOf(row.account, row.change))}>{signedAmount(f, row.change)}</span>;
  return <span className="block text-[12.5px] text-ink-3">{row.state === "estimated" ? t("ci.estimated") : row.state === "same" ? t("ci.theSame") : t("acc.path.firstNone")}</span>;
}

/** Its look, its name and where it stands: a line of the list, on both */
function Name({ row, on }: { row: CheckInRow; on: boolean }) {
  return (
    <>
      <CategoryIcon icon={ACCOUNT_TYPE_ICON[row.account.type]} color={row.account.color} size="sm" className="h-[34px] w-[34px] rounded-[10px] [&>svg]:h-4 [&>svg]:w-4" />
      <span className="min-w-0 flex-1 leading-tight">
        <span className={cn("block truncate text-[14.5px] font-medium", on ? "text-gold-bright" : "text-ink")}>{row.account.name}</span>
        <State row={row} />
      </span>
    </>
  );
}

function Balance({ row, className }: { row: CheckInRow; className?: string }) {
  const { f } = useI18n();
  const n = row.balance === null ? null : signedBalance(row.account, row.balance);
  return <span className={cn("tabular shrink-0 text-sm", n !== null && n < 0 ? "text-bad" : "text-ink-2", className)}>{n === null ? "—" : f.amount(n)}</span>;
}

function SideBySide({ rows, picked, onPick, line }: { rows: CheckInRow[]; picked: string | null; onPick: (row: CheckInRow) => void; line: (row: CheckInRow) => Line }) {
  const shown = rows.find((r) => r.account.id === picked) ?? rows[0];
  return (
    <div className="-mx-6 -mb-5 mt-2 grid h-[min(27rem,calc(90dvh-11.5rem))] grid-cols-[minmax(14.5rem,1fr)_2fr] border-t border-line">
      <ul className="overflow-y-auto overscroll-contain border-r border-line p-3">
        {rows.map((r) => {
          const on = r === shown;
          return (
            <li key={r.account.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onPick(r)}
                className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-gold/60", on ? "bg-gold-soft" : "hover:bg-white/5")}
              >
                <Name row={r} on={on} />
                <Balance row={r} />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex min-w-0 flex-col overflow-y-auto overscroll-contain px-7 py-6">
        <Account {...line(shown)} />
      </div>
    </div>
  );
}

function Account(props: Line) {
  const { row } = props;
  return (
    <>
      <div className="flex min-h-14 items-center gap-4">
        <CategoryIcon icon={ACCOUNT_TYPE_ICON[row.account.type]} color={row.account.color} size="lg" className="h-[52px] w-[52px] [&>svg]:h-6 [&>svg]:w-6" />
        <div className="min-w-0 flex-1">
          <Was row={row} named />
          <BalanceField {...props} autofocus={row.state === "needs"} />
        </div>
        <Same {...props} className="h-9 rounded-xl border border-line-strong bg-white/[0.03] px-3 hover:bg-white/[0.06]" />
      </div>
      <Year {...props} />
    </>
  );
}

function InPlace({ open, onToggle, ...props }: Line & { open: boolean; onToggle: () => void }) {
  const { row } = props;
  const item = useRef<HTMLLIElement>(null);
  return (
    <li ref={item} className="scroll-mb-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={cn("flex min-h-[54px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/60", open && "bg-gold-soft")}
      >
        <Name row={row} on={open} />
        {/* open, it's written under it, big */}
        <span className="grid shrink-0 items-center justify-items-end *:col-start-1 *:row-start-1">
          <Balance row={row} className={cn("transition-opacity duration-200", open && "opacity-0")} />
          <ChevronDown aria-hidden className={cn("h-4 w-4 text-ink-3 transition-[opacity,rotate] duration-300", open ? "rotate-180" : "opacity-0")} />
        </span>
      </button>
      <Collapse show={open} onOpened={() => item.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })}>
        <div className="relative pb-4 pl-[54px] pr-2 pt-2.5">
          <span aria-hidden className="absolute bottom-4 left-6 top-2 w-0.5 rounded-full opacity-60" style={{ background: row.account.color }} />
          <Was row={row} />
          <BalanceField {...props} />
          <Year {...props} />
          <Same {...props} className="mt-3 min-h-8" />
        </div>
      </Collapse>
    </li>
  );
}

/** Its last balance (only when, while that's still what's written under it), and where an estimate comes from */
function Was({ row, named }: { row: CheckInRow; /** with its name: beside the list, nothing else says it there */ named?: boolean }) {
  const { t, f } = useI18n();
  const { account, last, estimate, balance } = row;
  const was = last && (balance === last.balance ? t("ci.wasOn", { date: f.dateShort(last.date) }) : t("ci.onDate", { amount: f.amount(signedBalance(account, last.balance)), date: f.dateShort(last.date) }));
  const said = row.state === "estimated" ? (estimate?.plan ? t("ci.fromPayments") : t("ci.losing", { pct: f.rate(account.depreciation) })) : (was ?? t("ci.first"));
  return <p className="truncate text-[13px] text-ink-3">{[named && account.name, said].filter(Boolean).join(" · ")}</p>;
}

/**
 * The balance, typed over where it's written. Going into it leaves it empty over the last one, so there's nothing to
 * erase first; left empty, the last one stays.
 */
function BalanceField({ row, typed, onType, onNext, autofocus }: Line & { autofocus?: boolean }) {
  const { f } = useI18n();
  const { account, balance } = row;
  const written = f.money(balance === null ? 0 : signedBalance(account, balance));
  return (
    <label className="group/balance flex w-fit max-w-full cursor-text items-center gap-2.5 text-[27px] font-semibold leading-[1.3] tracking-[-0.025em] sm:text-[28px]">
      {/* what gives the field its width, and what's seen while it isn't typed in: always there (see AmountField), and by
          the focus itself, which it already has as the window opens */}
      <span className="relative min-w-[2ch] overflow-hidden">
        <span aria-hidden className={cn("tabular block whitespace-pre pr-1 group-focus-within/balance:invisible", balance === null ? "text-ink-3" : "text-ink")}>
          <span className={cn(typed && "group-focus-within/balance:hidden")}>{written}</span>
          {typed && <span className="hidden group-focus-within/balance:inline">{typed}</span>}
        </span>
        <input
          id={fieldId(account.id)}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="next"
          data-escape-local
          data-autofocus={autofocus ? "" : undefined}
          aria-label={account.name}
          value={typed}
          placeholder={written}
          onChange={(e) => onType(e.target.value.replace(isDebt(account.type) ? /[^\d.,]/g : /[^\d.,-]/g, ""))}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== "Escape") return;
            e.preventDefault();
            if (e.key === "Enter") onNext();
            else e.currentTarget.blur();
          }}
          className="tabular absolute inset-0 w-full min-w-0 bg-transparent p-0 text-ink caret-gold opacity-0 outline-none [letter-spacing:inherit] placeholder:text-ink placeholder:opacity-30 group-focus-within/balance:opacity-100"
        />
      </span>
      <Pencil aria-hidden className="h-4 w-4 shrink-0 text-ink-3 transition-colors group-focus-within/balance:text-gold group-hover/balance:text-gold" />
    </label>
  );
}

/** It didn't move: a mark to set, rather than typing the same number again */
function Same({ row, typed, onSame, className }: Line & { className?: string }) {
  const { t } = useI18n();
  if (!row.last) return null;
  const on = row.state === "same";
  const Icon = on ? CircleCheck : Circle;
  return (
    <button
      type="button"
      aria-pressed={on}
      // already typed for this very day: nothing to take back
      disabled={on && !typed}
      onClick={onSame}
      className={cn("flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] outline-none transition-colors focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-gold/60", on ? "text-gold-bright" : "text-ink-2 hover:text-ink", className)}
    >
      <Icon aria-hidden className="h-[15px] w-[15px] shrink-0" />
      {t("ci.same")}
    </button>
  );
}

/** Its last year with this check-in at the end, and what it comes to */
function Year({ ds, row, date }: Line) {
  const { t, f } = useI18n();
  const { account } = row;
  const year = yearOf(row, ds.balances, date);
  if (year.length < 2) return row.last ? null : <p className="mt-4 text-[13px] text-ink-3">{t("acc.path.new")}</p>;
  const first = year[0];
  const pace = paceOf(year);
  const moved = year[year.length - 1].balance - first.balance;
  const day = (d: string) => (d.slice(0, 4) === date.slice(0, 4) ? f.dateShort(d) : f.date(d));
  const fact = (label: string, n: number) => (
    <div className="min-w-0 sm:first:border-r sm:first:border-line sm:last:pl-6 sm:only:border-0 sm:only:pl-0">
      <dt className="truncate text-[12.5px] text-ink-3 sm:text-[13px]">{label}</dt>
      <dd className={cn("tabular text-[15px] font-semibold tracking-tight sm:text-[17px]", n === 0 ? "text-ink" : toneOf(account, n) === "text-ink-3" ? "text-ink" : toneOf(account, n))}>{n === 0 ? f.amount(0) : signedAmount(f, n)}</dd>
    </div>
  );
  return (
    <>
      <BalanceLine
        points={year}
        color={account.color}
        written={(n) => f.amount(signedBalance(account, n))}
        ariaLabel={t("acc.hist.aria", { name: account.name, from: f.date(first.date), to: f.date(date) })}
        className="mt-3 h-[84px] w-full sm:mt-4 sm:h-auto sm:min-h-[7rem] sm:flex-1"
      />
      <div aria-hidden className="mt-1.5 flex justify-between text-[12px] text-ink-3">
        <span>{day(first.date)}</span>
        <span>{day(date)}</span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 sm:mt-4 sm:gap-x-0 sm:border-t sm:border-line sm:pt-4">
        {pace !== null && fact(t("acc.path.each"), pace)}
        {fact(t("ci.since", { date: day(first.date) }), moved)}
      </dl>
    </>
  );
}
