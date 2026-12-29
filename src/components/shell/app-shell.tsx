"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CircleHelp, CloudAlert, CloudCheck, CloudOff, FileUp, MessageCircle, RefreshCw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { toast } from "sonner";
import { useDataset, useMode, useRefresh, useSyncNow } from "@/lib/data/hooks";
import { useI18n, usePrefs } from "@/lib/i18n";
import { useIntroDelay } from "@/lib/motion";
import { useUi } from "@/lib/ui-store";
import { useFileDrop, useFilePaste } from "@/lib/use-file-drop";
import { cn } from "@/lib/utils";
import { BillAmountsDialog } from "../dashboard/bill-amounts";
import { ExpenseDialog } from "../expense-dialog";
import { Logo, LogoMark, LogoName } from "../logo";
import { MonthReviewSheet } from "../month-review";
import { SubscriptionDialog } from "../subscription-dialog";
import { TranslateReview } from "../translate/review";
import { buttonClasses } from "../ui/button";
import { WelcomeTour } from "../welcome-tour";
import { goesByMonth, MonthPicker } from "./month-picker";
import { KeptLink, keepLink } from "./entry-link";
import { LanguageChips, LanguageMenu } from "./language";
import { BottomNav, DesktopFab, RouteWarmup, Sidebar } from "./nav";
import { LoadError } from "./load-error";
import { NewMonth } from "./new-month";
import { OfflineCopy } from "./offline-copy";
import { OutboxSync, useSyncText, WaitingLine } from "./outbox-sync";
import { useGate } from "./page-gate";
import { SheetTrouble } from "./sheet-trouble";
import { GuardedLink, UnsavedDialog } from "./unsaved";
import { AccountMenu, guideHref } from "./user-chip";

function SyncIndicator() {
  const { isFetching } = useDataset();
  const syncNow = useSyncNow();
  const { t } = useI18n();
  const { text, held, failed } = useSyncText();
  const { mode } = useMode();
  if (mode !== "google") return null;
  return (
    <button
      onClick={() => void syncNow()}
      title={text}
      className="grid h-9 w-9 place-items-center rounded-xl text-ink-3 transition hover:bg-white/5 hover:text-ink"
      aria-label={t("prof.data.sync")}
    >
      {isFetching ? <RefreshCw className="h-4 w-4 animate-spin text-gold" /> : held ? <CloudOff className="h-4 w-4 text-gold" /> : failed ? <CloudAlert className="h-4 w-4 text-warn" /> : <CloudCheck className="h-4 w-4" />}
    </button>
  );
}

/** The guide at this page's section. (Phones have the room for it only where the month isn't; it's in the account menu too.) */
function HelpButton() {
  const { t } = useI18n();
  const pathname = usePathname();
  if (pathname === "/guide") return null;
  return (
    <GuardedLink
      href={guideHref(pathname)}
      className="grid h-9 w-9 place-items-center rounded-xl text-ink-3 transition hover:bg-white/5 hover:text-ink"
      aria-label={t("guide.help")}
      title={t("guide.help")}
    >
      <CircleHelp className="h-[18px] w-[18px]" />
    </GuardedLink>
  );
}

/**
 * Where a page doesn't go by the month (Goals, Profile…), the calendar is pulled into the coin; on phones the app's name
 * comes out of it, and the sync and the guide join chat. Nothing is laid out again: each has its place, over the other's,
 * and they only move and fade (.month-* and .bar-* in globals.css). On a computer the calendar just folds to its left.
 */
function TopBar() {
  const { mode } = useMode();
  const { t } = useI18n();
  const intro = useIntroDelay();
  const away = !goesByMonth(usePathname());
  const bar = useRef<HTMLElement>(null);
  const was = useRef(away);
  useLayoutEffect(() => {
    if (was.current === away) return;
    was.current = away;
    const picker = bar.current?.querySelector<HTMLElement>("[data-month-picker]");
    const coin = bar.current?.querySelector<HTMLElement>("[data-coin]");
    if (!picker || !coin) return;
    // how far the coin is from the calendar's left, wherever this screen puts them (computers have it in the sidebar)
    const there = coin.offsetWidth > 0;
    const box = picker.getBoundingClientRect();
    const at = coin.getBoundingClientRect();
    bar.current!.style.setProperty("--coin", `${there ? Math.round(at.left + at.width / 2 - box.left) : 0}px`);
    bar.current!.style.setProperty("--month", `${Math.round(box.width)}px`);
    if (there && away && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      coin.animate([{ transform: "scale(1)" }, { transform: "scale(1.16)", offset: 0.35 }, { transform: "scale(1)" }], { duration: 340, delay: 150, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  }, [away]);
  return (
    <header
      ref={bar}
      data-away={away || undefined}
      className={cn("sticky top-0 z-20 border-b border-line/60 bg-bg/80 pt-[env(safe-area-inset-top)] backdrop-blur-md", intro > 0 && "intro-drop")}
      style={intro > 0 ? { ["--intro-delay" as string]: `${intro + 120}ms` } : undefined}
    >
      <div className="relative mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:px-8">
        {/* the smallest phones (under 360px) need the room: there it's only where the month isn't, laid over its place */}
        <GuardedLink href="/dashboard" scroll={false} className={cn("relative lg:hidden max-[359px]:absolute max-[359px]:left-4", !away && "max-[359px]:hidden")} aria-label="Gelbien">
          <span data-coin className="relative z-10 block">
            <LogoMark />
          </span>
          <span aria-hidden className={cn("absolute left-full top-0 ml-2.5 h-8 overflow-hidden", !away && "pointer-events-none")}>
            <LogoName className="bar-name block pr-0.5 leading-8" />
          </span>
        </GuardedLink>
        <MonthPicker away={away} className="mx-auto lg:mx-0" />
        <div className="relative ml-auto flex items-center gap-1">
          <div inert={!away} className="absolute right-full top-1/2 mr-1 flex -translate-y-1/2 gap-1 lg:hidden">
            <span className="bar-sync">
              <SyncIndicator />
            </span>
            <span className="bar-guide">
              <HelpButton />
            </span>
          </div>
          {mode === "demo" && (
            <GuardedLink href="/profile" className="hidden rounded-full border border-gold/30 bg-gold-soft px-2.5 py-1 text-[11px] font-medium text-gold-bright sm:inline">
              {t("common.demo")}
            </GuardedLink>
          )}
          {/* phones keep just Chat and the account menu here, so the bar never gets wider than the screen */}
          <div className="hidden items-center gap-1 lg:flex">
            <SyncIndicator />
            <HelpButton />
            <LanguageMenu />
          </div>
          <GuardedLink href="/chat" scroll={false} className="grid h-9 w-9 place-items-center rounded-xl text-ink-3 transition hover:bg-white/5 hover:text-ink lg:hidden" aria-label={t("nav.chat")}>
            <MessageCircle className="h-[18px] w-[18px]" />
          </GuardedLink>
          <div className="lg:hidden">
            <AccountMenu />
          </div>
        </div>
      </div>
    </header>
  );
}

/** Keep language/currency in step with the settings stored in the user's sheet (syncs across devices). */
function PrefsSync() {
  const { data } = useDataset();
  const setLocale = usePrefs((s) => s.setLocale);
  const setCurrency = usePrefs((s) => s.setCurrency);
  const locale = data?.settings.locale;
  const currency = data?.settings.currency;
  useEffect(() => {
    if (locale) setLocale(locale);
  }, [locale, setLocale]);
  useEffect(() => {
    if (currency) setCurrency(currency);
  }, [currency, setCurrency]);
  return null;
}

function isTypingTarget(el: EventTarget | null) {
  const node = el as HTMLElement | null;
  return !!node && (node.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(node.tagName));
}

/** Paste or drop a receipt anywhere to start a new expense; press N to add one. */
function GlobalReceiptCapture() {
  const openExpense = useUi((s) => s.openExpense);
  // the form takes its own while it's open
  const adding = useUi((s) => s.expense.open);
  const { t } = useI18n();
  useFilePaste(!adding, (file) => {
    toast(t("paste.hint"));
    openExpense({ file });
  });
  const dragging = useFileDrop(!adding, (file) => openExpense({ file }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      if (useUi.getState().expense.open || document.querySelector("[role=dialog], [role=alertdialog]")) return;
      e.preventDefault();
      openExpense();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openExpense]);

  return (
    <AnimatePresence>
      {dragging && (
        <motion.div
          className="pointer-events-none fixed inset-0 z-[60] grid place-items-center bg-black/70 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            initial={{ scale: 0.9 }}
            animate={{ scale: 1 }}
            className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-gold/60 bg-gold-soft px-14 py-12 text-gold-bright"
          >
            <FileUp className="h-10 w-10" />
            <p className="text-lg font-medium">{t("form.receipt.drop")}</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The guide for someone not signed in yet (linked from the login page): just the text, a language switch and a way in. */
function PublicShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div data-screen className="relative min-h-dvh">
      <div className="app-aura" />
      <header className="sticky top-0 z-20 border-b border-line/60 bg-bg/70 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link href="/login" aria-label="Gelbien">
            <Logo />
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <LanguageChips />
            <Link href="/login" className={buttonClasses("primary", "sm")}>
              {t("guide.public.cta")}
            </Link>
          </div>
        </div>
      </header>
      <main className="relative z-10 mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6">{children}</main>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  const pathname = usePathname();
  // the one place that asks the server again when the app starts (see useSession)
  useMode(true);
  const ds = useDataset();
  const refresh = useRefresh();
  const { shell, toLogin, standalone } = useGate();

  useEffect(() => {
    if (!toLogin) return;
    keepLink();
    router.replace("/login");
  }, [toLogin, router]);

  useEffect(() => {
    const err = ds.error as { status?: number; code?: string } | null;
    // someone else has signed in here since this page was opened: once it knows who, it shows theirs
    if (err?.code === "user") void qc.invalidateQueries({ queryKey: ["session"] });
    // the server has dropped the expired session cookie by now
    if (err?.status !== 401) return;
    keepLink();
    router.replace("/login?error=expired");
  }, [ds.error, router, qc]);

  if (shell === "public") return <PublicShell>{children}</PublicShell>;

  const inApp = shell === "app";
  const ready = inApp && !!ds.data;
  return (
    <div data-screen className="relative min-h-dvh">
      {inApp && (
        <>
          <div className="app-aura" />
          <Sidebar />
        </>
      )}
      <div className="relative z-10 lg:pl-64">
        {inApp && <TopBar />}
        <main className={cn("mx-auto max-w-7xl px-4 pb-32 pt-6 sm:px-6 lg:px-8 lg:pb-16")}>
          {ready && <SheetTrouble />}
          {ready && <WaitingLine />}
          {inApp && !ready && standalone && ds.isError && <LoadError error={ds.error} onRetry={() => refresh()} className="mb-4 max-w-none" />}
          {/* always here, in the same place: remounting the page would start a new load, which hides the
              error, which remounts the page… (a request loop). What it shows meanwhile is up to PageGate. */}
          {children}
        </main>
      </div>
      {inApp && (
        <>
          <BottomNav />
          <RouteWarmup />
          <OfflineCopy />
          <OutboxSync />
          <NewMonth />
        </>
      )}
      {ready && (
        <>
          {/* the Expenses page has its filters there; the sidebar has the same button */}
          {pathname !== "/expenses" && <DesktopFab />}
          <PrefsSync />
          <GlobalReceiptCapture />
          <ExpenseDialog />
          <KeptLink />
          <SubscriptionDialog />
          <BillAmountsDialog />
          <MonthReviewSheet />
          <TranslateReview />
          <UnsavedDialog />
          <WelcomeTour />
        </>
      )}
    </div>
  );
}
