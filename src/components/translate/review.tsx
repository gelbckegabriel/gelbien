"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { translateCategoryNames } from "@/lib/ai/client";
import { useActiveAi } from "@/lib/ai/config";
import { aiErrorReason } from "@/lib/ai/errors";
import { useDataset, useLatestDataset, useMutate, useSaving } from "@/lib/data/hooks";
import { paymentLook, writtenIn } from "@/lib/defaults";
import { useI18n } from "@/lib/i18n";
import { categoryRenames, clashes, isAsked, isChanged, isOurs, keepName, nameRows, offerName, paymentRenames, untranslated, withAi, type NameRow } from "@/lib/translate-names";
import type { Dataset, Locale, PaymentStyle } from "@/lib/types";
import { useUi, type TranslateView } from "@/lib/ui-store";
import { useMediaQuery } from "@/lib/use-media";
import { NameList } from "./list";
import { QuickReview } from "./quick";

/** The names being reviewed, and what can be done with them: the same for the quick question and the whole list */
export interface Review {
  rows: NameRow[];
  /** the language they're going to, and the one most of them are in */
  to: Locale;
  from: Locale | null;
  look: (row: NameRow) => PaymentStyle;
  change: (id: string, to: string) => void;
  /** they stay called what they're called */
  keep: (rows: NameRow[]) => void;
  /** back to their translation */
  offer: (rows: NameRow[]) => void;
  /** two that would end up the same */
  clash: NameRow[];
  /** how many change */
  count: number;
  /** none of our names was in another language when it opened: the ones the user created most likely aren't either */
  upToDate: boolean;
  /** `set`: they were all typed or kept by hand, so there's nothing to wait for. `filled`: how many it did. */
  ai: { status: "off" | "idle" | "running" | "failed" | "set"; error?: string; filled: number; retry: () => void };
  saving: boolean;
  canSave: boolean;
  save: () => void;
}

/**
 * Translating the names of the categories, subcategories and payment methods into the app's language. Ours have fixed
 * translations; the ones the user created go to the AI when one is set up, or are typed. Nothing changes until it's
 * said yes to, which renames them everywhere (expenses, limits, recurring expenses, commitments).
 *
 * `QuickReview` is what "Review" opens, in the message shown after the language changes; `NameList` is all of them, behind its "See all" and on the
 * Categories page. Both are of the same names, so what's typed in one is in the other.
 */
export function TranslateReview() {
  const { open, view, nonce } = useUi((s) => s.translate);
  const { data } = useDataset();
  if (!data || !nonce) return null;
  return <Reviewing key={nonce} ds={data} open={open} start={view} />;
}

function Reviewing({ ds, open, start }: { ds: Dataset; open: boolean; start: TranslateView }) {
  const close = useUi((s) => s.closeTranslate);
  const phone = useMediaQuery("(max-width: 639px)");
  const [view, setView] = useState(start);
  const review = useReview(ds, open, close);
  const leave = () => !review.saving && close();
  return (
    <>
      <QuickReview review={review} open={open && view === "quick"} phone={phone} onClose={leave} onSeeAll={() => setView("list")} />
      {/* phones: it's a page over the question, so its arrow goes back there */}
      <NameList review={review} open={open && view === "list"} phone={phone} onClose={() => (phone && start === "quick" && !review.saving ? setView("quick") : leave())} />
    </>
  );
}

/** Longer than this, it isn't coming */
const AI_LIMIT = 60_000;

interface AiState {
  status: "idle" | "running" | "failed";
  error?: string;
  filled: number;
}

function useReview(ds: Dataset, open: boolean, close: () => void): Review {
  const { t, locale } = useI18n();
  const settings = useActiveAi();
  const latest = useLatestDataset();
  const mutate = useMutate();
  const [saving, run] = useSaving();
  // as they were when it opened: saving renames them in `ds` right away, and the rows go by the names they had
  const [base] = useState(() => ({ from: writtenIn(ds.categories, locale), looks: new Map(ds.categories.map((c) => [c.name, c])), styles: ds.settings.paymentStyles }));
  const [rows, setRows] = useState(() => nameRows(ds.categories, ds.settings.paymentMethods, locale));
  // a translation that was taken when it opened (`settled`) isn't one that's left to do
  const [upToDate] = useState(() => !rows.some((r) => isOurs(r) && isChanged(r)));
  // it's asked as soon as this opens: said from the first moment, before anyone starts typing
  const [asks] = useState(() => !!settings && untranslated(rows).length > 0);
  const [ai, setAi] = useState<AiState>({ status: asks ? "running" : "idle", filled: 0 });
  const rowsNow = useRef(rows);
  useEffect(() => {
    rowsNow.current = rows;
  });
  const request = useRef<AbortController>(null);

  const askAi = async () => {
    const names = untranslated(rows);
    if (!settings || !names.length) return;
    const stop = new AbortController();
    request.current = stop;
    let late = false;
    const limit = window.setTimeout(() => {
      late = true;
      stop.abort();
    }, AI_LIMIT);
    setAi({ status: "running", filled: 0 });
    try {
      const answer = await translateCategoryNames(settings, names, locale, stop.signal);
      // it went on without it
      if (stop.signal.aborted) return;
      setRows((now) => withAi(now, answer));
      setAi({ status: "idle", filled: withAi(rowsNow.current, answer).filter((r) => r.by === "ai" && !r.edited && isAsked(r)).length });
    } catch (err) {
      if (late) setAi({ status: "failed", error: t("cfg.tr.aiSlow"), filled: 0 });
      else if (!stop.signal.aborted) setAi({ status: "failed", error: aiErrorReason(err, t), filled: 0 });
    } finally {
      window.clearTimeout(limit);
    }
  };
  const asked = useRef(false);
  useEffect(() => {
    if (!open) request.current?.abort();
    if (!open || asked.current) return;
    asked.current = true;
    void askAi();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, [open]);

  const clash = clashes(rows);
  const count = rows.filter(isChanged).length;
  // the AI is never waited for: what it hasn't filled in stays as it is
  const canSave = count > 0 && !clash.length && !saving;
  // the categories went through and the payment methods didn't: only those are left to try again
  const renamed = useRef(false);
  const save = async () => {
    const now = latest();
    if (!canSave || !now) return;
    request.current?.abort();
    const ok = await run(async () => {
      const categories = renamed.current ? null : categoryRenames(rows, now.categories);
      if (categories) await mutate.save(categories);
      renamed.current = true;
      // from the settings as they are by now: the new language was saved just before this opened
      const payments = paymentRenames(rows, (latest() ?? now).settings);
      if (payments) await mutate.save(payments);
    });
    if (!ok) return setAi((s) => (s.status === "running" ? { status: "idle", filled: 0 } : s));
    toast.success(t("cfg.tr.done"));
    close();
  };

  const replace = (some: NameRow[], by: (row: NameRow) => NameRow) => {
    const ids = new Set(some.map((r) => r.id));
    setRows((now) => now.map((r) => (ids.has(r.id) ? by(r) : r)));
  };
  return {
    rows,
    to: locale,
    from: base.from,
    look: (r) => (r.kind === "payment" ? paymentLook(r.from, base.styles) : (base.looks.get(r.category) ?? { icon: "Package", color: "#6b6a72" })),
    change: (id, to) => setRows((now) => now.map((r) => (r.id === id ? { ...r, to, edited: true } : r))),
    keep: (some) => replace(some, keepName),
    offer: (some) => replace(some, offerName),
    clash,
    count,
    upToDate,
    ai: { ...ai, status: !settings ? "off" : asks && !ai.filled && !untranslated(rows).length ? "set" : ai.status, retry: () => void askAi() },
    saving,
    canSave,
    save: () => void save(),
  };
}
