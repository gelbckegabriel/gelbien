"use client";

import { ChevronDown, Download, FileImage, FileSpreadsheet, FileText, Loader2, SearchX, Share, SlidersHorizontal } from "lucide-react";
import { useDeferredValue, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/entry/panel";
import { ICONS } from "@/components/icons";
import { Button, buttonClasses } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Collapse } from "@/components/ui/collapse";
import { Segmented } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/misc";
import { MonthGrid } from "@/components/ui/month-grid";
import { Sheet } from "@/components/ui/sheet";
import { moneyInRow, toCsv, type CsvRow } from "@/lib/csv";
import { useMode } from "@/lib/data/hooks";
import { countPicked, expenseList, listedMoneyIn, MONEY_IN, moneyInChoice, NOTHING_PICKED, togglePicked, type Picked } from "@/lib/expense-list";
import { MONEY_IN_LOOK } from "@/lib/defaults";
import { downloadFile } from "@/lib/files";
import { useI18n } from "@/lib/i18n";
import { buildStatement, type Period, type Statement } from "@/lib/statement";
import { pagePreviews, paperFor, svgPaths, ticketImage, type IconPaths, type Picture } from "@/lib/statement-draw";
import type { Dataset, MoneyIn, Transaction } from "@/lib/types";
import { useView } from "@/lib/ui-store";
import { useMediaQuery } from "@/lib/use-media";
import { addDays, addMonths, cn, currentMonth, lastDayOf, monthOf, newestFirst, normalize, todayISO } from "@/lib/utils";
import { PickFilters, SearchBox } from "./filters";

/** What the page shows as it's opened: the export starts from the same. */
export interface ExportStart {
  /** the first and last one, null for all time */
  months: [string, string] | null;
  picked: Picked;
  query: string;
  byAmount: boolean;
}

/** The download button beside the total: opens the export. */
export function ExportButton({ ds, start }: { ds: Dataset; start: ExportStart }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  // a fresh one each time, from what the page shows by then
  const [nonce, setNonce] = useState(0);
  return (
    <>
      <button
        type="button"
        disabled={ds.transactions.length === 0 && ds.moneyIn.length === 0}
        aria-label={t("exp.export")}
        title={t("exp.export")}
        aria-haspopup="dialog"
        onClick={() => {
          setNonce((n) => n + 1);
          setOpen(true);
        }}
        className={buttonClasses("ghost", "icon", "-mr-2.5 text-ink-3 disabled:opacity-50")}
      >
        <Download className="h-[18px] w-[18px]" />
      </button>
      {nonce > 0 && <ExportSheet key={nonce} ds={ds} start={start} open={open} onOpenChange={setOpen} />}
    </>
  );
}

const FORMATS = ["image", "pdf", "csv"] as const;
type Format = (typeof FORMATS)[number];
const FORMAT_ICONS = { image: FileImage, pdf: FileText, csv: FileSpreadsheet };

/** The period as it's chosen: each way keeps its own, so going from one to another loses nothing. */
interface Span {
  by: "months" | "dates" | "all";
  months: [string, string];
  dates: [string, string];
}

function periodOf({ by, months, dates }: Span): Period {
  if (by === "all") return {};
  return by === "months" ? { from: `${months[0]}-01`, to: lastDayOf(months[1]) } : { from: dates[0], to: dates[1] };
}

function fileName({ by, months, dates }: Span): string {
  const [a, b] = by === "months" ? months : dates;
  return `gelbien-${by === "all" ? "all" : a === b ? a : `${a}-to-${b}`}`;
}

/** What to save, worked out again whenever something changes. */
interface Job {
  format: Format;
  name: string;
  /** the spreadsheet's */
  rows: CsvRow[];
  statement: Statement;
}

function ExportSheet({ ds, start, open, onOpenChange }: { ds: Dataset; start: ExportStart; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t, f } = useI18n();
  const { session } = useMode();
  const touch = useMediaQuery("(pointer: coarse)");
  const [format, setFormat] = useView("expenses.export", "image", FORMATS);
  const [span, setSpan] = useState<Span>(() => {
    const [a, b] = start.months ?? [currentMonth(), currentMonth()];
    const today = todayISO();
    // up to today, when that's in it
    return { by: start.months ? "months" : "all", months: [a, b], dates: [`${a}-01`, monthOf(today) >= a && monthOf(today) <= b ? today : lastDayOf(b)] };
  });
  const [picked, setPicked] = useState(start.picked);
  const [query, setQuery] = useState(start.query);
  const q = useDeferredValue(query);

  const looks = useMemo(() => new Map(ds.categories.map((c) => [c.name, c])), [ds.categories]);
  const list = useMemo(() => expenseList(ds.transactions, { month: null, ...periodOf(span), q: normalize(q), ...picked }), [ds.transactions, span, q, picked]);
  const came = useMemo(() => moneyInChoice(ds.moneyIn, { month: null, ...periodOf(span), q: normalize(q), ...picked }, (m) => t(`in.kind.${m.kind}`)), [ds.moneyIn, span, q, picked, t]);
  const name = session?.user?.name ?? "";
  const job = useMemo((): Job | null => {
    const period = periodOf(span);
    const kind = (m: MoneyIn) => t(`in.kind.${m.kind}`);
    const by = start.byAmount ? (a: { amount: number }, b: { amount: number }) => b.amount - a.amount : undefined;
    const rows = [...list.rows].sort(by ?? newestFirst);
    const ins = listedMoneyIn(ds.moneyIn, { month: null, ...period, q: normalize(q), ...picked }, kind).sort(by ?? ((a, b) => b.date.localeCompare(a.date)));
    const asked = picked.categories.includes(MONEY_IN);
    if (rows.length === 0 && !(asked && ins.length > 0)) return null;
    // the spreadsheet is only what was spent, or its column couldn't be added up, unless money in is asked for
    const cells: CsvRow[] = asked ? [...rows, ...ins.map((m) => moneyInRow(m, t("in.row"), kind(m)))].sort(by ?? ((a, b) => b.date.localeCompare(a.date))) : rows;
    return { format, name: fileName(span), rows: cells, statement: buildStatement({ rows, ins, period, picked, query: q, looks, name, today: todayISO(), t, f }) };
  }, [list.rows, span, picked, q, format, ds.moneyIn, looks, name, start.byAmount, t, f]);

  const icons = useRef<HTMLDivElement>(null);
  const { result, failed } = useResult(open ? job : null, icons, { currency: ds.settings.currency, language: f.intl });
  const ready = !!result?.file && result.job === job;
  const files = result?.file && ready ? [result.file] : [];
  const canShare = files.length > 0 && typeof navigator.canShare === "function" && navigator.canShare({ files });
  const share = () =>
    navigator.share({ files }).catch((e: Error) => {
      // closed without choosing anything
      if (e.name !== "AbortError") toast.error(t("st.failed"));
    });
  // phones save from the share menu (a picture to Photos, a PDF to Files); computers download
  const first = touch && (canShare || !ready);

  const filtered = countPicked(picked) > 0 || query !== "";
  const clear = () => {
    setPicked(NOTHING_PICKED);
    setQuery("");
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("exp.export")}
      className="sm:max-w-[58rem]"
      footer={
        <div className={cn("flex flex-wrap items-center gap-2", first && "flex-row-reverse")}>
          {/* phones: a line of its own over the buttons, as the preview is far down while the filters are open */}
          <p className="min-w-0 truncate text-ink-3 max-sm:min-h-5 max-sm:basis-full max-sm:text-center max-sm:text-[13px] sm:flex-1 sm:text-sm">
            {job && (
              <>
                <span className="font-semibold text-ink">{job.statement.total.amount}</span> · {job.statement.total.note}
              </>
            )}
          </p>
          {(canShare || first) && (
            <Button variant={first ? "primary" : "secondary"} onClick={share} disabled={!canShare} className={cn(first && "flex-1")}>
              {first && job && !ready && !failed ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share className="h-4 w-4" />} {t("st.share")}
            </Button>
          )}
          <Button variant={first ? "secondary" : "primary"} onClick={() => files.forEach((file) => downloadFile(file.name, file, file.type))} disabled={!ready} className={cn("max-sm:flex-1", first && "sm:flex-none")}>
            {!first && job && !ready && !failed ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} {t("st.download")}
          </Button>
        </div>
      }
    >
      <div className="grid gap-6 pb-1 min-[860px]:grid-cols-[19.5rem_minmax(0,1fr)] min-[860px]:gap-8">
        <div className="min-w-0 space-y-5">
          <FormatPicker value={format} onChange={setFormat} />
          <PeriodPicker value={span} onChange={setSpan} transactions={ds.transactions} />
          <Filters count={countPicked(picked)} onClear={filtered ? clear : undefined}>
            <SearchBox value={query} onChange={setQuery} />
            <PickFilters
              big={touch}
              picked={picked}
              onToggle={(filter, value) => setPicked((p) => togglePicked(p, filter, value))}
              categories={list.categories}
              moneyIn={came}
              subcategories={list.subcategories}
              payments={list.payments}
              looks={looks}
              paymentStyles={ds.settings.paymentStyles}
            />
          </Filters>
        </div>
        <section aria-label={t("exp.ex.preview")} aria-busy={!!job && !ready} className="min-w-0 self-start min-[860px]:sticky min-[860px]:top-0">
          {!job ? (
            <div className="grid min-h-64 place-items-center rounded-2xl border border-dashed border-line-strong px-6 py-12 text-center min-[860px]:h-[min(calc(90dvh-10.5rem),46rem)]">
              <div>
                <SearchX className="mx-auto h-6 w-6 text-ink-3" />
                <p className="mt-3 text-sm font-medium text-ink">{t("exp.ex.none")}</p>
                <p className="mt-1 text-[13px] text-ink-3">{t("exp.ex.noneHint")}</p>
              </div>
            </div>
          ) : failed ? (
            <p className="py-16 text-center text-sm text-ink-2">{t("st.failed")}</p>
          ) : format === "csv" ? (
            <TablePreview rows={job.rows} />
          ) : (
            <PicturePreview result={result?.job.format === format ? result : null} stale={!result || result.job !== job} title={`${job.statement.title}, ${job.statement.period}`} />
          )}
        </section>
      </div>
      {/* the app's icons, to draw them on the statement */}
      <div ref={icons} hidden>
        {[...new Set(["Package", ...Object.values(MONEY_IN_LOOK).map((l) => l.icon), ...ds.categories.map((c) => c.icon)])].map((icon) => {
          const Icon = ICONS[icon] ?? ICONS.Package;
          return (
            <span key={icon} data-icon={icon}>
              <Icon />
            </span>
          );
        })}
      </div>
    </Sheet>
  );
}

function Title({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-2 flex min-h-5 items-center justify-between text-[13px] font-medium text-ink-2">
      {children}
      {action}
    </div>
  );
}

function FormatPicker({ value, onChange }: { value: Format; onChange: (format: Format) => void }) {
  const { t } = useI18n();
  return (
    <div>
      <Title>{t("exp.ex.format")}</Title>
      <div role="radiogroup" aria-label={t("exp.ex.format")} className="grid grid-cols-3 gap-2">
        {FORMATS.map((x) => {
          const Icon = FORMAT_ICONS[x];
          const on = x === value;
          return (
            <button
              key={x}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(x)}
              className={cn(
                "flex min-w-0 flex-col items-center gap-2 rounded-xl border px-1 py-3 text-[13px] font-medium outline-none transition-[color,background-color,border-color,scale] duration-200 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-gold/60",
                on ? "border-gold/60 bg-gold-soft text-gold-bright" : "border-line text-ink-2 hover:border-line-strong hover:text-ink",
              )}
            >
              <Icon className="h-5 w-5" strokeWidth={1.8} />
              <span className="max-w-full truncate">{t(`exp.ex.${x}`)}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-ink-3">{t(`exp.ex.${value}Hint`)}</p>
    </div>
  );
}

function PeriodPicker({ value, onChange, transactions }: { value: Span; onChange: (span: Span) => void; transactions: Transaction[] }) {
  const { t, f } = useI18n();
  const now = currentMonth();
  const today = todayISO();
  const withData = useMemo(() => new Set(transactions.map((tx) => monthOf(tx.date))), [transactions]);
  const months = (a: string, b: string) => onChange({ ...value, by: "months", months: a <= b ? [a, b] : [b, b] });
  const dates = (a: string, b: string) => onChange({ ...value, by: "dates", dates: a <= b ? [a, b] : [b, b] });
  const quick: { label: string; on: boolean; pick: () => void }[] =
    value.by === "months"
      ? (
          [
            [t("month.thisMonth"), now, now],
            [t("exp.ex.lastMonth"), addMonths(now, -1), addMonths(now, -1)],
            [t("exp.ex.last3"), addMonths(now, -2), now],
            [t("exp.ex.thisYear"), `${now.slice(0, 4)}-01`, `${now.slice(0, 4)}-12`],
          ] as const
        ).map(([label, a, b]) => ({ label, on: value.months[0] === a && value.months[1] === b, pick: () => months(a, b) }))
      : (
          [
            [t("exp.ex.last7"), addDays(today, -6), today],
            [t("exp.ex.last30"), addDays(today, -29), today],
          ] as const
        ).map(([label, a, b]) => ({ label, on: value.dates[0] === a && value.dates[1] === b, pick: () => dates(a, b) }));

  return (
    <div>
      <Title>{t("exp.ex.period")}</Title>
      <Segmented
        value={value.by}
        onChange={(by) => onChange({ ...value, by })}
        options={[
          { value: "months", label: t("exp.ex.months") },
          { value: "dates", label: t("exp.ex.dates") },
          { value: "all", label: t("exp.allTime") },
        ]}
      />
      <Collapse show={value.by !== "all"}>
        <div className="pt-2.5">
          {/* picking an end past the other one brings that along */}
          <div className="grid grid-cols-2 rounded-xl border border-line-strong">
            {value.by === "dates" ? (
              <>
                <Cell title={t("exp.ex.from")} value={f.date(value.dates[0])}>
                  {(close) => <Calendar value={value.dates[0]} onPick={(d) => (dates(d, d > value.dates[1] ? d : value.dates[1]), close())} />}
                </Cell>
                <Cell title={t("exp.ex.to")} value={f.date(value.dates[1])} end>
                  {(close) => <Calendar value={value.dates[1]} onPick={(d) => (dates(d < value.dates[0] ? d : value.dates[0], d), close())} />}
                </Cell>
              </>
            ) : (
              <>
                <Cell title={t("exp.ex.from")} value={f.monthYear(value.months[0])}>
                  {(close) => <Months value={value.months[0]} marked={withData} onPick={(m) => (months(m, m > value.months[1] ? m : value.months[1]), close())} />}
                </Cell>
                <Cell title={t("exp.ex.to")} value={f.monthYear(value.months[1])} end>
                  {(close) => <Months value={value.months[1]} marked={withData} onPick={(m) => (months(m < value.months[0] ? m : value.months[0], m), close())} />}
                </Cell>
              </>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {quick.map((x) => (
              <button
                key={x.label}
                type="button"
                aria-pressed={x.on}
                onClick={x.pick}
                className={cn(
                  "h-8 rounded-full border px-3 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-gold/60",
                  x.on ? "border-gold/60 bg-gold-soft text-gold-bright" : "border-line-strong text-ink-2 hover:border-white/30 hover:text-ink",
                )}
              >
                {x.label}
              </button>
            ))}
          </div>
        </div>
      </Collapse>
    </div>
  );
}

function Months({ value, marked, onPick }: { value: string; marked: Set<string>; onPick: (month: string) => void }) {
  const [year, setYear] = useState(() => Number(value.slice(0, 4)));
  return <MonthGrid year={year} onYear={setYear} value={value} marked={marked} onPick={onPick} />;
}

/** One end of the period, and what it's picked from */
function Cell({ title, value, end, children }: { title: string; value: string; end?: boolean; children: (close: () => void) => React.ReactNode }) {
  const phone = useMediaQuery("(max-width: 639px)");
  const [open, setOpen] = useState(false);
  return (
    <Panel
      phone={phone}
      open={open}
      onOpenChange={setOpen}
      title={title}
      align={end ? "end" : "start"}
      className="w-[19rem]"
      trigger={
        <button
          type="button"
          className={cn("group/cell flex min-w-0 items-center gap-2 px-3.5 py-2.5 text-left outline-none transition-colors hover:bg-white/[0.035] focus-visible:ring-2 focus-visible:ring-gold/60", end ? "rounded-r-xl border-l border-line-strong" : "rounded-l-xl")}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-ink-3">{title}</span>
            <span className="mt-0.5 block truncate text-[15px] font-medium tracking-tight text-ink">{value}</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-ink-3/70 transition-colors group-hover/cell:text-ink-2" />
        </button>
      }
    >
      {children(() => setOpen(false))}
    </Panel>
  );
}

/** The page's filters, to narrow the export without changing the page. On phones they open when asked for. */
function Filters({ count, onClear, children }: { count: number; onClear?: () => void; children: React.ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(() => window.matchMedia("(min-width: 860px)").matches);
  return (
    <div>
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="-ml-2 flex h-9 items-center gap-2 rounded-lg px-2 text-[13px] font-medium text-ink-2 outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60"
        >
          <SlidersHorizontal className="h-4 w-4 text-ink-3" />
          {t("exp.filters")}
          {count > 0 && <span className="text-gold-bright">· {count}</span>}
          <ChevronDown className={cn("h-4 w-4 text-ink-3 transition-transform duration-200", open && "rotate-180")} />
        </button>
        {onClear && (
          <button type="button" onClick={onClear} aria-label={t("exp.clearFilters")} className="-mr-2 h-9 rounded-lg px-2 text-[13px] font-medium text-gold-bright outline-none hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-gold/60">
            {t("common.clear")}
          </button>
        )}
      </div>
      {/* the rows reach a little past the column, and nothing outside this box is seen */}
      <Collapse show={open} className="-mx-3">
        <div className="space-y-5 px-3 pb-1 pt-2">{children}</div>
      </Collapse>
    </div>
  );
}

// ——— the preview, and the file ———

const MOST_PAGES = 3;
const MOST_ROWS = 8;

interface Result {
  job: Job;
  pictures: (Picture & { url: string })[];
  /** in the whole file */
  pages: number;
  /** ready to save; it comes a little after the pictures */
  file: File | null;
}

/** Draws the job to look at, then makes its file. Stays a step behind the choices, so going through them is quick. */
function useResult(job: Job | null, icons: React.RefObject<HTMLDivElement | null>, { currency, language }: { currency: string; language: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [failed, setFailed] = useState<Job | null>(null);
  const started = useRef(false);

  const make = useEffectEvent(async (j: Job, gone: () => boolean) => {
    const save = (parts: BlobPart[], ext: string, type: string) => new File(parts, `${j.name}.${ext}`, { type });
    const show = (made: Omit<Result, "job">) => !gone() && setResult({ job: j, ...made });
    if (j.format === "csv") return show({ pictures: [], pages: 0, file: save([toCsv(j.rows)], "csv", "text/csv") });

    const paths: IconPaths = new Map([...icons.current!.children].map((el) => [(el as HTMLElement).dataset.icon!, svgPaths(el.querySelector("svg")!)]));
    const family = getComputedStyle(document.body).fontFamily;
    // a canvas doesn't wait for a font that hasn't been used in this weight yet
    await Promise.all([400, 500, 600].map((w) => document.fonts.load(`${w} 16px ${family}`)));
    const withUrl = (p: Picture) => ({ ...p, url: URL.createObjectURL(p.blob) });
    if (j.format === "image") {
      const picture = await ticketImage(j.statement, paths, family);
      if (gone()) return;
      return show({ pictures: [withUrl(picture)], pages: 1, file: save([picture.blob], "png", "image/png") });
    }
    const paper = paperFor(currency);
    const { pictures, pages } = await pagePreviews(j.statement, paths, paper, family, MOST_PAGES);
    if (gone()) return;
    const shown = { pictures: pictures.map(withUrl), pages };
    show({ ...shown, file: null });
    const { statementPdf } = await import("@/lib/statement-pdf");
    const pdf = await statementPdf(j.statement, paths, paper, { family, language });
    show({ ...shown, file: save([pdf], "pdf", "application/pdf") });
  });

  useEffect(() => {
    if (!job) return;
    let gone = false;
    // the first once the popup has finished arriving, so drawing doesn't make it stutter
    const id = window.setTimeout(
      () => {
        started.current = true;
        make(job, () => gone).catch((e) => {
          console.error(e);
          if (!gone) setFailed(job);
        });
      },
      started.current ? 180 : 500,
    );
    return () => {
      gone = true;
      window.clearTimeout(id);
    };
  }, [job]);

  // each set of pictures is let go once another one shows (or the popup closes)
  const pictures = result?.pictures;
  useEffect(() => () => pictures?.forEach((p) => URL.revokeObjectURL(p.url)), [pictures]);

  return { result, failed: !!job && failed === job };
}

function PicturePreview({ result, stale, title }: { result: Result | null; stale: boolean; title: string }) {
  const { t } = useI18n();
  if (!result) return <Skeleton className="h-[26rem] rounded-2xl min-[860px]:h-[min(calc(90dvh-10.5rem),46rem)]" />;
  const image = result.job.format === "image";
  const more = result.pages - result.pictures.length;
  return (
    <div className={cn("scrollbar-none rounded-2xl border border-line bg-black/40 transition-opacity duration-200 min-[860px]:h-[min(calc(90dvh-10.5rem),46rem)] min-[860px]:overflow-y-auto", image ? "p-3 sm:p-5" : "space-y-4 p-3 sm:p-5", stale && "opacity-50")}>
      {result.pictures.map((p, i) => (
        // the next version takes its place in the same element, rather than fading in again
        // eslint-disable-next-line @next/next/no-img-element -- drawn here, nothing to optimize
        <img
          key={`${result.job.format} ${i}`}
          src={p.url}
          width={p.width}
          height={p.height}
          alt={`${title}${result.pages > 1 ? ` (${i + 1}/${result.pages})` : ""}`}
          className={cn("animate-fade-in", image ? "mx-auto h-auto w-full max-w-[23rem] rounded-xl min-[860px]:h-full min-[860px]:w-auto min-[860px]:max-w-full min-[860px]:object-contain" : "h-auto w-full rounded-md")}
        />
      ))}
      {more > 0 && <p className="py-1 text-center text-[13px] text-ink-3">{more === 1 ? t("exp.ex.onePage") : t("exp.ex.morePages", { n: more })}</p>}
    </div>
  );
}

/** The first rows of the spreadsheet */
function TablePreview({ rows }: { rows: CsvRow[] }) {
  const { t } = useI18n();
  const more = rows.length - MOST_ROWS;
  return (
    <div className="overflow-hidden rounded-2xl border border-line">
      <table className="w-full table-fixed text-left text-[13px]">
        <thead className="bg-white/[0.03] text-xs text-ink-3">
          <tr className="[&>th]:px-3 [&>th]:py-2.5 [&>th]:font-normal">
            <th className="w-[6.25rem]">{t("exp.col.date")}</th>
            <th>{t("exp.col.description")}</th>
            <th className="max-sm:hidden">{t("exp.col.category")}</th>
            <th className="w-[5.75rem] text-right">{t("exp.col.amount")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, MOST_ROWS).map((r) => (
            <tr key={r.id} className="border-t border-line [&>td]:truncate [&>td]:px-3 [&>td]:py-2.5">
              <td className="tabular-nums text-ink-3">{r.date}</td>
              <td className="text-ink">{r.description || r.merchant}</td>
              <td className="text-ink-2 max-sm:hidden">{r.category}</td>
              <td className="text-right tabular-nums text-ink">{r.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {more > 0 && <p className="border-t border-line px-3 py-2.5 text-[13px] text-ink-3">{more === 1 ? t("exp.ex.oneRow") : t("exp.ex.moreRows", { n: more })}</p>}
    </div>
  );
}
