"use client";

import { useAsked } from "@/lib/ask";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AskBox } from "../ui/ask-box";
import { Button } from "../ui/button";

/** "Are you sure?", for the whole app: shows what `ask` (lib/ask.ts) is asking. Never the browser's own window.confirm. */
export function ConfirmBox() {
  const { t } = useI18n();
  const { open, question, answer } = useAsked();
  if (!question) return null;
  const { action, cancel, ...asked } = question;
  return (
    <AskBox open={open} onClose={() => answer(false)} {...asked}>
      {/* side by side and even; when the words need more room, what it does goes over the way out */}
      <div className="flex flex-wrap-reverse gap-2 [&>*]:flex-1 [&>*]:basis-32">
        <Button data-safe size="lg" onClick={() => answer(false)} className="px-3 text-[15px]">
          {cancel ?? t("common.cancel")}
        </Button>
        <Button
          size="lg"
          variant={asked.tone === "gold" ? "primary" : "danger"}
          onClick={() => answer(true)}
          className={cn("px-3 text-[15px]", asked.tone !== "gold" && "border-transparent bg-bad font-semibold text-[#260606] hover:bg-bad hover:brightness-110")}
        >
          {action}
        </Button>
      </div>
    </AskBox>
  );
}
