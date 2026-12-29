"use client";

import { Search, SlidersHorizontal, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { EXTRA, PRIORITY_COLORS } from "@/components/charts/kit";
import { CategoryIcon } from "@/components/icons";
import { PaymentIcon } from "@/components/pickers";
import { Button } from "@/components/ui/button";
import { Collapse } from "@/components/ui/collapse";
import { Drawer } from "@/components/ui/drawer";
import { Input, Segmented } from "@/components/ui/form";
import { ColorDot } from "@/components/ui/misc";
import { REST_COLOR } from "@/lib/defaults";
import { countPicked, MONEY_IN, onlyMoneyIn, type Picked, type SubcategoryChoices } from "@/lib/expense-list";
import { useI18n } from "@/lib/i18n";
import { EASE_OUT } from "@/lib/motion";
import { PRIORITIES, type Category, type PaymentStyle } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface FilterProps {
  picked: Picked;
  /** picks one more, or lets it go */
  onToggle: <K extends keyof Picked>(filter: K, value: Picked[K][number]) => void;
  sort: "date" | "amount";
  onSort: (sort: "date" | "amount") => void;
  /** the ones to choose from, each with what picking it adds */
  categories: { name: string; total: number }[];
  /** what came in, to pick with them; null when there's none */
  moneyIn: number | null;
  /** for each category picked, what it can be narrowed to */
  subcategories: SubcategoryChoices[];
  payments: string[];
  looks: Map<string, Category>;
  paymentStyles: Record<string, PaymentStyle>;
}

export function SearchBox({ value, onChange, className }: { value: string; onChange: (value: string) => void; className?: string }) {
  const { t } = useI18n();
  return (
    <div className={cn("relative min-w-0", className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
      {/* there's only room to hint at what it looks through; the full list is its label */}
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={t("exp.searchShort")} aria-label={t("exp.search")} title={t("exp.search")} enterKeyHint="search" className={cn("pl-10", value && "pr-10")} />
      {value && (
        <button onClick={() => onChange("")} className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-ink-3 hover:text-ink" aria-label={t("common.clear")}>
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** A filter to pick or let go: lifts under the pointer, gives under a press, and gold spreads over it when picked. */
function Chip({ active, icon, small, onClick, children }: { active: boolean; icon: React.ReactNode; small?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "chip relative inline-flex max-w-full select-none items-center rounded-full border outline-none transition-[color,border-color,translate,scale] duration-200 ease-out",
        "hover:-translate-y-0.5 active:translate-y-0 active:scale-95 focus-visible:ring-2 focus-visible:ring-gold/60 motion-reduce:transition-none",
        small ? "h-7 gap-1.5 pl-1 pr-2.5 text-xs" : "h-9 gap-2 pl-1.5 pr-3 text-sm",
        active ? "border-gold-bright text-[#1b1406]" : "border-line-strong text-ink-2 hover:border-gold/40 hover:text-ink",
      )}
    >
      <span aria-hidden className={cn("absolute -inset-px rounded-full bg-gold-bright transition-[opacity,scale] duration-300 ease-out motion-reduce:transition-none", active ? "scale-100 opacity-100" : "scale-50 opacity-0")} />
      {/* on gold, the icon keeps its colours on a dark disc */}
      <span className={cn("relative grid shrink-0 place-items-center rounded-full", small ? "h-5 w-5" : "h-6 w-6", active && "bg-[#1b1406]")}>{icon}</span>
      <span className="relative truncate">{children}</span>
    </button>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-2 text-xs text-ink-3">{label}</p>
      {children}
    </div>
  );
}

type PickProps = Omit<FilterProps, "sort" | "onSort">;

/** Every filter without the order, for the export: the same as the page's */
export function PickFilters({ big, ...p }: PickProps & { big?: boolean }) {
  return (
    <>
      <CategoryRows big={big} {...p} />
      <ChipFilters small={!big} {...p} />
    </>
  );
}

/** Priority and payment: the same on phones and computers, only smaller beside the list */
function ChipFilters({ small, ...p }: PickProps & { small?: boolean }) {
  const { t } = useI18n();
  const tile = small ? "h-5 w-5 rounded-full border-0" : "h-6 w-6 rounded-full border-0";
  return (
    <>
      <Group label={t("exp.col.priority")}>
        <div className="flex flex-wrap gap-1.5">
          {PRIORITIES.map((x) => (
            <Chip key={x} small={small} active={p.picked.priorities.includes(x)} icon={<ColorDot color={PRIORITY_COLORS[x]} className="h-2 w-2" />} onClick={() => p.onToggle("priorities", x)}>
              {t(`priority.${x}`)}
            </Chip>
          ))}
        </div>
      </Group>
      {p.payments.length > 0 && (
        <Group label={t("exp.col.payment")}>
          <div className="flex flex-wrap gap-1.5">
            {p.payments.map((x) => (
              <Chip key={x} small={small} active={p.picked.payments.includes(x)} icon={<PaymentIcon name={x} styles={p.paymentStyles} className={tile} />} onClick={() => p.onToggle("payments", x)}>
                {x}
              </Chip>
            ))}
          </div>
        </Group>
      )}
    </>
  );
}

function CommonFilters({ small, ...p }: FilterProps & { small?: boolean }) {
  const { t } = useI18n();
  return (
    <>
      <ChipFilters small={small} {...p} />
      <Group label={t("exp.sort")}>
        <Segmented
          size={small ? "sm" : "md"}
          value={p.sort}
          onChange={p.onSort}
          options={[
            { value: "date", label: t("exp.sort.date") },
            { value: "amount", label: t("exp.sort.amount") },
          ]}
        />
      </Group>
    </>
  );
}

/** Under a category picked in the panel: its subcategories, hanging from a line in its colour, each with what it adds */
function SubcategoryRows({ big, category, color, options, picked, onToggle }: { big?: boolean; category: string; color: string; options: SubcategoryChoices["options"] } & Pick<FilterProps, "picked" | "onToggle">) {
  const { t, f } = useI18n();
  return (
    <ul aria-label={`${category}: ${t("form.subcategory")}`} className={cn("relative", big ? "pb-2 pl-11 pt-1" : "py-1 pl-[2.125rem]")}>
      {/* down from the middle of its icon */}
      <span aria-hidden className={cn("absolute w-0.5 rounded-full opacity-60", big ? "bottom-3 left-[1.5625rem] top-1" : "inset-y-1.5 left-[1.1875rem]")} style={{ background: color }} />
      {options.map(({ key, name, total }) => {
        const active = picked.subcategories.includes(key);
        return (
          <li key={key}>
            <button
              type="button"
              aria-pressed={active}
              onClick={() => onToggle("subcategories", key)}
              className={cn(
                "relative flex w-full items-center gap-2 text-left outline-none transition-[color,background-color,scale] duration-200 ease-out active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-gold/60 motion-reduce:transition-none",
                big ? "h-10 rounded-[10px] px-2.5 text-sm" : "h-7 rounded-lg px-2 text-xs",
                active ? "bg-gold-soft text-gold-bright" : "text-ink-2 hover:bg-white/5 hover:text-ink",
                total === 0 && !active && "opacity-45",
              )}
            >
              <span className="min-w-0 flex-1 truncate" title={name || undefined}>
                {name || t("budget.peek.noSub")}
              </span>
              <span className={cn("tabular-nums", !active && "text-ink-3")}>{f.money(total)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** A line of the list: an icon, a name and what it adds up to. Gold runs across it from the icon when it's picked. */
function PickRow({ big, active, icon, name, amount, dim, onClick, className }: { big?: boolean; active: boolean; icon: React.ReactNode; name: string; amount: string; dim: boolean; onClick: () => void; /** of the amount */ className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "group/cat relative flex w-full items-center rounded-lg text-left outline-none transition-[color,background-color,scale] duration-200 ease-out active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-gold/60 motion-reduce:transition-none",
        big ? "h-11 gap-3 rounded-xl px-2.5 text-[15px]" : "h-8 gap-2.5 px-2 text-[13px]",
        active ? "text-gold-bright" : "text-ink hover:bg-white/5",
        // nothing under the other filters
        dim && !active && "opacity-45",
      )}
    >
      <span aria-hidden className={cn("absolute inset-0 origin-left rounded-[inherit] bg-gold-soft transition-[opacity,scale] duration-300 ease-out motion-reduce:transition-none", active ? "scale-x-100 opacity-100" : "scale-x-50 opacity-0")} />
      <span className="relative transition-[scale] duration-200 ease-out group-hover/cat:scale-110 group-hover/cat:motion-safe:animate-wiggle">{icon}</span>
      <span className="relative min-w-0 flex-1 truncate">{name}</span>
      <span className={cn("relative tabular-nums", !active && "text-ink-2", className)}>{amount}</span>
    </button>
  );
}

/**
 * The categories, each with what it adds up to: the month's summary, and picking some filters by them. One that's picked
 * opens its subcategories right under it. Money in is the last one, apart from what was spent. `big`: for a thumb.
 */
function CategoryRows({ big, ...p }: PickProps & { big?: boolean }) {
  const { t, f } = useI18n();
  const choices = new Map(p.subcategories.map((c) => [c.category, c.options]));
  if (p.categories.length === 0 && p.moneyIn === null) return null;
  const size = big ? "h-8 w-8 rounded-[10px]" : "h-6 w-6";
  return (
    <Group label={t("exp.col.category")}>
      <ul className={big ? "-mx-2.5" : "-mx-2"}>
        {p.categories.map(({ name, total }) => {
          const look = p.looks.get(name);
          return (
            <Category
              key={name}
              follow={big}
              open={choices.has(name)}
              head={<PickRow big={big} active={p.picked.categories.includes(name)} icon={<CategoryIcon icon={look?.icon ?? "Package"} color={look?.color ?? REST_COLOR} size="sm" className={size} />} name={name} amount={f.money(total)} dim={total === 0} onClick={() => p.onToggle("categories", name)} />}
            >
              <SubcategoryRows big={big} category={name} color={look?.color ?? REST_COLOR} options={choices.get(name) ?? []} picked={p.picked} onToggle={p.onToggle} />
            </Category>
          );
        })}
        {p.moneyIn !== null && (
          <li className={cn(p.categories.length > 0 && "mt-1.5 border-t border-line pt-1.5")}>
            <PickRow
              big={big}
              active={p.picked.categories.includes(MONEY_IN)}
              icon={<CategoryIcon icon="Gift" color={EXTRA} size="sm" className={size} />}
              name={t("in.row")}
              amount={`+${f.money(p.moneyIn)}`}
              dim={p.moneyIn === 0}
              onClick={() => p.onToggle("categories", MONEY_IN)}
              className="text-extra"
            />
          </li>
        )}
      </ul>
    </Group>
  );
}

/** One of them. `follow`: what opens under it is brought into view, if it's below the end of the box it scrolls in. */
function Category({ follow, open, head, children }: { follow?: boolean; open: boolean; head: React.ReactNode; children: React.ReactNode }) {
  const row = useRef<HTMLLIElement>(null);
  return (
    <li ref={row} className="scroll-mb-3">
      {head}
      <Collapse show={open} onOpened={() => follow && row.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })}>
        {children}
      </Collapse>
    </li>
  );
}

/** Computers: always open beside the list */
export function FilterPanel(p: FilterProps) {
  return (
    <div className="space-y-5">
      <CategoryRows {...p} />
      <CommonFilters small {...p} />
    </div>
  );
}

/**
 * Phones: search and one button that opens every filter. Once they've scrolled out of view the button comes
 * back as a pill floating over the list, with a way to clear.
 */
export function FilterBar({ query, onQuery, count, onClear, onOpen, ...p }: FilterProps & { query: string; onQuery: (query: string) => void; /** they open over the list, or close */ onOpen: (open: boolean) => void; /** how many expenses show (or entries of money in, when that's all there is) */ count: number; onClear: () => void }) {
  const { t } = useI18n();
  const [open, setOpenNow] = useState(false);
  const setOpen = (o: boolean) => {
    setOpenNow(o);
    onOpen(o);
  };
  const bar = useRef<HTMLDivElement>(null);
  const [past, setPast] = useState(false);
  const n = countPicked(p.picked);
  const filtered = n > 0 || query !== "";
  const label = `${t("exp.filters")}${n > 0 ? ` · ${n}` : ""}`;

  useEffect(() => {
    // gone under the top bar (4rem)
    const watch = new IntersectionObserver(([e]) => setPast(!e.isIntersecting && e.boundingClientRect.top < 64), { rootMargin: "-64px 0px 0px 0px" });
    watch.observe(bar.current!);
    return () => {
      watch.disconnect();
      setPast(false);
    };
  }, []);

  // Changed from further down, the list is another one: start it from the top (behind the panel), where
  // what it adds up to can be seen changing too.
  const fromTop = () => open && past && window.scrollTo(0, 0);
  const clear = () => {
    fromTop();
    onClear();
  };
  const toggle: FilterProps["onToggle"] = (filter, value) => {
    fromTop();
    p.onToggle(filter, value);
  };
  const sort: FilterProps["onSort"] = (by) => {
    fromTop();
    p.onSort(by);
  };

  return (
    <div ref={bar} className="flex gap-2">
      <SearchBox value={query} onChange={onQuery} className="flex-1" />
      <Button variant={n > 0 ? "outline" : "secondary"} onClick={() => setOpen(true)} aria-haspopup="dialog" className="h-11 shrink-0 px-3.5">
        <SlidersHorizontal className="h-4 w-4" />
        {label}
      </Button>

      <AnimatePresence>
        {past && !open && (
          <motion.div
            initial={{ opacity: 0, transform: "translateY(18px) scale(0.9)" }}
            animate={{ opacity: 1, transform: "translateY(0px) scale(1)" }}
            exit={{ opacity: 0, transform: "translateY(18px) scale(0.9)" }}
            transition={{ duration: 0.28, ease: EASE_OUT }}
            className="fixed bottom-[calc(env(safe-area-inset-bottom)+5rem)] right-4 z-30 flex items-center rounded-full border border-gold/40 bg-[#1a1812] text-sm font-medium text-gold-bright shadow-xl shadow-black/60"
          >
            <button onClick={() => setOpen(true)} aria-haspopup="dialog" className={cn("flex h-11 items-center gap-2 rounded-full pl-4 outline-none focus-visible:ring-2 focus-visible:ring-gold/60", filtered ? "pr-3" : "pr-4")}>
              <SlidersHorizontal className="h-4 w-4" />
              {label}
            </button>
            {filtered && (
              <button onClick={clear} aria-label={t("exp.clearFilters")} className="grid h-11 w-11 place-items-center rounded-r-full border-l border-gold/25 pr-1 outline-none focus-visible:ring-2 focus-visible:ring-gold/60">
                <X className="h-4 w-4" />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <Drawer
        open={open}
        onOpenChange={setOpen}
        title={t("exp.filters")}
        action={
          filtered && (
            <Button variant="ghost" size="sm" onClick={clear} aria-label={t("exp.clearFilters")} className="-mr-2 h-9 px-3 text-gold-bright hover:text-gold-bright">
              {t("common.clear")}
            </Button>
          )
        }
        footer={
          <Button variant="primary" size="lg" className="w-full" onClick={() => setOpen(false)}>
            {onlyMoneyIn(p.picked) ? t(count === 1 ? "exp.showInOne" : "exp.showIn", { count }) : count === 1 ? t("exp.showOne") : t("exp.show", { count })}
          </Button>
        }
      >
        <div className="space-y-5">
          <CategoryRows big {...p} onToggle={toggle} />
          <CommonFilters {...p} onToggle={toggle} onSort={sort} />
        </div>
      </Drawer>
    </div>
  );
}
