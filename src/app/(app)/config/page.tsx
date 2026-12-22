"use client";

import { Languages, Plus } from "lucide-react";
import { Suspense, useMemo, useState } from "react";
import { toast } from "sonner";
import { CategoryRow, PanelBody, PanelHead, type Uses } from "@/components/categories/category-panel";
import { DragList, LIFTED } from "@/components/categories/drag-list";
import { fromPaymentDrafts, subNames, toDraft, toPaymentDrafts, type Draft, type PaymentDraft } from "@/components/categories/draft";
import { PaymentCards } from "@/components/categories/payment-cards";
import { PageGate } from "@/components/shell/page-gate";
import { TranslateCategoriesDialog } from "@/components/translate-categories";
import { Button } from "@/components/ui/button";
import { PageHeader, Section } from "@/components/ui/card";
import { Collapse } from "@/components/ui/collapse";
import { SaveBar } from "@/components/ui/save-bar";
import { useDataset, useMutate } from "@/lib/data/hooks";
import { CATEGORY_COLORS } from "@/lib/defaults";
import { useI18n } from "@/lib/i18n";
import type { Category, Dataset, PaymentStyle } from "@/lib/types";
import { stashDraft, useStashedDraft, useUnsavedChanges } from "@/lib/unsaved";
import { useLinkParams } from "@/lib/use-link-params";
import { useMediaQuery } from "@/lib/use-media";
import { cn, normalize, uid } from "@/lib/utils";

// order-insensitive, so a re-keyed map (after a translation) doesn't read as an unsaved change
const stylesKey = (st: Record<string, PaymentStyle>) => JSON.stringify(Object.keys(st).sort().map((k) => [k, st[k].icon, st[k].color]));

export default function ConfigPage() {
  return (
    <PageGate>
      <Suspense>
        <Config />
      </Suspense>
    </PageGate>
  );
}

function Config() {
  const ds = useDataset().data as Dataset;
  const version = `${JSON.stringify(ds.categories)}|${ds.settings.paymentMethods.join("|")}|${JSON.stringify(ds.settings.paymentStyles)}`;
  // /config?translate=1 (offered after a language change) opens the review straight away
  const [translate, setTranslate] = useState({ open: false, nonce: 0 });
  // the category that was open, by name: saving re-mounts the editor, which opens on it again
  const [open, setOpen] = useState<string | null>(null);
  const openTranslate = () => setTranslate((s) => ({ open: true, nonce: s.nonce + 1 }));
  useLinkParams((params) => {
    if (params.get("translate") === "1") openTranslate();
  });
  return (
    <>
      <ConfigEditor key={version} ds={ds} onTranslate={openTranslate} startOpen={open} onSaved={setOpen} />
      {/* outside the editor, which re-mounts as soon as the translated names are applied */}
      <TranslateCategoriesDialog key={translate.nonce} ds={ds} open={translate.open} onClose={() => setTranslate((s) => ({ ...s, open: false }))} />
    </>
  );
}

function ConfigEditor({ ds, onTranslate, startOpen, onSaved }: { ds: Dataset; onTranslate: () => void; startOpen: string | null; onSaved: (open: string | null) => void }) {
  const { t } = useI18n();
  const mutate = useMutate();
  const initialCats = useMemo(() => toDraft(ds.categories), [ds.categories]);
  const [cats, setCats] = useStashedDraft<Draft[]>("config:categories", () => initialCats);
  const initialPayments = useMemo(() => toPaymentDrafts(ds.settings), [ds.settings]);
  const [payments, setPayments] = useStashedDraft<PaymentDraft[]>("config:payments", () => initialPayments);
  const paymentsOut = fromPaymentDrafts(payments);
  const paymentsDirty =
    paymentsOut.paymentMethods.join("|") !== ds.settings.paymentMethods.join("|") || stylesKey(paymentsOut.paymentStyles) !== stylesKey(ds.settings.paymentStyles);
  // computers: the list on the left and the category picked on the right, always one. Phones: it opens in place, if any
  const wide = useMediaQuery("(min-width: 1024px)");
  const roomy = useMediaQuery("(min-width: 1280px)");
  const [open, setOpen] = useState<string | null>(() => cats.find((c) => startOpen && c.name === startOpen)?.key ?? null);
  // just added: its name is ready to be typed over
  const [fresh, setFresh] = useState<string | null>(null);
  const shown = cats.find((c) => c.key === open) ?? (wide ? cats[0] : undefined);

  const [uses, paymentUses] = useMemo(() => {
    const byCategory: Uses = new Map();
    const byPayment: Uses = new Map();
    const count = (m: Uses, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
    for (const tx of ds.transactions) {
      count(byCategory, tx.category);
      if (tx.subcategory) count(byCategory, `${tx.category}\n${tx.subcategory}`);
      if (tx.payment) count(byPayment, tx.payment);
    }
    return [byCategory, byPayment];
  }, [ds.transactions]);

  const strip = (list: Draft[]) => list.map((c) => ({ name: c.name.trim(), color: c.color, icon: c.icon, subcategories: subNames(c), archived: c.archived }));
  const dirty = JSON.stringify(strip(cats)) !== JSON.stringify(strip(initialCats)) || paymentsDirty;
  const duplicate = (name: string, key: string) => cats.some((c) => c.key !== key && normalize(c.name) === normalize(name));

  const update = (key: string, patch: Partial<Draft>) => setCats((list) => list.map((c) => (c.key === key ? { ...c, ...patch } : c)));

  const addCategory = () => {
    const used = new Set(cats.map((c) => c.color));
    const color = CATEGORY_COLORS.find((c) => !used.has(c)) ?? CATEGORY_COLORS[cats.length % CATEGORY_COLORS.length];
    const draft: Draft = { key: uid("c"), original: null, name: t("cfg.newCategory"), color, icon: "Sparkles", order: cats.length, subs: [], archived: false };
    setCats((list) => [...list, draft]);
    setOpen(draft.key);
    setFresh(draft.key);
  };

  const remove = (c: Draft) => {
    const n = c.original ? uses.get(c.original) ?? 0 : 0;
    if (n > 0) {
      update(c.key, { archived: true });
      toast(t("cfg.inUse", { count: n }));
    } else {
      const i = cats.indexOf(c);
      setCats((list) => list.filter((x) => x.key !== c.key));
      // beside the list, the one that takes its place
      setOpen(wide ? (cats[i + 1] ?? cats[i - 1])?.key ?? null : null);
    }
  };

  const save = () => {
    const clean = cats.map((c) => ({ ...c, name: c.name.trim() })).filter((c) => c.name);
    const names = clean.map((c) => normalize(c.name));
    const paymentNames = paymentsOut.paymentMethods.map(normalize);
    // two subcategories of one category can't share a name either
    const subClash = clean.some((c) => {
      const subs = subNames(c).map(normalize);
      return new Set(subs).size !== subs.length;
    });
    if (new Set(names).size !== names.length || new Set(paymentNames).size !== paymentNames.length || subClash) {
      toast.error(t("cfg.duplicate"));
      return false;
    }
    const renames = clean.filter((c) => c.original && c.original !== c.name).map((c) => ({ from: c.original!, to: c.name }));
    // keyed by the category's name before this save, as the expenses still have it
    const subRenames = clean.flatMap((c) =>
      c.original ? c.subs.filter((sub) => sub.original && sub.name.trim() && sub.original !== sub.name.trim()).map((sub) => ({ category: c.original!, from: sub.original!, to: sub.name.trim() })) : [],
    );
    const categories: Category[] = clean.map((c, i) => ({ name: c.name, color: c.color, icon: c.icon, order: i, subcategories: subNames(c), archived: c.archived }));
    onSaved(open ? cats.find((c) => c.key === open)?.name.trim() ?? null : null);
    const onFailure = () => {
      stashDraft("config:categories", cats);
      stashDraft("config:payments", payments);
    };
    mutate.mutate({ op: "saveCategories", categories, renames, subRenames }, { onFailure });
    if (paymentsDirty) {
      const { paymentRenames, ...settings } = paymentsOut;
      mutate.mutate({ op: "saveSettings", settings: { ...ds.settings, ...settings }, paymentRenames }, { onFailure });
    }
    toast.success(t("cfg.saved"));
  };
  useUnsavedChanges(dirty, {
    save,
    discard: () => {
      setCats(initialCats);
      setPayments(initialPayments);
    },
  });

  const row = (c: Draft, grip: React.ReactNode, held: boolean) => (
    <CategoryRow
      c={c}
      uses={uses}
      grip={grip}
      held={held}
      picked={shown?.key === c.key}
      inPlace={!wide}
      taken={duplicate(c.name, c.key)}
      fresh={fresh === c.key}
      onPick={() => {
        setOpen(!wide && open === c.key ? null : c.key);
        setFresh(null);
      }}
      onRename={(name) => update(c.key, { name })}
    />
  );

  return (
    <div>
      <PageHeader
        title={t("cfg.title")}
        subtitle={t("cfg.subtitle")}
        action={
          <>
            {/* works on the saved categories, so pending edits must be saved first */}
            <Button variant="outline" size="sm" onClick={onTranslate} disabled={dirty} title={dirty ? t("cfg.translateDirty") : undefined}>
              <Languages className="h-4 w-4" /> {t("cfg.translate")}
            </Button>
            <Button variant="primary" size="sm" onClick={addCategory}>
              <Plus className="h-4 w-4" /> {t("cfg.addCategory")}
            </Button>
          </>
        }
      />
      <div>
        <Section title={t("cfg.yours")} note={t("cfg.yours.note")} keepNote>
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)]">
            {/* open in place, one is too tall to take another past it: it closes for that */}
            <DragList items={cats} onChange={setCats} nameOf={(c) => c.name} onLift={() => !wide && setOpen(null)} itemClassName="pb-2">
              {(c, grip, held) => {
                const on = shown?.key === c.key;
                return (
                  <div
                    className={cn("rounded-2xl border transition-[background-color,border-color] duration-200", on && !wide ? "bg-ticket" : "bg-surface", held ? LIFTED : !on && "border-line hover:border-line-strong")}
                    style={on && !held ? { borderColor: `${c.color}99`, ...(wide && { background: `color-mix(in srgb, ${c.color} 15%, #131316)` }) } : held ? { borderColor: "transparent" } : undefined}
                  >
                    {row(c, grip, held)}
                    {!wide && (
                      <Collapse show={on}>
                        <PanelBody c={c} uses={uses} withLook onChange={(patch) => update(c.key, patch)} onRemove={() => remove(c)} />
                      </Collapse>
                    )}
                  </div>
                );
              }}
            </DragList>
            {wide && shown && (
              // its own state (a name being typed) goes with the category
              <div key={shown.key} className="sticky top-24 rounded-[20px] border-t-[3px] bg-ticket shadow-[0_18px_40px_#0006]" style={{ borderColor: shown.color }}>
                <PanelHead c={shown} uses={uses} taken={duplicate(shown.name, shown.key)} fresh={fresh === shown.key} withLook={roomy} onChange={(patch) => update(shown.key, patch)} />
                <PanelBody c={shown} uses={uses} withLook={!roomy} onChange={(patch) => update(shown.key, patch)} onRemove={() => remove(shown)} />
              </div>
            )}
          </div>
        </Section>
        <Section title={t("cfg.payments.title")} note={t("cfg.payments.subtitle")} keepNote>
          <PaymentCards items={payments} uses={paymentUses} onChange={setPayments} />
        </Section>
      </div>
      <SaveBar
        show={dirty}
        label={t("cfg.unsaved")}
        onSave={save}
        onReset={() => {
          setCats(initialCats);
          setPayments(initialPayments);
        }}
      />
    </div>
  );
}
