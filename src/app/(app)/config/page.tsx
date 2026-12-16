"use client";

import { ArrowDown, ArrowUp, ChevronDown, Eye, EyeOff, Languages, Pencil, Plus, Trash2, X } from "lucide-react";
import { AnimatePresence, motion, Reorder } from "motion/react";
import { Popover } from "radix-ui";
import { Suspense, useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { CategoryIcon, ICONS } from "@/components/icons";
import { PageGate } from "@/components/shell/page-gate";
import { ColorPicker } from "@/components/ui/color-picker";
import { TranslateCategoriesDialog } from "@/components/translate-categories";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { Badge } from "@/components/ui/misc";
import { SaveBar } from "@/components/ui/save-bar";
import { useDataset, useMutate } from "@/lib/data/hooks";
import { CATEGORY_COLORS, CATEGORY_ICON_GROUPS, PAYMENT_ICONS, paymentLook } from "@/lib/defaults";
import { useI18n, type MessageKey } from "@/lib/i18n";
import type { Category, Dataset, PaymentStyle, Settings } from "@/lib/types";
import { stashDraft, useStashedDraft, useUnsavedChanges } from "@/lib/unsaved";
import { useLinkParams } from "@/lib/use-link-params";
import { cn, normalize, uid } from "@/lib/utils";
import { REVEAL } from "@/lib/motion";

interface SubDraft {
  key: string;
  name: string;
  /** Name when loaded — a rename carries over to the expenses and recurring expenses that use it */
  original: string | null;
}

interface Draft extends Omit<Category, "subcategories"> {
  key: string;
  /** Name when loaded — used to detect renames */
  original: string | null;
  subs: SubDraft[];
}

interface PaymentDraft {
  key: string;
  original: string | null;
  name: string;
  /** The look the user picked; null keeps the built-in one, which follows the name (and its translation) */
  style: PaymentStyle | null;
}

const toPaymentDrafts = (s: Settings): PaymentDraft[] =>
  s.paymentMethods.map((name) => ({ key: uid("p"), original: name, name, style: s.paymentStyles[name] ?? null }));

const sameLook = (a: PaymentStyle, b: PaymentStyle) => a.icon === b.icon && a.color === b.color;
// order-insensitive, so a re-keyed map (after a translation) doesn't read as an unsaved change
const stylesKey = (st: Record<string, PaymentStyle>) => JSON.stringify(Object.keys(st).sort().map((k) => [k, st[k].icon, st[k].color]));

/** The settings a list of payment drafts saves as, plus the renames to carry over to past expenses */
function fromPaymentDrafts(list: PaymentDraft[]) {
  const kept = list.map((d) => ({ ...d, name: d.name.trim() })).filter((d) => d.name);
  return {
    paymentMethods: kept.map((d) => d.name),
    // only looks that differ from the built-in one for that name
    paymentStyles: Object.fromEntries(kept.filter((d) => d.style && !sameLook(d.style, paymentLook(d.name))).map((d) => [d.name, d.style!])),
    paymentRenames: kept.filter((d) => d.original && d.original !== d.name).map((d) => ({ from: d.original!, to: d.name })),
  };
}

/** `list` with the item keyed `key` swapped with its neighbour in direction `dir` */
function moveItem<T extends { key: string }>(list: T[], key: string, dir: -1 | 1): T[] {
  const i = list.findIndex((x) => x.key === key);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

const toDraft = (cats: Category[]): Draft[] =>
  [...cats]
    .sort((a, b) => a.order - b.order)
    .map(({ subcategories, ...c }) => ({ ...c, subs: subcategories.map((name) => ({ key: uid("s"), name, original: name })), key: uid("c"), original: c.name }));

const subNames = (c: Draft) => c.subs.map((s) => s.name.trim()).filter(Boolean);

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
  const openTranslate = () => setTranslate((s) => ({ open: true, nonce: s.nonce + 1 }));
  useLinkParams((params) => {
    if (params.get("translate") === "1") openTranslate();
  });
  return (
    <>
      <ConfigEditor key={version} ds={ds} onTranslate={openTranslate} />
      {/* outside the editor, which re-mounts as soon as the translated names are applied */}
      <TranslateCategoriesDialog key={translate.nonce} ds={ds} open={translate.open} onClose={() => setTranslate((s) => ({ ...s, open: false }))} />
    </>
  );
}

function ConfigEditor({ ds, onTranslate }: { ds: Dataset; onTranslate: () => void }) {
  const { t } = useI18n();
  const mutate = useMutate();
  const initialCats = useMemo(() => toDraft(ds.categories), [ds.categories]);
  const [cats, setCats] = useStashedDraft<Draft[]>("config:categories", () => initialCats);
  const initialPayments = useMemo(() => toPaymentDrafts(ds.settings), [ds.settings]);
  const [payments, setPayments] = useStashedDraft<PaymentDraft[]>("config:payments", () => initialPayments);
  const paymentsOut = fromPaymentDrafts(payments);
  const paymentsDirty =
    paymentsOut.paymentMethods.join("|") !== ds.settings.paymentMethods.join("|") || stylesKey(paymentsOut.paymentStyles) !== stylesKey(ds.settings.paymentStyles);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [newPayment, setNewPayment] = useState("");

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const tx of ds.transactions) m.set(tx.category, (m.get(tx.category) ?? 0) + 1);
    return m;
  }, [ds.transactions]);

  const strip = (list: Draft[]) => list.map((c) => ({ name: c.name.trim(), color: c.color, icon: c.icon, subcategories: subNames(c), archived: c.archived }));
  const dirty = JSON.stringify(strip(cats)) !== JSON.stringify(strip(initialCats)) || paymentsDirty;
  const duplicate = (name: string, key: string) => cats.some((c) => c.key !== key && normalize(c.name) === normalize(name));

  const update = (key: string, patch: Partial<Draft>) => setCats((list) => list.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  const move = (key: string, dir: -1 | 1) => setCats((list) => moveItem(list, key, dir));

  const addCategory = () => {
    const used = new Set(cats.map((c) => c.color));
    const color = CATEGORY_COLORS.find((c) => !used.has(c)) ?? CATEGORY_COLORS[cats.length % CATEGORY_COLORS.length];
    const draft: Draft = { key: uid("c"), original: null, name: t("cfg.newCategory"), color, icon: "Sparkles", order: cats.length, subs: [], archived: false };
    setCats((list) => [...list, draft]);
    setExpanded(draft.key);
  };

  const remove = (c: Draft) => {
    const n = c.original ? usage.get(c.original) ?? 0 : 0;
    if (n > 0) {
      update(c.key, { archived: true });
      toast(t("cfg.inUse", { count: n }));
    } else {
      setCats((list) => list.filter((x) => x.key !== c.key));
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

  const addPayment = () => {
    const v = newPayment.trim();
    if (!v || payments.some((p) => normalize(p.name) === normalize(v))) return;
    setPayments((p) => [...p, { key: uid("p"), original: null, name: v, style: null }]);
    setNewPayment("");
  };
  const updatePayment = (key: string, patch: Partial<PaymentDraft>) => setPayments((list) => list.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  const movePayment = (key: string, dir: -1 | 1) => setPayments((list) => moveItem(list, key, dir));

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
            <Button variant="outline" size="sm" onClick={addCategory}>
              <Plus className="h-4 w-4" /> {t("cfg.addCategory")}
            </Button>
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-8">
          <Reorder.Group axis="y" values={cats} onReorder={setCats} className="space-y-2">
            {cats.map((c, i) => {
              const open = expanded === c.key;
              const n = c.original ? usage.get(c.original) ?? 0 : 0;
              return (
                <Reorder.Item key={c.key} value={c} dragListener={false} className={cn("card overflow-hidden", c.archived && "opacity-60")}>
                  <div className="flex items-center gap-3 p-3">
                    <IconPicker value={c} groups={CATEGORY_ICON_GROUPS} onChange={(patch) => update(c.key, patch)} />
                    <div className="min-w-0 flex-1">
                      <input
                        value={c.name}
                        onChange={(e) => update(c.key, { name: e.target.value })}
                        className={cn(
                          "w-full rounded-lg bg-transparent px-2 py-1 text-base font-medium text-ink outline-none transition focus:bg-white/5",
                          duplicate(c.name, c.key) && "text-bad",
                        )}
                        aria-label={t("cfg.namePh")}
                        maxLength={60}
                      />
                      <p className="px-2 text-xs text-ink-3">
                        {t("cfg.subCount", { count: c.subs.length })} · {t("cfg.usage", { count: n })}
                        {c.original && c.original !== c.name.trim() && <span className="text-gold"> · {t("cfg.renameHint")}</span>}
                      </p>
                    </div>
                    {c.archived && <Badge>{t("cfg.hidden")}</Badge>}
                    <div className="hidden items-center sm:flex">
                      <Button size="icon-sm" variant="ghost" onClick={() => move(c.key, -1)} disabled={i === 0} aria-label={t("cfg.moveUp")}>
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button size="icon-sm" variant="ghost" onClick={() => move(c.key, 1)} disabled={i === cats.length - 1} aria-label={t("cfg.moveDown")}>
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                    </div>
                    <Button size="icon-sm" variant="ghost" onClick={() => setExpanded(open ? null : c.key)} aria-expanded={open} aria-label={t("common.edit")}>
                      <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
                    </Button>
                  </div>
                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={REVEAL} className="overflow-hidden">
                        <div className="border-t border-line/70 p-4">
                          <SubcategoryEditor items={c.subs} onChange={(subs) => update(c.key, { subs })} />
                          <div className="mt-4 flex flex-wrap items-center gap-2">
                            <div className="flex sm:hidden">
                              <Button size="sm" variant="ghost" onClick={() => move(c.key, -1)} disabled={i === 0}>
                                <ArrowUp className="h-4 w-4" />
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => move(c.key, 1)} disabled={i === cats.length - 1}>
                                <ArrowDown className="h-4 w-4" />
                              </Button>
                            </div>
                            <Button size="sm" variant="secondary" onClick={() => update(c.key, { archived: !c.archived })}>
                              {c.archived ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                              {c.archived ? t("cfg.show") : t("cfg.hide")}
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => remove(c)} className="ml-auto">
                              <Trash2 className="h-4 w-4" /> {t("cfg.deleteCat")}
                            </Button>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </Reorder.Item>
              );
            })}
          </Reorder.Group>
        </div>

        <div className="lg:col-span-4">
          <Card className="lg:sticky lg:top-24">
            <CardHeader title={t("cfg.payments.title")} subtitle={t("cfg.payments.subtitle")} />
            <ul className="space-y-1.5">
              <AnimatePresence initial={false}>
                {payments.map((p, i) => {
                  const look = p.style ?? paymentLook(p.name);
                  const renamed = !!p.original && p.original !== p.name.trim();
                  return (
                    <motion.li
                      key={p.key}
                      layout
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 8 }}
                      className="flex items-center gap-2 rounded-xl border border-line bg-surface-2/50 py-1.5 pl-1.5 pr-2.5"
                    >
                      <IconPicker value={look} icons={PAYMENT_ICONS} size="md" onChange={(patch) => updatePayment(p.key, { style: { ...look, ...patch } })} />
                      <div className="min-w-0 flex-1">
                        <input
                          value={p.name}
                          // a renamed method keeps the look it had, rather than one guessed from the new name
                          onChange={(e) => updatePayment(p.key, { name: e.target.value, style: p.style ?? (p.original ? paymentLook(p.original) : null) })}
                          className={cn(
                            "w-full rounded-lg bg-transparent px-2 py-1 text-base text-ink outline-none transition focus:bg-white/5 sm:text-sm",
                            payments.some((x) => x.key !== p.key && normalize(x.name) === normalize(p.name)) && "text-bad",
                          )}
                          aria-label={t("cfg.payments.ph")}
                          maxLength={60}
                        />
                        {renamed && <p className="px-2 text-[11px] text-gold">{t("cfg.payments.renameHint")}</p>}
                      </div>
                      {/* the order of every payment picker; stacked in the narrow side column, roomier for fingers on phones */}
                      <div className="flex shrink-0 items-center lg:flex-col">
                        <Button size="icon-sm" variant="ghost" onClick={() => movePayment(p.key, -1)} disabled={i === 0} aria-label={t("cfg.moveUp")} className="w-7 rounded-md lg:h-4 lg:w-6">
                          <ArrowUp className="h-4 w-4 lg:h-3.5 lg:w-3.5" />
                        </Button>
                        <Button size="icon-sm" variant="ghost" onClick={() => movePayment(p.key, 1)} disabled={i === payments.length - 1} aria-label={t("cfg.moveDown")} className="w-7 rounded-md lg:h-4 lg:w-6">
                          <ArrowDown className="h-4 w-4 lg:h-3.5 lg:w-3.5" />
                        </Button>
                      </div>
                      <button onClick={() => setPayments((list) => list.filter((x) => x.key !== p.key))} className="text-ink-3 hover:text-bad" aria-label={t("common.delete")}>
                        <X className="h-4 w-4" />
                      </button>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                addPayment();
              }}
            >
              <Input value={newPayment} onChange={(e) => setNewPayment(e.target.value)} placeholder={t("cfg.payments.ph")} maxLength={60} />
              <Button type="submit" size="icon" variant="secondary" aria-label={t("common.add")}>
                <Plus className="h-4 w-4" />
              </Button>
            </form>
          </Card>
        </div>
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

/** Subcategory chips: tap one to rename it, ✕ to remove it, and a field to add more. */
function SubcategoryEditor({ items, onChange }: { items: SubDraft[]; onChange: (items: SubDraft[]) => void }) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState<{ key: string; name: string } | null>(null);
  const taken = (name: string, key?: string) => items.some((s) => s.key !== key && normalize(s.name) === normalize(name));
  const add = () => {
    const v = value.trim();
    if (!v || taken(v)) return;
    onChange([...items, { key: uid("s"), name: v, original: null }]);
    setValue("");
  };
  // an empty name or one already in this category puts the old name back
  const commit = () => {
    if (!editing) return;
    const v = editing.name.trim();
    if (v && !taken(v, editing.key)) onChange(items.map((s) => (s.key === editing.key ? { ...s, name: v } : s)));
    setEditing(null);
  };
  const renamed = items.some((s) => s.original && s.original !== s.name);

  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        <AnimatePresence initial={false}>
          {items.map((s) => {
            const isRenamed = !!s.original && s.original !== s.name;
            const edit = editing?.key === s.key ? editing : null;
            return (
              <motion.span
                key={s.key}
                layout
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border py-1 pl-3 pr-1.5 text-[13px]",
                  edit ? "border-gold/60 bg-gold-soft text-ink" : isRenamed ? "border-gold/40 bg-gold-soft/60 text-gold-bright" : "border-line bg-surface-2/70 text-ink-2",
                )}
              >
                {edit ? (
                  <input
                    autoFocus
                    value={edit.name}
                    onChange={(e) => setEditing({ key: s.key, name: e.target.value })}
                    onFocus={(e) => e.target.select()}
                    onBlur={commit}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commit();
                      } else if (e.key === "Escape") setEditing(null);
                    }}
                    size={Math.max(edit.name.length, 4)}
                    maxLength={80}
                    aria-label={t("cfg.renameSub", { name: s.name })}
                    className={cn("min-w-0 bg-transparent text-base outline-none sm:text-[13px]", edit.name.trim() && taken(edit.name.trim(), s.key) && "text-bad")}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditing({ key: s.key, name: s.name })}
                    className="group/sub inline-flex items-center gap-1 hover:text-ink"
                    aria-label={t("cfg.renameSub", { name: s.name })}
                    title={isRenamed ? t("cfg.subWas", { name: s.original! }) : t("cfg.renameSub", { name: s.name })}
                  >
                    {s.name}
                    <Pencil className="h-3 w-3 text-ink-3 transition-colors group-hover/sub:text-gold" />
                  </button>
                )}
                <button
                  type="button"
                  // keeps the rename field from committing first on mousedown, so ✕ removes the right chip
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setEditing(null);
                    onChange(items.filter((x) => x.key !== s.key));
                  }}
                  className="rounded-full p-0.5 text-ink-3 hover:bg-white/10 hover:text-bad"
                  aria-label={t("common.delete")}
                >
                  <X className="h-3 w-3" />
                </button>
              </motion.span>
            );
          })}
        </AnimatePresence>
      </div>
      {renamed && <p className="mt-2 text-xs text-gold">{t("cfg.subRenameHint")}</p>}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder={t("cfg.subPh")} className="h-10" maxLength={80} />
        <Button type="submit" variant="secondary" className="h-10 shrink-0">
          <Plus className="h-4 w-4" /> {t("cfg.addSub")}
        </Button>
      </form>
    </div>
  );
}

/** Icon + colour for a category or a payment method. Long icon lists come in themed groups, scrolled to the current icon. */
function IconPicker({
  value,
  icons,
  groups,
  size = "lg",
  onChange,
}: {
  value: PaymentStyle;
  icons?: readonly string[];
  groups?: readonly { id: string; icons: readonly string[] }[];
  size?: "md" | "lg";
  onChange: (patch: Partial<PaymentStyle>) => void;
}) {
  const { t } = useI18n();
  const sections = groups ? groups.map((g) => ({ id: g.id, label: t(`cfg.iconGroup.${g.id}` as MessageKey), icons: g.icons })) : [{ id: "all", label: null, icons: icons ?? [] }];
  // opens with the current icon in view rather than at the top of a long list (only when it mounts or the pick changes)
  // (measured on screen: the groups' entrance animation makes them, not the list, the icons' offsetParent;
  // and once more after the popover has been fitted to the room there is, which can shrink the list)
  const scrollToPick = useCallback((el: HTMLButtonElement | null) => {
    const center = () => {
      const box = el?.closest<HTMLElement>("[data-icon-scroll]");
      if (!el || !box) return;
      const offset = el.getBoundingClientRect().top - box.getBoundingClientRect().top;
      box.scrollTop += offset - box.clientHeight / 2 + el.offsetHeight / 2;
    };
    center();
    const later = setTimeout(center, 80);
    return () => clearTimeout(later);
  }, []);
  return (
    <Popover.Root>
      <Popover.Trigger className="rounded-xl outline-none transition hover:scale-105 focus-visible:ring-2 focus-visible:ring-gold" aria-label={`${t("cfg.icon")} / ${t("cfg.color")}`}>
        <CategoryIcon icon={value.icon} color={value.color} size={size} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={8}
          align="start"
          collisionPadding={12}
          // never taller than the room there is: the icon list gives way and scrolls
          className="z-50 flex max-h-[var(--radix-popover-content-available-height)] w-[min(20rem,calc(100vw-1.5rem))] origin-[var(--radix-popover-content-transform-origin)] flex-col rounded-2xl border border-line-strong bg-[#16161b] p-4 shadow-2xl shadow-black/60 data-[side=bottom]:animate-pop-in data-[side=top]:animate-pop-in-up motion-reduce:animate-none"
        >
          <p className="mb-2 text-xs font-medium text-ink-3">{t("cfg.color")}</p>
          <ColorPicker value={value.color} onChange={(color) => onChange({ color })} className="max-w-none" />
          <p className="mb-1 mt-4 text-xs font-medium text-ink-3">{t("cfg.icon")}</p>
          <div data-icon-scroll className="rise-list relative -mr-2 max-h-64 min-h-24 flex-1 overflow-y-auto overscroll-contain pr-2 [--rise-delay:160ms]">
            {sections.map((sec) => (
              <section key={sec.id} aria-label={sec.label ?? undefined}>
                {sec.label && <p className="sticky top-0 z-10 bg-[#16161b] pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-ink-3">{sec.label}</p>}
                <div className="grid grid-cols-8 gap-1">
                  {sec.icons.map((name) => {
                    const Icon = ICONS[name];
                    const picked = value.icon === name;
                    return (
                      <button
                        key={name}
                        ref={picked ? scrollToPick : undefined}
                        onClick={() => onChange({ icon: name })}
                        className={cn("grid h-8 w-8 place-items-center rounded-lg transition hover:bg-white/10", picked ? "bg-white/10" : "text-ink-3")}
                        style={picked ? { color: value.color } : undefined}
                        aria-label={name}
                        aria-pressed={picked}
                      >
                        <Icon className="h-4 w-4" />
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
