"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Download, ExternalLink, FileSpreadsheet, ListRestart, Loader2, RotateCcw, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { clearCachedData } from "@/components/shell/load-error";
import { useSyncText } from "@/components/shell/outbox-sync";
import { Button } from "@/components/ui/button";
import { RiseSection, Section } from "@/components/ui/card";
import { Collapse } from "@/components/ui/collapse";
import { ask } from "@/lib/ask";
import { toCsv } from "@/lib/csv";
import { useDataset, useMode, useMutate, useRefresh } from "@/lib/data/hooks";
import { clearDemo, resetDemo } from "@/lib/data/sources";
import { downloadFile } from "@/lib/files";
import { useI18n } from "@/lib/i18n";
import { importMoneySheet, mergeImport, type ImportResult } from "@/lib/import-xlsx";
import type { Dataset } from "@/lib/types";
import { todayISO } from "@/lib/utils";
import { datasetSchema } from "@/lib/validation";
import { ActionTile } from "./tile";

/** What this browser keeps of the app, in bytes */
function cachedBytes(): number {
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith("gelbien.")) total += (localStorage.getItem(k)?.length ?? 0) * 2;
    }
  } catch {
    /* ignore */
  }
  return total;
}

/** The sheet, copies out and in, and this browser's own copy. Without the data (it couldn't be loaded), only the last. */
export function YourData() {
  const { data } = useDataset();
  const { mode } = useMode();
  const { t } = useI18n();
  return (
    <Section title={t("prof.data.title")} note={t(mode === "demo" ? "prof.data.demoNote" : "prof.data.note")}>
      <RiseSection>{data ? <Copies ds={data} /> : <Grid><OfflineCopy /></Grid>}</RiseSection>
    </Section>
  );
}

/** All as tall as the tallest: a name that takes two lines doesn't leave its neighbours short */
const Grid = ({ children }: { children: React.ReactNode }) => <div className="grid auto-rows-fr grid-cols-2 gap-3 xl:grid-cols-3">{children}</div>;

function Copies({ ds }: { ds: Dataset }) {
  const sync = useSyncText();
  const { mode } = useMode();
  const { t, f, locale } = useI18n();
  const mutate = useMutate();
  const [pending, setPending] = useState<ImportResult | null>(null);
  // what was found, still there while it folds away
  const [found, setFound] = useState<ImportResult["stats"] | null>(null);
  const [busy, setBusy] = useState(false);
  const xlsxInput = useRef<HTMLInputElement>(null);
  const jsonInput = useRef<HTMLInputElement>(null);

  const readXlsx = async (file: File) => {
    setBusy(true);
    try {
      const { default: readExcelFile } = await import("read-excel-file/browser");
      const sheets = await readExcelFile(file);
      const result = importMoneySheet(sheets as never, locale);
      if (!result.stats.transactions && !result.stats.categories) throw new Error(t("prof.data.importNoTabs"));
      setPending(result);
      setFound(result.stats);
    } catch (err) {
      toast.error(t("prof.data.importFail", { error: (err as Error).message }));
    } finally {
      setBusy(false);
    }
  };

  const applyImport = (how: "replace" | "merge") => {
    if (!pending) return;
    const current: Omit<Dataset, "meta"> = { ...ds };
    const data =
      how === "replace"
        ? {
            ...pending.data,
            // The workbook has no accounts, goals, plans or money in — never wipe the ones set up in the app.
            accounts: ds.accounts,
            balances: ds.balances,
            goals: ds.goals,
            plans: ds.plans,
            moneyIn: ds.moneyIn,
            settings: { ...pending.data.settings, locale: ds.settings.locale, currency: ds.settings.currency, checkInDay: ds.settings.checkInDay, payday: ds.settings.payday, tourSeen: ds.settings.tourSeen },
          }
        : mergeImport(current, pending.data);
    const preview = pending;
    mutate.mutate({ op: "replaceAll", data }, { onFailure: () => setPending(preview) });
    setPending(null);
    toast.success(t("prof.data.importDone"));
  };

  const restore = async (file: File) => {
    try {
      const parsed = datasetSchema.parse(JSON.parse(await file.text()));
      if (!(await ask({ icon: RotateCcw, title: t("prof.data.restoreConfirm"), detail: file.name, body: t("prof.data.restoreBody"), action: t("prof.data.restoreDo") }))) return;
      mutate.mutate({ op: "replaceAll", data: parsed });
      toast.success(t("prof.data.importDone"));
    } catch (err) {
      toast.error(t("prof.data.importFail", { error: (err as Error).message.slice(0, 120) }));
    }
  };

  const stamp = todayISO();
  const backup = () => {
    const data: Omit<Dataset, "meta"> = {
      transactions: ds.transactions,
      categories: ds.categories,
      budgets: ds.budgets,
      incomes: ds.incomes,
      subscriptions: ds.subscriptions,
      accounts: ds.accounts,
      balances: ds.balances,
      goals: ds.goals,
      plans: ds.plans,
      moneyIn: ds.moneyIn,
      settings: ds.settings,
    };
    downloadFile(`gelbien-backup-${stamp}.json`, JSON.stringify(data, null, 2), "application/json");
  };

  return (
    <>
      <Grid>
        {mode === "google" && ds.meta.spreadsheetUrl && (
          <ActionTile
            green
            icon={FileSpreadsheet}
            title={t("prof.data.sheet")}
            note={sync.held || sync.failed ? sync.text : t("prof.data.syncedAt", { time: f.relative(ds.meta.syncedAt) })}
            held={!!sync.held}
            corner={ExternalLink}
            href={ds.meta.spreadsheetUrl}
          />
        )}
        <ActionTile icon={Download} title={t("prof.data.backup")} note={t("prof.data.backupNote")} onClick={backup} />
        <ActionTile
          icon={Download}
          title={t("prof.data.csv")}
          note={t("prof.data.csvNote")}
          onClick={() => downloadFile(`gelbien-expenses-${stamp}.csv`, toCsv(ds.transactions), "text/csv;charset=utf-8")}
        />
        <ActionTile icon={RotateCcw} title={t("prof.data.restore")} note={t("prof.data.restoreNote")} onClick={() => jsonInput.current?.click()} />
        <ActionTile icon={busy ? Loader2 : Upload} busy={busy} disabled={busy} title={t("prof.data.import")} note={t("prof.data.importNote")} onClick={() => xlsxInput.current?.click()} />
        <OfflineCopy />
        {mode === "demo" && <ResetDemo />}
      </Grid>
      <FileInput ref={jsonInput} accept="application/json,.json" onFile={restore} />
      <FileInput ref={xlsxInput} accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onFile={readXlsx} />

      {/* a workbook that's been read: how to bring it in */}
      <Collapse show={!!pending}>
        <div className="pt-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[18px] border border-gold/30 bg-gold-soft px-4 py-3.5">
            <p className="min-w-0 flex-[1_1_14rem] text-[13px] text-gold-bright">
              {found && t("prof.data.importFound", { tx: found.transactions, cats: found.categories, subs: found.subscriptions })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" onClick={() => applyImport("merge")}>
                {t("prof.data.importMerge")}
              </Button>
              <Button size="sm" variant="danger" onClick={() => applyImport("replace")}>
                {t("prof.data.importReplace")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setPending(null)}>
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        </div>
      </Collapse>
    </>
  );
}

/** A file picker with no look of its own, opened by a tile */
function FileInput({ onFile, ...props }: { onFile: (file: File) => Promise<void> } & React.ComponentProps<"input">) {
  return (
    <input
      type="file"
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0];
        // so the same file can be picked again
        e.target.value = "";
        if (file) void onFile(file);
      }}
      {...props}
    />
  );
}

function OfflineCopy() {
  const { t, f } = useI18n();
  const { mode } = useMode();
  const refresh = useRefresh();
  const [bytes, setBytes] = useState(cachedBytes);
  const inUnits = (n: number, unit: string, digits: number) => new Intl.NumberFormat(f.intl, { style: "unit", unit, maximumFractionDigits: digits }).format(n);
  const size = bytes > 1024 * 1024 ? inUnits(bytes / 1024 / 1024, "megabyte", 1) : inUnits(Math.max(1, bytes / 1024), "kilobyte", 0);
  return (
    <ActionTile
      icon={Trash2}
      title={t("prof.cache.clear")}
      note={t("prof.cache.size", { size })}
      onClick={() => {
        clearCachedData();
        if (mode === "google") refresh();
        setBytes(cachedBytes());
        toast.success(t("prof.cache.cleared"));
      }}
    />
  );
}

function ResetDemo() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  return (
    <ActionTile
      icon={ListRestart}
      title={t("prof.demo.reset")}
      note={t("prof.demo.resetNote")}
      onClick={() => {
        clearDemo();
        const fresh = resetDemo(locale);
        qc.setQueriesData({ queryKey: ["dataset", "demo"] }, () => fresh);
        toast.success(t("prof.demo.resetDone"));
      }}
    />
  );
}
