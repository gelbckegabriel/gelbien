"use client";

import { Gift } from "lucide-react";
import { Popover } from "radix-ui";
import { useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { cn, round2 } from "@/lib/utils";
import { Badge } from "./ui/misc";

// what extra money paid: its own colour, hatched over the overspending
const STRIPES = "repeating-linear-gradient(135deg, var(--color-extra) 0 3px, color-mix(in srgb, var(--color-extra) 35%, transparent) 3px 6px)";

/** Over a category's bar: the end of it that extra money paid for */
export function CoveredHatch({ spent, covered }: { spent: number; covered: number }) {
  if (!(covered > 0 && spent > 0)) return null;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-y-0 right-0 rounded-r-full border-l-2 border-surface"
      style={{ width: `${Math.min(100, (covered / spent) * 100)}%`, background: STRIPES }}
    />
  );
}

/**
 * "Covered": the category went over, but the month's money in paid for it. Pointing at it (or tapping
 * it, on a phone) says so in words, with the amounts.
 */
export function CoveredBadge({
  category,
  month,
  spent,
  limit,
  covered,
  sources,
  badgeClassName,
  labelClassName,
  iconClassName,
  children,
}: {
  category: string;
  month: string;
  spent: number;
  limit: number;
  covered: number;
  /** what the month's money in was: "Christmas gift" */
  sources: string[];
  badgeClassName?: string;
  /** where the word gives way to the icon, when there's little room */
  labelClassName?: string;
  iconClassName?: string;
  /** instead of the badge: words of its own to point at */
  children?: React.ReactNode;
}) {
  const { t, f } = useI18n();
  const [open, setOpen] = useState(false);
  // opened by pointing at it: the click that follows mustn't close it
  const hovering = useRef(false);
  const over = round2(spent - limit);
  const from = `${sources.slice(0, 2).join(", ")}${sources.length > 2 ? ` +${sources.length - 2}` : ""}`;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={`${t("budget.covered")}: ${t("budget.coveredTip.open", { category })}`}
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return;
          hovering.current = true;
          setOpen(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== "mouse") return;
          hovering.current = false;
          setOpen(false);
        }}
        onClick={(e) => {
          if (hovering.current) e.preventDefault();
        }}
        // a finger-sized target around a small badge
        className={cn("relative z-10 flex cursor-help outline-none after:absolute after:content-[''] focus-visible:ring-2 focus-visible:ring-gold/60", children ? "max-w-full rounded-md text-left after:-inset-x-1 after:-bottom-1.5 after:top-0" : "shrink-0 rounded-full after:-inset-2.5")}
      >
        {children ?? (
          <Badge tone="extra" className={badgeClassName}>
            <Gift className={cn("h-3 w-3", iconClassName)} aria-hidden />
            <span className={labelClassName}>{t("budget.covered")}</span>
          </Badge>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          sideOffset={8}
          collisionPadding={12}
          // it's a tooltip: the focus stays where it was
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          className="z-50 w-[min(17rem,calc(100vw-1.5rem))] origin-[var(--radix-popover-content-transform-origin)] rounded-2xl border border-line-strong bg-[#16161b] p-3.5 shadow-2xl shadow-black/60 data-[side=bottom]:animate-pop-in data-[side=top]:animate-pop-in-up motion-reduce:animate-none"
        >
          <Popover.Arrow width={14} height={7} className="fill-[#16161b]" />
          <p className="flex items-center gap-2 text-[13px] font-medium text-ink">
            <Gift className="h-3.5 w-3.5 shrink-0 text-extra" aria-hidden />
            {t("budget.coveredTip.title")}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-2">{t("budget.coveredTip.body", { category, month: f.monthName(month) })}</p>
          <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-ink-3">{t("budget.coveredTip.over", { limit: f.amount(limit) })}</dt>
              <dd className="tabular text-bad">{f.amount(over)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="min-w-0 truncate text-ink-3">{from || t("in.row")}</dt>
              <dd className="tabular shrink-0 text-extra">−{f.amount(covered)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 font-medium">
              <dt className="text-ink-2">{t("budget.coveredTip.left")}</dt>
              <dd className="tabular text-ink">{f.amount(Math.max(0, round2(over - covered)))}</dd>
            </div>
          </dl>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
