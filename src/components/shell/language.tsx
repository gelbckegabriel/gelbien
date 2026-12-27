"use client";

import { Check } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { toast } from "sonner";
import { useLatestDataset, useMutate } from "@/lib/data/hooks";
import { hasBuiltInTranslations, paymentTranslations } from "@/lib/defaults";
import { LOCALES, translate, useI18n, usePrefs } from "@/lib/i18n";
import { loadGuide } from "@/lib/i18n/guide";
import { painted } from "@/lib/motion";
import type { Locale } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { askToLeave, hasUnsaved } from "@/lib/unsaved";
import { cn } from "@/lib/utils";
import { reword } from "../slide-over";
import { LIST, LIST_ROW } from "../ui/select";

export const LANGUAGES = Object.keys(LOCALES) as Locale[];

// Drawn rather than emoji: Windows has no flag emoji, and these can be greyed like the icons beside them
const FLAGS: Record<Locale, React.ReactNode> = {
  pt: (
    <>
      <path fill="#1f9d55" d="M0 0h32v32H0z" />
      <path fill="#f7ce3e" d="M16 5.5 28.5 16 16 26.5 3.5 16z" />
      <circle cx="16" cy="16" r="5.6" fill="#2b4ea2" />
      <path d="M10.9 14.6c3.6-.7 7.3.3 10 3" fill="none" stroke="#fff" strokeWidth="1.3" />
    </>
  ),
  en: (
    <>
      <path fill="#fff" d="M0 0h32v32H0z" />
      <path
        fill="#e0383e"
        d="M0 0h8.2v32H0zM23.8 0H32v32h-8.2zM16 7.6l1.5 2.9 1.7-.9-.8 4.1 2-2.1.4 1.3 2.3-.4-.8 2.3 1 .6-3.5 3 .4 1.3-3.7-.6.1 3.7h-1.2l.1-3.7-3.7.6.4-1.3-3.5-3 1-.6-.8-2.3 2.3.4.4-1.3 2 2.1-.8-4.1 1.7.9z"
      />
    </>
  ),
  fr: (
    <>
      <path fill="#fff" d="M0 0h32v32H0z" />
      <path fill="#2f55a4" d="M0 0h10.7v32H0z" />
      <path fill="#e0383e" d="M21.3 0H32v32H21.3z" />
    </>
  ),
};

/** The greys of the icons beside it. Not animated back to colour: a filter repaints at every step. */
const GREY = "opacity-75 brightness-[0.8] grayscale";
const LIT = "group-hover:opacity-100 group-hover:brightness-100 group-hover:grayscale-0";

/** A language's flag, round. The name goes beside it, or in its button's label. */
export function Flag({ locale, className, tone }: { locale: Locale; className?: string; /** for the picture itself, when it's greyed */ tone?: string }) {
  return (
    <span aria-hidden className={cn("relative block h-[18px] w-[18px] shrink-0 overflow-hidden rounded-full", className)}>
      <svg viewBox="0 0 32 32" className={cn("block h-full w-full", tone)}>
        {FLAGS[locale]}
      </svg>
      <span className="absolute inset-0 rounded-full shadow-[inset_0_0_0_1px_#ffffff2e]" />
    </span>
  );
}

/** The screen's words turn into the other language's (reword). The guide's are a file of their own, fetched first when it's what's open. */
async function speak(l: Locale) {
  if (l === usePrefs.getState().locale) return;
  if (window.location.pathname === "/guide") await loadGuide(l).catch(() => null);
  // the menu it was picked from closes first: drawing every word again takes a moment on a phone
  await painted();
  await reword(() => usePrefs.getState().setLocale(l));
}

const OFFER = "translate-offer";

/**
 * Changes the language here and in the sheet, so every device follows. Built-in categories and payment
 * methods stay in the language the sheet was created in: a message offers to translate them too,
 * and only its "Review" opens the question (translate/review.tsx).
 */
export function useChangeLanguage() {
  const latest = useLatestDataset();
  const mutate = useMutate();
  const openTranslate = useUi((s) => s.openTranslate);
  return async (l: Locale) => {
    // what was offered for the language before
    toast.dismiss(OFFER);
    // saved once the words have settled: it draws the page once more
    await speak(l);
    // another one was picked meanwhile: that's the one to save
    if (usePrefs.getState().locale !== l) return;
    const ds = latest();
    if (!ds || l === ds.settings.locale) return;
    mutate.mutate({ op: "saveSettings", settings: { ...ds.settings, locale: l } });
    if (!hasBuiltInTranslations(ds.categories, l) && !paymentTranslations(ds.settings.paymentMethods, l).length) return;
    // after what "Save and continue" saves is there: it's asked about too
    const review = () => void painted().then(() => openTranslate("quick"));
    toast(translate(l, "cfg.tr.offer"), {
      id: OFFER,
      duration: 10_000,
      // renaming draws the page's forms again, which would lose what's being changed in them
      action: { label: translate(l, "cfg.tr.review"), onClick: () => (hasUnsaved() ? askToLeave(review) : review()) },
    });
  };
}

/** Computers' top bar: the flag of the language in use, grey like the icons beside it until it's pointed at or open. */
export function LanguageMenu() {
  const { t, locale } = useI18n();
  const change = useChangeLanguage();
  const label = `${t("prof.language")}: ${LOCALES[locale].label}`;
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={label}
        title={label}
        className="group grid h-9 w-9 place-items-center rounded-xl outline-none transition hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-gold/60 data-[state=open]:bg-white/5"
      >
        <Flag locale={locale} tone={cn(GREY, LIT, "group-data-[state=open]:opacity-100 group-data-[state=open]:brightness-100 group-data-[state=open]:grayscale-0")} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className={cn(LIST, "z-50 w-56 origin-[var(--radix-dropdown-menu-content-transform-origin)] p-1.5")}
        >
          <DropdownMenu.RadioGroup value={locale} onValueChange={(l) => void change(l as Locale)} className="rise-list">
            {LANGUAGES.map((l) => (
              <DropdownMenu.RadioItem
                key={l}
                value={l}
                lang={l}
                className={LIST_ROW}
              >
                <Flag locale={l} className="h-7 w-7" />
                <span className="flex-1">{LOCALES[l].label}</span>
                <DropdownMenu.ItemIndicator>
                  <Check aria-hidden strokeWidth={2.6} className="h-4 w-4 text-gold-bright" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Phones' account menu: the languages side by side by their flags, a tap each. Goes inside a DropdownMenu. */
export function LanguageRow({ icon }: { icon: React.ReactNode }) {
  const { t, locale } = useI18n();
  const change = useChangeLanguage();
  return (
    <DropdownMenu.RadioGroup value={locale} onValueChange={(l) => void change(l as Locale)} className="flex items-center gap-3 py-1 pl-2.5 pr-1 text-[15px] text-ink">
      {icon}
      <DropdownMenu.Label className="min-w-0 flex-1 truncate">{t("prof.language")}</DropdownMenu.Label>
      <span className="flex shrink-0 rounded-xl border border-line bg-surface-2/80 p-1">
        {LANGUAGES.map((l) => (
          <DropdownMenu.RadioItem
            key={l}
            value={l}
            lang={l}
            aria-label={LOCALES[l].label}
            className="group grid h-9 w-11 cursor-pointer place-items-center rounded-lg border border-transparent outline-none transition-colors data-[highlighted]:bg-white/[0.06] data-[state=checked]:border-gold/30 data-[state=checked]:bg-gold-soft"
          >
            <Flag locale={l} className="h-5 w-5" tone={l === locale ? undefined : cn(GREY, LIT)} />
          </DropdownMenu.RadioItem>
        ))}
      </span>
    </DropdownMenu.RadioGroup>
  );
}

/** Before signing in (the login page, the public guide): PT, EN, FR side by side */
export function LanguageChips() {
  const { locale } = useI18n();
  return (
    <div className="flex rounded-lg border border-line p-0.5">
      {LANGUAGES.map((l) => (
        <button key={l} onClick={() => void speak(l)} className={cn("rounded-md px-2 py-1 text-xs font-medium uppercase", l === locale ? "bg-gold-soft text-gold-bright" : "text-ink-3 hover:text-ink")}>
          {l}
        </button>
      ))}
    </div>
  );
}
