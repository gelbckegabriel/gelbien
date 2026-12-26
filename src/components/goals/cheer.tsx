"use client";

import { Flag } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { readLocalJson, writeLocal } from "@/lib/local";

/** The goals whose flag has gone up already in this browser */
const KEY = "gelbien.goals.reached";

/**
 * Which of the goals reached (`ids`) are news, and what to call once one's flag has been seen. The first time this
 * browser looks, none are: the ones there were reached before.
 */
export function useNewlyReached(ids: string[]) {
  const [known, setKnown] = useState<readonly string[]>(() => readLocalJson<string[]>(KEY) ?? ids);
  useEffect(() => {
    if (readLocalJson(KEY) === null) writeLocal(KEY, known);
  }, [known]);
  return {
    isNew: (id: string) => ids.includes(id) && !known.includes(id),
    seen: (id: string) => {
      const next = [...known, id];
      writeLocal(KEY, next);
      setKnown(next);
    },
  };
}

const SPARKS = 10;
const HELD_MS = 2600;

/** Once per goal, over its icon as it comes into view: its flag goes up, with one small burst of gold. Then the icon is back. */
export function GoalCheer({ onSeen }: { onSeen: () => void }) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (!up) return;
    const id = window.setTimeout(onSeen, HELD_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, from when it went up
  }, [up]);
  return (
    <motion.span aria-hidden className="absolute inset-0 z-10" onViewportEnter={() => setUp(true)} viewport={{ once: true, amount: 1 }}>
      {up && (
        <>
          {Array.from({ length: SPARKS }, (_, i) => (
            <span key={i} className="goal-spark" style={{ ["--turn" as string]: `${(360 / SPARKS) * i}deg`, ["--far" as string]: i % 2 ? "25px" : "33px" }} />
          ))}
          <span className="goal-flag">
            <Flag className="h-[15px] w-[15px]" fill="currentColor" strokeWidth={2.2} />
          </span>
        </>
      )}
    </motion.span>
  );
}
