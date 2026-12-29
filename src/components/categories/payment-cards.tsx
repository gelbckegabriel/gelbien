"use client";

import { Check, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { ICONS } from "@/components/icons";
import { usedBy, type InUse } from "@/lib/category-uses";
import { PAYMENT_ICONS, paymentLook } from "@/lib/defaults";
import { useI18n } from "@/lib/i18n";
import { cn, normalize, uid } from "@/lib/utils";
import { LookPopover, useAskToRemove, useUsage } from "./category-panel";
import { DragList } from "../ui/drag-list";
import type { PaymentDraft } from "./draft";

const CARD = "flex h-[132px] w-full flex-col justify-between rounded-[18px] p-3";
const ROUND = "relative z-10 grid h-9 w-9 shrink-0 place-items-center rounded-xl outline-none transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-gold/60";

/**
 * The cards and accounts you pay with, each a small card in its own colour: its icon changes the look, its name
 * is typed over in place, and the dots put them in the order every form shows them.
 */
export function PaymentCards({ items, uses, onChange }: { items: PaymentDraft[]; uses: InUse; onChange: (items: PaymentDraft[]) => void }) {
  const { t } = useI18n();
  const usage = useUsage();
  const askToRemove = useAskToRemove();
  const [editing, setEditing] = useState<{ key: string; name: string } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const taken = (name: string, key?: string) => items.some((p) => p.key !== key && normalize(p.name) === normalize(name));
  const patch = (key: string, change: Partial<PaymentDraft>) => onChange(items.map((p) => (p.key === key ? { ...p, ...change } : p)));

  // an empty name or one another has puts the old name back
  const commit = () => {
    if (!editing) return;
    const v = editing.name.trim();
    const p = items.find((x) => x.key === editing.key);
    // a renamed method keeps the look it had, rather than one guessed from the new name
    if (p && v && v !== p.name && !taken(v, p.key)) patch(p.key, { name: v, style: p.style ?? (p.original ? paymentLook(p.original) : null) });
    setEditing(null);
  };
  const add = () => {
    const v = adding?.trim();
    if (v && !taken(v)) onChange([...items, { key: uid("p"), original: null, name: v, style: null }]);
    setAdding(null);
  };
  const field = (value: string, bad: boolean, label: string, onType: (v: string) => void, onDone: () => void, onCancel: () => void) => (
    <input
      autoFocus
      value={value}
      onChange={(e) => onType(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={onDone}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onDone();
        } else if (e.key === "Escape") onCancel();
      }}
      maxLength={60}
      placeholder={t("cfg.payments.ph")}
      aria-label={label}
      aria-invalid={bad}
      enterKeyHint="done"
      className={cn("h-10 w-full min-w-0 rounded-lg bg-bg/70 px-2.5 text-base text-ink outline-none ring-[1.5px] ring-inset ring-gold placeholder:text-ink-3 sm:text-[14.5px]", bad && "text-bad")}
    />
  );

  return (
    <>
      <DragList
        items={items}
        onChange={onChange}
        nameOf={(p) => p.name}
        grid
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"
        slotClassName="rounded-[18px]"
        after={
          <li>
            {adding === null ? (
              <button
                type="button"
                onClick={() => setAdding("")}
                className={cn(CARD, "items-center justify-center gap-2 border-[1.5px] border-dashed border-line-strong text-center text-[13.5px] text-ink-2 outline-none transition-colors hover:border-gold/50 hover:text-ink focus-visible:ring-2 focus-visible:ring-gold/60")}
              >
                <Plus aria-hidden className="h-[18px] w-[18px] text-gold-bright" />
                {t("cfg.payments.ph")}
              </button>
            ) : (
              <div className={cn(CARD, "border-[1.5px] border-dashed border-gold/50")}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={add} aria-label={t("common.add")} title={t("common.add")} className={cn(ROUND, "self-end text-gold-bright")}>
                  <Check className="h-[18px] w-[18px]" />
                </button>
                {field(adding, !!adding.trim() && taken(adding), t("cfg.payments.ph"), setAdding, add, () => setAdding(null))}
              </div>
            )}
          </li>
        }
      >
        {(p, grip, held) => {
          const look = p.style ?? paymentLook(p.name);
          const Icon = ICONS[look.icon] ?? ICONS.CreditCard;
          const edit = editing?.key === p.key ? editing : null;
          const used = usedBy(uses, p.original);
          return (
            <div
              className={cn(CARD, "group/card relative transition-shadow duration-200", held && "shadow-[0_18px_34px_-6px_#000000b3]")}
              style={{
                background: `radial-gradient(120% 130% at 100% 0, color-mix(in srgb, ${look.color} 46%, #131316), color-mix(in srgb, ${look.color} 14%, #131316) 62%)`,
                border: `1px solid ${held ? "var(--color-gold)" : `color-mix(in srgb, ${look.color} 38%, transparent)`}`,
              }}
            >
              <div className="flex items-start justify-between">
                <LookPopover value={look} icons={PAYMENT_ICONS} onChange={(change) => patch(p.key, { style: { ...look, ...change } })}>
                  <button type="button" aria-label={`${t("cfg.look")}: ${p.name}`} title={t("cfg.look")} className={ROUND} style={{ color: `color-mix(in srgb, ${look.color} 68%, #fff)` }}>
                    <Icon className="h-[21px] w-[21px]" strokeWidth={1.8} />
                  </button>
                </LookPopover>
                {edit ? (
                  <span className="flex">
                    <button
                      type="button"
                      // pressing it mustn't leave the field first, which would close it under the finger
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={async () => {
                        setEditing(null);
                        if (await askToRemove(p.name, used, "cfg.removePayment")) onChange(items.filter((x) => x.key !== p.key));
                      }}
                      aria-label={t("common.delete")}
                      title={t("common.delete")}
                      className={cn(ROUND, "text-bad")}
                    >
                      <Trash2 className="h-[18px] w-[18px]" />
                    </button>
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={commit} aria-label={t("common.done")} title={t("common.done")} className={cn(ROUND, "text-gold-bright")}>
                      <Check className="h-[18px] w-[18px]" />
                    </button>
                  </span>
                ) : (
                  <span className="-mr-1 -mt-1 [&>button]:text-white/55 [&>button]:hover:text-white">{grip}</span>
                )}
              </div>
              {edit ? (
                field(edit.name, !!edit.name.trim() && taken(edit.name, p.key), t("cfg.renameSub", { name: p.name }), (name) => setEditing({ key: p.key, name }), commit, () => setEditing(null))
              ) : (
                <button
                  type="button"
                  onClick={() => setEditing({ key: p.key, name: p.name })}
                  aria-label={t("cfg.renameSub", { name: p.name })}
                  // anywhere on the card but its icon and dots
                  className="cursor-text rounded-lg px-1 pb-0.5 text-left outline-none after:absolute after:inset-0 after:rounded-[18px] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-gold/60"
                >
                  <span className={cn("line-clamp-2 text-[15px] font-medium leading-tight [overflow-wrap:anywhere]", p.original && p.original !== p.name ? "text-gold-bright" : "text-ink")}>{p.name}</span>
                  <span className="mt-0.5 block text-[12.5px] text-[#d3cec4]">{usage(used)}</span>
                </button>
              )}
            </div>
          );
        }}
      </DragList>
      {items.some((p) => p.original && p.original !== p.name.trim()) && <p className="mt-3 text-xs text-gold">{t("cfg.payments.renameHint")}</p>}
    </>
  );
}
