"use client";

import { useState } from "react";
import { keptPrices, newPart, overTotal, partTotal, placePrices, sumOfParts, withoutPart, withPrices, withRest, type PriceAt, type Split, type SplitPart, type SplitTotal } from "@/lib/split";
import type { Priority } from "@/lib/types";
import type { PriceTo } from "./till";

/** A purchase being split across categories: its parts, and the one the pickers above them are about. The maths is in split.ts. */
export function useSplit({ initial, onFixed, onSwitch, onMerged }: {
  /** the parts it was saved as; null when it isn't split */
  initial: () => SplitPart[] | null;
  /** something that may have been missing was filled in */
  onFixed: (what: "amount" | "category") => void;
  /** another part is about to be the one that's on */
  onSwitch: () => void;
  /** back to a single category: what's left of it */
  onMerged: (one: { amount: string; prices: number[]; category: string; subcategory: string; what: string; priority?: Priority }) => void;
}) {
  const [parts, setParts] = useState(initial);
  // the purchase's total while it's known (one part takes the rest)
  const [total, setTotal] = useState<SplitTotal | null>(null);
  const [activeKey, setActiveKey] = useState("");
  /** parts that still need a category, said once it was tried to be saved */
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());

  const active = parts ? (parts.find((p) => p.key === activeKey) ?? parts[0]) : null;
  // the part that changes when the total is typed: the one that takes the rest, else one that can (one added up from prices can't)
  const taker = total?.key ?? parts?.find((p) => p.prices.length < 2)?.key;

  const apply = (next: Split) => {
    setParts(next.parts);
    setTotal(next.total);
  };
  const hasCategory = (key: string) => {
    setMissing((m) => new Set([...m].filter((k) => k !== key)));
    onFixed("category");
  };
  const activate = (key: string) => {
    if (key === active?.key) return;
    onSwitch();
    setActiveKey(key);
  };
  const merge = (left = parts) => {
    if (!left) return;
    const first = left.find((p) => p.category) ?? left[0];
    const sum = sumOfParts(left);
    // all of their prices, when that's what it adds up to
    onMerged({ amount: total ? total.text : sum ? String(sum) : "", prices: total ? [] : keptPrices(left.flatMap((p) => p.prices)), category: first.category, subcategory: first.subcategory, what: first.what, priority: first.priority });
    setParts(null);
    setTotal(null);
    setMissing(new Set());
  };

  return {
    parts,
    active,
    total,
    missing,
    activate,
    merge,
    /** What the amount field shows: the total the parts are kept to, or what they add up to */
    shownTotal: total ? total.text : parts && sumOfParts(parts) ? String(sumOfParts(parts)) : "",
    canTypeTotal: !!taker,
    /** Splits the purchase in two: what it was so far, and a part for something else. `amount` is as typed. */
    start: (first: SplitPart, amount: string) => {
      const second = newPart();
      // the total stays what it was: the first part takes what the others leave of it
      setTotal(partTotal(first) > 0 && first.prices.length < 2 ? { key: first.key, text: amount } : null);
      setParts([first, second]);
      setActiveKey(first.category ? second.key : first.key);
    },
    change: (key: string, patch: Partial<Omit<SplitPart, "prices">>) => {
      setParts((all) => all && all.map((p) => (p.key === key ? { ...p, ...patch } : p)));
      if (patch.category) hasCategory(key);
    },
    /** The same priority for every part there is */
    changePriorities: (priority: Priority) => setParts((all) => all && all.map((p) => ({ ...p, priority }))),
    changePrices: (key: string, prices: number[]) => {
      if (!parts) return;
      apply(withPrices({ parts, total }, key, prices));
      onFixed("amount");
    },
    changeTotal: (text: string) => {
      if (!taker) return;
      const next = { key: taker, text };
      setTotal(next);
      setParts((all) => all && withRest(all, next));
    },
    /** What was typed on the till: into a part, or a category the split doesn't have yet */
    place: (to: PriceTo, typed: number[], changing: PriceAt | null) => {
      if (!parts || !active) return;
      let next = parts;
      let key = "part" in to ? to.part : "";
      if ("category" in to) {
        const { category } = to;
        // a part still waiting for a category takes it, the one that's on first
        const there = parts.find((p) => p.category === category) ?? (active.category ? parts.find((p) => !p.category) : active);
        const target = there ?? newPart(category);
        key = target.key;
        next = there ? parts.map((p) => (p === there ? { ...p, category } : p)) : [...parts, target];
        hasCategory(key);
      }
      apply(placePrices({ parts: next, total }, key, typed, changing));
      onFixed("amount");
      activate(key);
    },
    add: () => {
      const added = newPart();
      setParts((all) => all && [...all, added]);
      activate(added.key);
    },
    remove: (key: string) => {
      if (!parts) return;
      const next = withoutPart(parts, total, key);
      if (next.parts.length < 2) return merge(next.parts);
      apply(next);
      if (active?.key === key) setActiveKey(next.parts[0].key);
    },
    /** What keeps it from being saved, if anything, going to the part that has it. Parts without an amount are ignored. */
    check: () => {
      if (!parts) return null;
      const unnamed = parts.filter((p) => partTotal(p) > 0 && !p.category);
      // more discounts than prices: left out like a part without an amount, the total saved wouldn't be the one shown
      const below = parts.find((p) => partTotal(p) < 0) ?? null;
      setMissing(new Set(unnamed.map((p) => p.key)));
      const goTo = unnamed[0] ?? below;
      if (goTo) setActiveKey(goTo.key);
      return { unnamed: unnamed.length > 0, over: overTotal(parts, total), below: below && { category: below.category, n: parts.indexOf(below) + 1 } };
    },
  };
}

export type SplitForm = ReturnType<typeof useSplit>;
