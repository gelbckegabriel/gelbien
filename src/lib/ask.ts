"use client";

import type { LucideIcon } from "lucide-react";
import { create } from "zustand";
import { painted } from "./motion";

export interface Question {
  icon: LucideIcon;
  /** the question itself, short */
  title: string;
  /** what it's about: the amount and name of what would be deleted */
  detail?: string;
  /** what else happens, when that isn't obvious */
  body?: string;
  /** the button that goes ahead: what it does, never "OK" */
  action: string;
  /** the one that doesn't, when "Cancel" could be taken for the action */
  cancel?: string;
  /** red for what deletes or loses something (the default) */
  tone?: "bad" | "gold";
}

interface Asked {
  open: boolean;
  /** kept while the box closes, so it doesn't empty on its way out */
  question: Question | null;
  answer: (yes: boolean) => void;
}

/** What ConfirmBox (shell/confirm-box.tsx) is asking */
export const useAsked = create<Asked>()(() => ({ open: false, question: null, answer: () => undefined }));

/** Asks before something that can't be taken back lightly, in the app's own box: `if (!(await ask({ … }))) return;` Closing it is a no. */
export function ask(question: Question): Promise<boolean> {
  // one at a time: a question still open is answered no
  useAsked.getState().answer(false);
  return new Promise((resolve) => {
    useAsked.setState({
      open: true,
      question,
      answer: (yes) => {
        useAsked.setState({ open: false, answer: () => undefined });
        // the box is on its way out before whatever was asked about begins
        void painted().then(() => resolve(yes));
      },
    });
  });
}
