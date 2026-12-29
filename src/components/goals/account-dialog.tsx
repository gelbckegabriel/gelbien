"use client";

import { Archive, CreditCard, History, PiggyBank, StickyNote, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ask } from "@/lib/ask";
import { useMutate, useNewIds, useSaving } from "@/lib/data/hooks";
import { INSTITUTIONS } from "@/lib/defaults";
import { accountAhead, accountHistory, checkInStatus, latestBalances } from "@/lib/goals";
import { planStanding } from "@/lib/plans";
import { useI18n } from "@/lib/i18n";
import type { Course } from "@/lib/plot";
import { ACCOUNT_TYPES, DEBT_TYPES, isDebt, type Account, type AccountType, type Dataset, type Mutation } from "@/lib/types";
import { useView } from "@/lib/ui-store";
import { addMonths, amountText, clamp, currentMonth, monthOf, parseAmount, parseRate, round2, todayISO } from "@/lib/utils";
import { DataTable, GOLD, GOOD } from "../charts/kit";
import { CourseChart, CourseSpark, WAS_COLOR } from "../charts/plan-charts";
import { AmountField } from "../entry/amount";
import { NumberField, PanelField, TextField } from "../entry/cells";
import { EntrySheet, StubActions } from "../entry/entry-sheet";
import { Detail, type Extra } from "../entry/extras";
import { useEntryLayout } from "../entry/layout";
import type { PlanPath } from "../entry/path";
import { PathTicket } from "../entry/path-ticket";
import { AllPicksButton, Picker, useSettled, type StripHandle } from "../entry/picker";
import { shredTicket } from "../entry/shredder";
import { CoinSwitch } from "../entry-switch";
import { ACCOUNT_TYPE_ICON, ICONS } from "../icons";
import { Collapse } from "../ui/collapse";
import { ColorPicker } from "../ui/color-picker";
import { Textarea } from "../ui/form";

/** Each kind of account comes with a colour; one picked by hand stays when the kind changes */
const TYPE_COLOR: Record<AccountType, string> = {
  chequing: "#3987e5",
  savings: "#199e70",
  investment: "#9085e9",
  cash: "#8fa12a",
  property: "#c98500",
  other: "#8d8b94",
  credit: "#e0707a",
  lineOfCredit: "#d95926",
  loan: "#d55181",
  mortgage: "#a8744f",
};
const HAVE = ACCOUNT_TYPES.filter((ty) => !isDebt(ty));
/** what a car usually loses a year, and a home */
const DEPRECIATION = [0, 15, 20];

/**
 * An account on its ticket, like the other forms: what you have or what you owe on the coin, its kind on the
 * strip, the balance as the big amount, and on the stub its path from the first check-in, its pace lately and
 * where that leads. Turned over, its balance at every check-in.
 */
export function AccountDialog({ ds, open, account, onClose }: { ds: Dataset; open: boolean; account: Account | null; onClose: () => void }) {
  const { t, f } = useI18n();
  const mutate = useMutate();
  const [saving, run] = useSaving();
  const newId = useNewIds();
  const { wide, swipe } = useEntryLayout();
  const strip = useRef<StripHandle>(null);
  const now = currentMonth();
  const last = account ? latestBalances(ds.balances).get(account.id) : undefined;

  const [type, setType] = useState<AccountType>(account?.type ?? "savings");
  const [color, setColor] = useState(account?.color ?? TYPE_COLOR.savings);
  const [ownColor, setOwnColor] = useState(!!account && account.color.toLowerCase() !== TYPE_COLOR[account.type]);
  const [name, setName] = useState(account?.name ?? "");
  const [institution, setInstitution] = useState(account?.institution ?? "");
  const [balance, setBalance] = useState(last ? amountText(last.balance) : "");
  const [archived, setArchived] = useState(account?.archived ?? false);
  const [notes, setNotes] = useState(account?.notes ?? "");
  const [noting, setNoting] = useState(!!account?.notes);
  const [depreciation, setDepreciation] = useState(account?.depreciation ? String(account.depreciation) : "");
  const [hadBefore, setHadBefore] = useState(account?.hadBefore ?? true);
  const [turned, setTurned] = useState(false);
  const [asTable, setAsTable] = useView("acc.chart.table", "chart", ["chart", "table"] as const);

  const owe = isDebt(type);
  const kind = t(`acc.kind.${type}`);
  const pick = (next: AccountType) => {
    setType(next);
    if (!ownColor) setColor(TYPE_COLOR[next]);
  };
  const picker = {
    items: (owe ? DEBT_TYPES : HAVE).map((ty) => ({ value: ty, name: t(`acc.kind.${ty}`), icon: ACCOUNT_TYPE_ICON[ty], color: ty === type ? color : TYPE_COLOR[ty] })),
    value: type,
    onPick: (v: string) => pick(v as AccountType),
    label: t("acc.type"),
  };

  const typed = balance.trim() === "" ? null : round2(parseAmount(balance));
  const current = typed ?? last?.balance ?? 0;
  const changed = !!last && typed !== null && typed !== last.balance;
  const depValue = type === "property" ? clamp(round2(parseRate(depreciation)), 0, 100) : 0;
  const history = accountHistory(account ? ds.balances : [], account?.id ?? "", now);
  // a loan from the Budget page keeps what it owes here: it's paid off when its last payment is
  const loan = account && owe ? ds.plans.find((p) => p.accountId === account.id && p.status === "active") : undefined;
  const standing = loan ? planStanding(loan, ds) : null;
  const ahead = standing && !standing.done ? { paidOff: standing.end } : last || typed !== null ? accountAhead({ type, depreciation: depValue }, current, history.monthly, now) : null;
  // added when there was a history already: was its money there before, or is it new?
  const since = monthOf(history.first?.date ?? todayISO());
  const joined = ds.balances.some((b) => b.accountId !== account?.id && monthOf(b.date) < since);
  const stale = !!account && checkInStatus(ds).stale.some((a) => a.id === account.id);

  const save = async () => {
    if (saving) return;
    const next: Account = {
      id: account?.id ?? newId("acc"),
      name: name.trim() || kind,
      institution: institution.trim(),
      type,
      color,
      archived,
      notes: notes.trim(),
      // only something you own can lose value (a car); anything else keeps what's recorded
      depreciation: depValue,
      hadBefore: joined && hadBefore,
    };
    const writes: Mutation[] = [{ op: "upsertAccount", account: next }];
    const closing = archived && !account?.archived;
    // A closed account drops to zero so it stops counting toward net worth from now on.
    if (closing) writes.push({ op: "saveBalances", balances: [{ accountId: next.id, date: todayISO(), balance: 0 }] });
    else if (typed !== null && (!last || last.balance !== typed)) {
      writes.push({ op: "saveBalances", balances: [{ accountId: next.id, date: todayISO(), balance: typed }] });
    }
    if (!(await run(() => mutate.save(writes)))) return;
    toast.success(t("acc.saved"));
    onClose();
  };
  const onSave = useSettled(strip, save);

  const remove = async () => {
    if (!account || saving) return;
    // With balances from before today it's closed instead, like a category in use: deleting would take
    // its balances out of every past month's net worth. Once closed, deleting erases it for good.
    if (!account.archived && ds.balances.some((b) => b.accountId === account.id && b.date < todayISO())) {
      if (!(await ask({ icon: Archive, tone: "gold", title: t("acc.closeInstead"), detail: account.name, body: t("acc.closeBody"), action: t("acc.close") }))) return;
      const writes: Mutation[] = [
        { op: "upsertAccount", account: { ...account, archived: true } },
        { op: "saveBalances", balances: [{ accountId: account.id, date: todayISO(), balance: 0 }] },
      ];
      if (!(await run(() => mutate.save(writes)))) return;
      toast.success(t("acc.closed"));
      onClose();
      return;
    }
    if (!(await ask({ icon: Trash2, title: t("acc.deleteConfirm"), detail: account.name, body: t("acc.deleteBody"), action: t("common.delete") }))) return;
    mutate.mutate({ op: "deleteAccount", id: account.id });
    toast(t("acc.deleted"));
    shredTicket();
    onClose();
  };

  // ——— the path: since the first check-in, lately, and where that leads ———
  const path: PlanPath = {
    icon: ICONS[ACCOUNT_TYPE_ICON[type]] ?? ICONS.Landmark,
    start: { label: history.start ? t("acc.path.since", { month: f.monthYear(history.start) }) : t("acc.path.firstNone"), value: history.first ? f.amount(history.first.balance) : "—" },
    each: { label: t("acc.path.each"), value: history.monthly === null ? "—" : `${history.monthly > 0 ? "+" : ""}${f.amount(history.monthly)}` },
    end: ahead && "paidOff" in ahead ? { label: t("acc.path.paidOff"), value: f.monthYear(ahead.paidOff) } : { label: t("acc.path.inYear"), value: ahead ? f.amount(ahead.inYear) : "—" },
    note: last ? { text: t(stale ? "acc.path.stale" : "acc.path.last", { date: f.dateShort(last.date) }), tone: stale ? "warn" : undefined } : { text: t("acc.path.new") },
  };

  // ——— its fields ———
  const nameField = <TextField wide={wide} title={t("plans.f.name")} value={name} placeholder={kind} onChange={(e) => setName(e.target.value)} maxLength={80} />;
  const bankField = <TextField wide={wide} title={t("acc.institution")} list="gelbien-institutions" value={institution} placeholder="Neo Financial" onChange={(e) => setInstitution(e.target.value)} maxLength={80} />;
  const colorField = (
    <PanelField
      wide={wide}
      phone={swipe}
      title={t("cfg.color")}
      value={<span aria-label={color} className="inline-block h-[18px] w-[18px] translate-y-0.5 rounded-full ring-2 ring-white/15" style={{ background: color }} />}
      className="w-72"
    >
      {(close) => (
        <div className="space-y-3">
          <ColorPicker
            value={color}
            onChange={(c) => {
              setColor(c);
              setOwnColor(c.toLowerCase() !== TYPE_COLOR[type]);
            }}
          />
          {ownColor && (
            <button
              type="button"
              onClick={() => {
                setColor(TYPE_COLOR[type]);
                setOwnColor(false);
                close();
              }}
              className="h-9 w-full rounded-xl border border-line-strong text-[13px] text-ink-2 transition-colors hover:bg-white/5 hover:text-ink"
            >
              {t("acc.f.kindColor", { kind })}
            </button>
          )}
        </div>
      )}
    </PanelField>
  );
  const depField = type === "property" && (
    <NumberField
      wide={wide}
      title={wide ? t("acc.depreciation") : t("acc.depShort")}
      value={depreciation}
      onChange={(v) => setDepreciation(v.replace(/[^\d.,]/g, ""))}
      written={f.rate(depValue)}
      unit={wide ? t("plans.f.rateUnit") : "%"}
      quick={DEPRECIATION.map((v) => ({ label: `${v}%`, value: String(v), on: depValue === v }))}
    />
  );

  const extras: Extra[] = [
    { key: "note", label: t("form.x.note"), icon: <StickyNote strokeWidth={1.8} />, on: noting || !!notes.trim(), onToggle: () => setNoting((v) => !v) },
    ...(joined ? [{ key: "had", label: t("acc.had"), icon: <History strokeWidth={1.8} />, on: hadBefore, onToggle: () => setHadBefore((v) => !v) }] : []),
    ...(account ? [{ key: "closed", label: t("acc.archived"), icon: <Archive strokeWidth={1.8} />, on: archived, onToggle: () => setArchived((v) => !v) }] : []),
  ];
  const details = (
    <>
      <Detail wide={wide} show={noting} title={t("goals.f.notes")}>
        <Textarea value={notes} aria-label={t("goals.f.notes")} placeholder={t("form.notesPh")} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
      </Detail>
      <Detail wide={wide} show={joined && hadBefore} title={t("acc.had")}>
        <p className="text-[13px] leading-relaxed text-ink-3">{t("acc.hadHint")}</p>
      </Detail>
      <Detail wide={wide} show={archived && !account?.archived} title={t("acc.archived")}>
        <p className="text-[13px] leading-relaxed text-ink-3">{t("acc.closedHint")}</p>
      </Detail>
    </>
  );

  // ——— the other side: its balance at every check-in ———
  const recorded: Course = { values: history.values, done: null };
  const course: Course = changed ? { values: [...history.values.slice(0, -1), current], done: null } : recorded;
  const top = Math.max(1, ...course.values, ...recorded.values);
  const valueLabel = owe ? t("acc.hist.owed") : t("acc.hist.balance");
  const was = changed ? recorded : undefined;
  const checks = history.checks.map((i, k) => {
    const v = history.values[i];
    const before = k > 0 ? history.values[history.checks[k - 1]] : null;
    return [f.monthLong(addMonths(history.start ?? now, i)), f.money(v), before === null ? "—" : `${v - before > 0 ? "+" : ""}${f.money(round2(v - before))}`];
  });
  const simulation =
    history.start && history.values.length > 1
      ? {
          on: turned,
          onTurn: setTurned,
          ready: true,
          label: t("acc.hist.open"),
          icon: History,
          spark: <CourseSpark now={course} was={was} top={top} className="w-full" />,
          chart: (
            <CourseChart
              now={course}
              was={was}
              start={history.start}
              top={top}
              span={history.values.length - 1}
              dots={history.checks}
              ariaLabel={t("acc.hist.aria", { name: name.trim() || kind, from: f.monthLong(history.start), to: f.monthLong(now) })}
              rows={(i) => [
                { label: changed ? t("acc.hist.new") : valueLabel, value: f.amount(course.values[i] ?? 0), color: GOLD },
                ...(was ? [{ label: t("acc.hist.recorded"), value: f.amount(was.values[i] ?? 0), color: WAS_COLOR }] : []),
                ...(history.checks.includes(i) ? [] : [{ label: t("acc.hist.none"), value: "" }]),
              ]}
            />
          ),
          table: <DataTable headClass="bg-ticket" head={[t("acc.hist.date"), valueLabel, t("acc.hist.change")]} rows={checks} />,
          asTable: asTable === "table",
          onTable: (on: boolean) => setAsTable(on ? "table" : "chart"),
          legend: changed
            ? [
                { label: t("acc.hist.new"), color: GOLD, kind: "line" as const },
                { label: t("acc.hist.recorded"), color: WAS_COLOR, kind: "line" as const },
              ]
            : [],
          legendNote: changed ? undefined : t(owe ? "acc.hist.noteOwed" : "acc.hist.note"),
          changed,
          onReset: () => setBalance(last ? amountText(last.balance) : ""),
          sliders: [],
        }
      : undefined;
  // showing its details, whatever the reason (nothing to simulate yet): then it's on them, and doesn't turn over by
  // itself as soon as there is something
  if (turned && !simulation?.on) setTurned(false);

  const actions = { onSave: () => onSave(), onRemove: account ? remove : undefined, saving };
  return (
    <EntrySheet
      wide={wide}
      open={open}
      onClose={onClose}
      keepOpen={saving}
      title={account ? account.name : t("acc.add")}
      header={
        <CoinSwitch
          label={t("acc.side.label")}
          value={owe ? "owe" : "have"}
          onChange={(v) => {
            if ((v === "owe") !== owe) pick(v === "owe" ? "credit" : "savings");
          }}
          sides={[
            { value: "have", label: t("nw.assets"), icon: PiggyBank, color: GOOD },
            { value: "owe", label: t("nw.debts"), icon: CreditCard, color: TYPE_COLOR.credit },
          ]}
        />
      }
      actions={actions}
    >
      <div data-entry style={{ ["--entry-tint" as string]: color }}>
        <Picker swipe={swipe} strip={strip} {...picker} moreLabel={{ more: t("form.more"), all: t("acc.type") }} />
        <PathTicket
          wide={wide}
          name={kind}
          nameButton={swipe ? (n) => <AllPicksButton {...picker}>{n}</AllPicksButton> : undefined}
          amountLabel={owe ? t("acc.owed") : type === "property" ? t("acc.worth") : t("acc.balance")}
          amount={<AmountField aria-label={owe ? t("acc.owed") : t("acc.balance")} value={balance} onChange={setBalance} size={wide ? "4.75rem" : "3.25rem"} data-autofocus={account ? undefined : ""} />}
          notes={
            <>
              <Collapse show={typed !== null && (!last || changed)}>
                <p className="pt-2.5 text-xs text-ink-3">{t("acc.f.checksIn")}</p>
              </Collapse>
              {type === "property" && <p className="pt-2.5 text-xs leading-relaxed text-ink-3">{t("acc.depreciationHint")}</p>}
            </>
          }
          facts={
            <>
              {wide && nameField}
              {wide && bankField}
              {depField}
              {colorField}
            </>
          }
          words={
            wide ? undefined : (
              <>
                {nameField}
                {bankField}
              </>
            )
          }
          extras={extras}
          details={details}
          path={path}
          simulate={simulation}
          actions={<StubActions {...actions} />}
        />
        <datalist id="gelbien-institutions">
          {INSTITUTIONS.map((i) => (
            <option key={i} value={i} />
          ))}
        </datalist>
      </div>
    </EntrySheet>
  );
}
