"use client";

import { PencilLine } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { askToLeave, hasUnsaved, useUnsaved } from "@/lib/unsaved";
import { AskBox } from "../ui/ask-box";
import { Button } from "../ui/button";

/** next/link that asks to save first when the current page has unsaved edits. */
export function GuardedLink({ href, onNavigate, ...props }: Omit<React.ComponentProps<typeof Link>, "href"> & { href: string }) {
  const router = useRouter();
  const path = usePathname();
  return (
    <Link
      href={href}
      onNavigate={(e) => {
        onNavigate?.(e);
        if (href === path || !hasUnsaved()) return;
        e.preventDefault();
        askToLeave(() => router.push(href));
      }}
      {...props}
    />
  );
}

export function UnsavedDialog() {
  const { t } = useI18n();
  const guard = useUnsaved((s) => s.guard);
  const pending = useUnsaved((s) => s.pending);

  const stay = () => useUnsaved.setState({ pending: null });
  const leave = () => {
    guard?.current.discard?.();
    useUnsaved.setState({ guard: null, pending: null });
    pending?.();
  };
  const save = () => (guard?.current.save() === false ? stay() : leave());

  return (
    <AskBox open={!!guard && !!pending} onClose={stay} icon={PencilLine} tone="gold" title={t("unsaved.title")} body={t("unsaved.body")}>
      <div className="grid gap-2">
        <Button variant="primary" size="lg" onClick={save} className="text-[15px]">
          {t("unsaved.save")}
        </Button>
        <Button size="lg" onClick={leave} className="text-[15px]">
          {t("unsaved.discard")}
        </Button>
        <Button data-safe variant="ghost" onClick={stay}>
          {t("unsaved.stay")}
        </Button>
      </div>
    </AskBox>
  );
}
