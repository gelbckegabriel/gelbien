"use client";

import { Check, ChevronDown, ChevronRight, Eye, EyeOff, Palette, Pencil, Plus, Trash2 } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { ICONS } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { LookPicker } from "@/components/ui/look-picker";
import { Badge } from "@/components/ui/misc";
import { NameField } from "@/components/ui/name-field";
import { ask } from "@/lib/ask";
import { usedBy, type InUse } from "@/lib/category-uses";
import { CATEGORY_ICON_GROUPS } from "@/lib/defaults";
import { inkOn } from "@/lib/entry";
import { subKey } from "@/lib/expense-list";
import { useI18n, type MessageKey } from "@/lib/i18n";
import type { PaymentStyle } from "@/lib/types";
import { cn, normalize, uid } from "@/lib/utils";
import { DragList, LIFTED } from "../ui/drag-list";
import type { Draft, SubDraft } from "./draft";

/** What uses a category, or one of its subcategories, by the names they had when loaded */
const usesOf = (uses: InUse, c: Draft, sub?: SubDraft) => usedBy(uses, sub ? (c.original && sub.original && subKey(c.original, sub.original)) : c.original);

/** The same, in words */
export function useUsage() {
  const { t } = useI18n();
  return ({ expenses, others }: ReturnType<typeof usedBy>) =>
    expenses === 0 ? t(others ? "cfg.usedElsewhere" : "cfg.unused") : expenses === 1 ? t("cfg.usageOne") : t("cfg.usage", { count: expenses });
}

/**
 * Asks before a name that's in use is taken off its list (a subcategory, a payment method). Unlike a category it can't be
 * hidden instead: what uses it keeps the name, but it's not there to pick any more.
 */
export function useAskToRemove() {
  const { t } = useI18n();
  const usage = useUsage();
  return async (name: string, uses: ReturnType<typeof usedBy>, title: MessageKey) =>
    !uses.any || (await ask({ icon: Trash2, title: t(title), detail: `${name} · ${usage(uses)}`, body: t("cfg.removeUsed"), action: t("common.delete") }));
}

function Disc({ c, on, className }: { c: PaymentStyle; on: boolean; className?: string }) {
  const Icon = ICONS[c.icon] ?? ICONS.Package;
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-full border transition-colors duration-200", on ? "border-transparent" : "border-line-strong bg-surface-2", className)}
      style={on ? { background: c.color, color: inkOn(c.color) } : { color: c.color }}
    >
      <Icon className="h-[44%] w-[44%]" strokeWidth={1.9} />
    </span>
  );
}

/** The category's name, typed over in place */
function CategoryName({ c, taken, fresh, className, onChange }: { c: Draft; taken: boolean; fresh: boolean; className?: string; onChange: (name: string) => void }) {
  const { t } = useI18n();
  return <NameField value={c.name} placeholder={t("cfg.namePh")} bad={taken} fresh={fresh} maxLength={60} className={cn("font-semibold", className)} onChange={onChange} />;
}

/** A category in the list. Where it opens in place (phones), its name turns into a field and the rest of it goes under. */
export function CategoryRow({
  c,
  uses,
  grip,
  held,
  picked,
  inPlace,
  taken,
  fresh,
  onPick,
  onRename,
}: {
  c: Draft;
  uses: InUse;
  grip: React.ReactNode;
  held: boolean;
  picked: boolean;
  /** it opens right here, not beside the list */
  inPlace: boolean;
  taken: boolean;
  fresh: boolean;
  onPick: () => void;
  onRename: (name: string) => void;
}) {
  const { t } = useI18n();
  const usage = useUsage();
  const open = picked && inPlace;
  return (
    <div className={cn("relative flex min-h-[62px] items-center gap-3 py-2 pl-1 pr-3.5", held && "rounded-2xl")}>
      {/* open, it stays where it is */}
      <span className={cn("-mr-2 transition-opacity duration-200", open && "pointer-events-none opacity-0")} inert={open}>
        {grip}
      </span>
      <Disc c={c} on={picked} className={cn("h-10 w-10", c.archived && !picked && "opacity-60")} />
      <div className={cn("min-w-0 flex-1", c.archived && !picked && "opacity-60")}>
        {open ? (
          <CategoryName c={c} taken={taken} fresh={fresh} onChange={onRename} className="text-[17px]" />
        ) : (
          <p className={cn("truncate text-[15px] font-medium leading-snug text-ink", taken && "text-bad")}>{c.name.trim() || t("cfg.namePh")}</p>
        )}
        <p className="truncate text-[12.5px] text-ink-3">{open ? usage(usesOf(uses, c)) : c.subs.length === 1 ? t("cfg.subCountOne") : t("cfg.subCount", { count: c.subs.length })}</p>
      </div>
      {c.archived ? <Badge>{t("cfg.hidden")}</Badge> : !open && <span className="shrink-0 text-[13px] text-ink-2 lg:max-xl:hidden">{usage(usesOf(uses, c))}</span>}
      {inPlace ? (
        <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 text-ink-3 transition-transform duration-300", open && "rotate-180")} />
      ) : (
        <ChevronRight aria-hidden className={cn("h-4 w-4 shrink-0 transition-colors", picked ? "text-ink" : "text-ink-3")} />
      )}
      {/* the whole row; the dots and the name lie over it */}
      <button
        type="button"
        onClick={onPick}
        {...(inPlace ? { "aria-expanded": picked } : { "aria-pressed": picked })}
        aria-label={c.name.trim() || t("cfg.namePh")}
        className="absolute inset-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/60"
      />
    </div>
  );
}

/** Beside the list, what's open has a heading of its own */
export function PanelHead({ c, uses, taken, fresh, withLook, onChange }: { c: Draft; uses: InUse; taken: boolean; fresh: boolean; /** there's room for it beside the name */ withLook: boolean; onChange: (patch: Partial<Draft>) => void }) {
  const usage = useUsage();
  return (
    <div className="flex items-center gap-3.5 px-5 py-4">
      <Disc c={c} on className="h-12 w-12" />
      <div className="min-w-0 flex-1">
        <CategoryName c={c} taken={taken} fresh={fresh} onChange={(name) => onChange({ name })} className="text-[21px] leading-tight" />
        <p className="text-[13px] text-ink-3">{usage(usesOf(uses, c))}</p>
      </div>
      {withLook && <LookButton value={c} onChange={onChange} />}
    </div>
  );
}

function LookButton({ value, onChange }: { value: PaymentStyle; onChange: (patch: Partial<PaymentStyle>) => void }) {
  const { t } = useI18n();
  return (
    <LookPopover value={value} groups={CATEGORY_ICON_GROUPS} onChange={onChange}>
      <Button size="sm">
        <Palette className="h-4 w-4" /> {t("cfg.look")}
      </Button>
    </LookPopover>
  );
}

/** Icon + colour, opened from `children`. Long icon lists come in themed groups, scrolled to the current icon. */
export function LookPopover({
  value,
  icons,
  groups,
  onChange,
  children,
}: {
  value: PaymentStyle;
  icons?: readonly string[];
  groups?: readonly { id: string; icons: readonly string[] }[];
  onChange: (patch: Partial<PaymentStyle>) => void;
  children: React.ReactNode;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={8}
          align="start"
          collisionPadding={12}
          // never taller than the room there is: the icon list gives way and scrolls
          className="z-50 flex max-h-[var(--radix-popover-content-available-height)] w-[min(20rem,calc(100vw-1.5rem))] origin-[var(--radix-popover-content-transform-origin)] flex-col rounded-2xl border border-line-strong bg-[#16161b] p-4 shadow-2xl shadow-black/60 data-[side=bottom]:animate-pop-in data-[side=top]:animate-pop-in-up motion-reduce:animate-none"
        >
          <LookPicker value={value} icons={icons} groups={groups} onChange={onChange} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** What's inside a category: its subcategories in order, and what can be done with it */
export function PanelBody({ c, uses, withLook, onChange, onRemove }: { c: Draft; uses: InUse; /** where there's no heading for it to be in */ withLook: boolean; onChange: (patch: Partial<Draft>) => void; onRemove: () => void }) {
  const { t } = useI18n();
  return (
    <>
      <div className="border-t border-white/10 px-4 py-3.5 sm:px-5">
        <h3 className="text-[14.5px] font-medium text-ink">{t("cfg.subs")}</h3>
        <p className="text-[13px] text-ink-3">{t(c.subs.length ? "cfg.subs.note" : "cfg.subs.none")}</p>
      </div>
      <Subcategories c={c} uses={uses} onChange={(subs) => onChange({ subs })} />
      {c.original && c.original !== c.name.trim() && <p className="border-t border-white/10 px-4 py-3 text-xs text-gold sm:px-5">{t("cfg.renameHint")}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-white/10 px-4 pb-4 pt-3.5 sm:px-5">
        {withLook && <LookButton value={c} onChange={onChange} />}
        <Button size="sm" onClick={() => onChange({ archived: !c.archived })}>
          {c.archived ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          {c.archived ? t("cfg.show") : t("cfg.hide")}
        </Button>
        {/* on computers the round + floats over the corner it would be in */}
        <Button size="sm" variant="ghost" onClick={onRemove} aria-label={t("common.delete")} title={t("common.delete")} className="ml-auto text-bad hover:bg-bad-soft hover:text-bad lg:ml-0">
          <Trash2 className="h-4 w-4" /> <span className="max-sm:hidden">{t("common.delete")}</span>
        </Button>
      </div>
    </>
  );
}

function Subcategories({ c, uses, onChange }: { c: Draft; uses: InUse; onChange: (subs: SubDraft[]) => void }) {
  const { t } = useI18n();
  const askToRemove = useAskToRemove();
  const items = c.subs;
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

  return (
    <>
      <DragList items={items} onChange={onChange} nameOf={(s) => s.name} slotClassName="rounded-xl" itemClassName="border-t border-white/10">
        {(s, grip, held) => {
          const edit = editing?.key === s.key ? editing : null;
          const renamed = !!s.original && s.original !== s.name;
          const used = usesOf(uses, c, s);
          const n = used.expenses;
          return (
            <div
              className={cn(
                "flex min-h-[52px] items-center gap-1 py-1 pl-1.5 pr-4 sm:pl-2.5 sm:pr-5",
                // a little inside the card, which on phones cuts off what sticks out of it; its text stays where it was
                held && ["mx-1.5 rounded-xl pl-0 pr-2.5 sm:pl-1 sm:pr-3.5", LIFTED],
              )}
            >
              {grip}
              {edit ? (
                <EditField
                  name={edit.name}
                  label={t("cfg.renameSub", { name: s.name })}
                  bad={!!edit.name.trim() && taken(edit.name.trim(), s.key)}
                  onType={(name) => setEditing({ key: s.key, name })}
                  onDone={commit}
                  onCancel={() => setEditing(null)}
                  onRemove={async () => {
                    setEditing(null);
                    if (await askToRemove(s.name, used, "cfg.removeSub")) onChange(items.filter((x) => x.key !== s.key));
                  }}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setEditing({ key: s.key, name: s.name })}
                  aria-label={t("cfg.renameSub", { name: s.name })}
                  title={renamed ? t("cfg.subWas", { name: s.original! }) : undefined}
                  className="group/sub flex min-h-11 min-w-0 flex-1 cursor-text items-center gap-2 rounded-lg px-1.5 text-left text-[14.5px] leading-snug outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                >
                  <span className={cn("line-clamp-2 min-w-0 [overflow-wrap:anywhere]", renamed ? "text-gold-bright" : "text-ink")}>{s.name}</span>
                  <Pencil aria-hidden className="h-3.5 w-3.5 shrink-0 text-gold opacity-0 transition-opacity group-hover/sub:opacity-100" />
                  <span className="tabular ml-auto shrink-0 pl-2 text-[13px] text-ink-3" title={n ? t("cfg.usage", { count: n }) : undefined}>
                    {n > 0 && n}
                  </span>
                </button>
              )}
            </div>
          );
        }}
      </DragList>
      {items.some((s) => s.original && s.original !== s.name) && <p className="border-t border-white/10 px-4 py-3 text-xs text-gold sm:px-5">{t("cfg.subRenameHint")}</p>}
      <form
        className="flex min-h-[52px] items-center gap-1 border-t border-white/10 pl-1.5 pr-3 sm:pl-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <span aria-hidden className="grid h-11 w-8 shrink-0 place-items-center text-gold-bright">
          <Plus className="h-[18px] w-[18px]" />
        </span>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t("cfg.subPh")}
          aria-label={t("cfg.subPh")}
          maxLength={80}
          enterKeyHint="done"
          className={cn("h-11 min-w-0 flex-1 bg-transparent px-1.5 text-base text-ink outline-none placeholder:text-ink-3 sm:text-[14.5px]", value.trim() && taken(value) && "text-bad")}
        />
        {value.trim() && (
          <Button type="submit" size="sm" variant="outline" disabled={taken(value)}>
            {t("cfg.addSub")}
          </Button>
        )}
      </form>
    </>
  );
}

/** A name being changed where it's written: what it's called, taking it out, and done */
export function EditField({
  name,
  label,
  bad,
  onType,
  onDone,
  onCancel,
  onRemove,
}: {
  name: string;
  label: string;
  bad: boolean;
  onType: (name: string) => void;
  onDone: () => void;
  onCancel: () => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const button = "grid h-9 w-9 shrink-0 place-items-center rounded-lg outline-none transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-gold/60";
  return (
    <span className="flex h-11 min-w-0 flex-1 items-center rounded-xl bg-bg pl-3 pr-1 ring-[1.5px] ring-inset ring-gold">
      <input
        autoFocus
        value={name}
        onChange={(e) => onType(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={onDone}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onDone();
          } else if (e.key === "Escape") onCancel();
        }}
        maxLength={80}
        aria-label={label}
        aria-invalid={bad}
        enterKeyHint="done"
        className={cn("min-w-0 flex-1 bg-transparent text-base text-ink outline-none sm:text-[14.5px]", bad && "text-bad")}
      />
      {/* pressing them mustn't leave the field first, which would close it under the finger */}
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onRemove} aria-label={t("common.delete")} title={t("common.delete")} className={cn(button, "text-bad")}>
        <Trash2 className="h-4 w-4" />
      </button>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onDone} aria-label={t("common.done")} title={t("common.done")} className={cn(button, "text-gold-bright")}>
        <Check className="h-4 w-4" />
      </button>
    </span>
  );
}
