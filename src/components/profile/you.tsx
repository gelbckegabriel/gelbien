"use client";

import { LogIn, LogOut } from "lucide-react";
import { useSignOut } from "@/components/shell/load-error";
import { Avatar } from "@/components/shell/user-chip";
import { Button, buttonClasses } from "@/components/ui/button";
import { useMode } from "@/lib/data/hooks";
import { signingIn } from "@/lib/data/sources";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Whose page it is, as its title. Phones have Sign out at the end of the page instead (SignOutRow). */
export function You() {
  const { t } = useI18n();
  const { mode, session } = useMode();
  const leave = useSignOut();
  const user = session?.user;
  const name = user?.name ?? t("common.demo");
  return (
    <div className="mb-9 flex flex-wrap items-center gap-4">
      <Avatar name={name} picture={user?.picture} className="h-12 w-12 text-sm sm:h-14 sm:w-14 sm:text-base" />
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[22px] font-semibold leading-7 tracking-tight text-ink sm:text-[28px] sm:leading-9">{name}</h1>
        {/* an address stays on one line; the demo note may take two */}
        <p className={cn("text-sm text-ink-3", user?.email ? "truncate" : "line-clamp-2")}>{user?.email ?? t("prof.demoMode")}</p>
      </div>
      {mode === "demo" && session?.googleConfigured && (
        <a href="/api/auth/login?returnTo=/profile" onClick={signingIn} className={cn(buttonClasses("primary", "md"), "max-sm:w-full")}>
          <LogIn className="h-4 w-4" /> {t("prof.signIn")}
        </a>
      )}
      <Button variant="outline" onClick={leave} className="max-sm:hidden">
        <LogOut className="h-4 w-4" /> {t("prof.signOut")}
      </Button>
    </div>
  );
}

export function SignOutRow() {
  const { t } = useI18n();
  const leave = useSignOut();
  return (
    <Button variant="outline" onClick={leave} className="mt-9 w-full sm:hidden">
      <LogOut className="h-4 w-4" /> {t("prof.signOut")}
    </Button>
  );
}
