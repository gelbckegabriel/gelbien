"use client";

import { useCallback } from "react";
import { useI18n, type MessageKey } from "@/lib/i18n";
import type { PaymentStyle } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ICONS } from "../icons";
import { ColorPicker } from "./color-picker";

/** A colour and an icon, the same way everywhere one is chosen: categories, payment methods, goals. */
export function LookPicker({
  value,
  icons,
  groups,
  scroll = true,
  beside,
  onChange,
}: {
  value: PaymentStyle;
  icons?: readonly string[];
  groups?: readonly { id: string; icons: readonly string[] }[];
  /** the icons scroll in a box of their own; off where what it's in already scrolls */
  scroll?: boolean;
  /** the colours on the left, staying there while the icons scroll */
  beside?: boolean;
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
  const colors = (
    <>
      <p className="mb-2 text-xs font-medium text-ink-3">{t("cfg.color")}</p>
      <ColorPicker value={value.color} onChange={(color) => onChange({ color })} className={cn("max-w-none", beside && "grid-cols-[repeat(4,1.875rem)] justify-between gap-x-0 gap-y-1.5")} />
    </>
  );
  const list = (
    <>
      <p className={cn("mb-1 text-xs font-medium text-ink-3", !beside && "mt-4")}>{t("cfg.icon")}</p>
      <div {...(scroll ? { "data-icon-scroll": "" } : {})} className={cn("rise-list relative [--rise-delay:160ms]", scroll && "-mr-2 min-h-24 flex-1 overflow-y-auto overscroll-contain pr-2", scroll && !beside && "max-h-64")}>
        {sections.map((sec) => (
          <section key={sec.id} aria-label={sec.label ?? undefined}>
            {sec.label && <p className={cn("pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-ink-3", scroll && "sticky top-0 z-10 bg-[#16161b]")}>{sec.label}</p>}
            <div className="grid grid-cols-8 gap-1">
              {sec.icons.map((name) => {
                const Icon = ICONS[name];
                const picked = value.icon === name;
                return (
                  <button
                    key={name}
                    type="button"
                    ref={picked && scroll ? scrollToPick : undefined}
                    onClick={() => onChange({ icon: name })}
                    className={cn("grid h-8 w-8 place-items-center rounded-lg transition hover:bg-white/10 max-sm:h-9 max-sm:w-9", picked ? "bg-white/10" : "text-ink-3")}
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
    </>
  );
  if (!beside)
    return (
      <>
        {colors}
        {list}
      </>
    );
  return (
    <div className="flex h-full min-h-0 gap-6">
      <div className="w-40 shrink-0">{colors}</div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{list}</div>
    </div>
  );
}
