"use client";

import { AlertTriangle, Asterisk, Check, CheckCircle2, ChevronDown, ExternalLink, Eye, EyeOff, Loader2, PlugZap, Power, Sparkle, XCircle, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RiseSection, Section } from "@/components/ui/card";
import { Collapse } from "@/components/ui/collapse";
import { Select } from "@/components/ui/select";
import { testConnection } from "@/lib/ai/client";
import { activeAi, ANTHROPIC_MODELS, GEMINI_MODELS, useAi, type AiProvider } from "@/lib/ai/config";
import { aiErrorReason } from "@/lib/ai/errors";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PRESS, Round, TILE } from "./tile";

const PROVIDERS: { id: AiProvider; icon: LucideIcon; color: string }[] = [
  { id: "off", icon: Power, color: "var(--color-ink-3)" },
  { id: "anthropic", icon: Asterisk, color: "#d97757" },
  { id: "gemini", icon: Sparkle, color: "var(--color-cat-1)" },
];

type Test = { state: "idle" | "testing" | "ok" | "fail"; msg?: string };

export function Assistant() {
  const { t } = useI18n();
  const ai = useAi();
  const [test, setTest] = useState<Test>({ state: "idle" });
  // the one picked last, still shown while its fields fold away
  const [last, setLast] = useState<AiProvider>(ai.provider);
  if (ai.provider !== "off" && ai.provider !== last) setLast(ai.provider);
  // the answer is for the provider, key and model it was asked with: changing one drops it
  const asked = useRef(0);
  const forget = () => {
    asked.current++;
    setTest({ state: "idle" });
  };
  const ref = useRef<HTMLElement>(null);
  const options = useRef<(HTMLButtonElement | null)[]>([]);

  // a link here (from Chat)
  useEffect(() => {
    if (window.location.hash === "#ai") ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  const pick = (provider: AiProvider) => {
    ai.set({ provider });
    forget();
  };
  const run = async () => {
    const cfg = activeAi(ai);
    if (!cfg) return;
    const mine = ++asked.current;
    setTest({ state: "testing" });
    try {
      await testConnection(cfg);
      if (mine === asked.current) setTest({ state: "ok" });
    } catch (err) {
      if (mine === asked.current) setTest({ state: "fail", msg: aiErrorReason(err, t) });
    }
  };

  return (
    <Section ref={ref} id="ai" title={t("prof.ai.title")} note={t("prof.ai.note")}>
      <RiseSection>
        <div role="radiogroup" aria-label={t("prof.ai.provider")} className="grid grid-cols-3 gap-2 sm:gap-3">
          {PROVIDERS.map((p, i) => {
            const on = ai.provider === p.id;
            return (
              <button
                key={p.id}
                ref={(el) => {
                  options.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                onClick={() => pick(p.id)}
                onKeyDown={(e) => {
                  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
                  if (!step) return;
                  e.preventDefault();
                  const to = (i + step + PROVIDERS.length) % PROVIDERS.length;
                  pick(PROVIDERS[to].id);
                  options.current[to]?.focus();
                }}
                className={cn(
                  TILE,
                  PRESS,
                  "flex h-[112px] flex-col items-center justify-center gap-2 px-1.5 text-center xl:h-[74px] xl:flex-row xl:justify-start xl:gap-3.5 xl:px-4 xl:text-left",
                  on && "border-gold/50 bg-gold/10 hover:border-gold/60 hover:bg-gold/10",
                )}
              >
                <Round icon={p.icon} className="max-xl:h-9 max-xl:w-9" style={{ color: p.color }} />
                <span className="w-full min-w-0 xl:flex-1">
                  <span className={cn("block truncate text-sm font-medium xl:text-[15px]", on ? "text-gold-bright" : "text-ink")}>{t(`prof.ai.${p.id}`)}</span>
                  <span className="block truncate text-xs text-ink-3 xl:hidden">{t(`prof.ai.${p.id}Short`)}</span>
                  <span className="hidden truncate text-[13px] text-ink-3 xl:block">{t(`prof.ai.${p.id}Note`)}</span>
                </span>
                <Check aria-hidden strokeWidth={2.6} className={cn("h-4 w-4 shrink-0 text-gold-bright max-xl:hidden", !on && "opacity-0")} />
              </button>
            );
          })}
        </div>
        <Collapse show={ai.provider !== "off"}>
          <div className="pt-3">
            <Connection provider={last === "gemini" ? "gemini" : "anthropic"} test={test} onTest={run} onChange={forget} />
          </div>
        </Collapse>
      </RiseSection>
    </Section>
  );
}

/** The key, the model and whether they work, ruled like the expense ticket */
function Connection({ provider, test, onTest, onChange }: { provider: "anthropic" | "gemini"; test: Test; onTest: () => void; onChange: () => void }) {
  const { t } = useI18n();
  const ai = useAi();
  const [show, setShow] = useState(false);
  const claude = provider === "anthropic";
  const key = claude ? ai.anthropicKey : ai.geminiKey;
  const model = claude ? ai.anthropicModel : ai.geminiModel;
  const models: readonly { id: string; label: string; price: string }[] = claude ? ANTHROPIC_MODELS : GEMINI_MODELS;
  const { state } = test;
  const change = (patch: Parameters<typeof ai.set>[0]) => {
    ai.set(patch);
    onChange();
  };

  const cell = "relative min-w-0 px-4 py-3.5";
  const caption = "mb-1.5 flex items-center justify-between gap-2 text-xs text-ink-3";
  return (
    <div className="overflow-hidden rounded-[18px] border border-line bg-ticket">
      <div className="grid grid-cols-2 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_auto]">
        <div className={cn(cell, "max-xl:col-span-2")}>
          <p className={caption}>
            <span className="truncate">{t("prof.ai.key")}</span>
            <a
              href={claude ? "https://console.anthropic.com/settings/keys" : "https://aistudio.google.com/apikey"}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-gold hover:underline"
            >
              {t("prof.ai.getKey")} <ExternalLink className="h-3 w-3" />
            </a>
          </p>
          <span className="flex h-6 items-center gap-2">
            <input
              type={show ? "text" : "password"}
              value={key}
              onChange={(e) => change(claude ? { anthropicKey: e.target.value } : { geminiKey: e.target.value })}
              placeholder={claude ? "sk-ant-…" : "AIza…"}
              aria-label={t("prof.ai.key")}
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent font-mono text-base text-ink outline-none placeholder:text-ink-3 sm:text-sm"
            />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={t(show ? "prof.ai.hideKey" : "prof.ai.showKey")} aria-pressed={show} className="-m-2 shrink-0 p-2 text-ink-3 hover:text-ink">
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </span>
        </div>
        <Select
          label={t("prof.ai.model")}
          value={model}
          onChange={(id) => change(claude ? { anthropicModel: id } : { geminiModel: id })}
          options={models.map((m) => ({ value: m.id, label: m.label, note: m.price }))}
          className={cn(cell, "border-line text-left outline-none transition-colors hover:bg-white/[0.04] focus-visible:bg-white/[0.06] data-[state=open]:bg-white/[0.04] max-xl:border-t xl:border-l")}
        >
          <span className={caption}>{t("prof.ai.model")}</span>
          <span className="flex h-6 items-center gap-2 text-sm text-ink sm:text-[15px]">
            <span className="min-w-0 flex-1 truncate">{models.find((m) => m.id === model)?.label ?? model}</span>
            <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-ink-3 transition-transform duration-200 group-data-[state=open]/select:rotate-180" />
          </span>
        </Select>
        <button
          type="button"
          onClick={onTest}
          disabled={!key.trim() || state === "testing"}
          className={cn(
            "flex min-w-0 items-center justify-center gap-2 border-l border-line px-3 text-[13px] font-medium outline-none transition-colors hover:bg-white/[0.04] focus-visible:bg-white/[0.06] disabled:pointer-events-none max-xl:border-t xl:min-w-[12.5rem] xl:px-5",
            state === "ok" ? "text-good" : "text-ink-2",
            !key.trim() && "opacity-45",
          )}
        >
          {state === "testing" ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : state === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <PlugZap className="h-4 w-4 shrink-0" />}
          <span role="status">{t(state === "testing" ? "prof.ai.testing" : state === "ok" ? "prof.ai.testOk" : "prof.ai.test")}</span>
        </button>
      </div>
      {state === "fail" && (
        <p role="alert" className="flex gap-2 border-t border-line bg-bad-soft px-4 py-2.5 text-[13px] text-bad">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span className="min-w-0 break-words">{t("prof.ai.testFail", { error: test.msg ?? "" })}</span>
        </p>
      )}
      {!claude && (
        <p className="flex gap-2 border-t border-line bg-warn-soft px-4 py-2.5 text-[13px] text-warn">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {t("prof.ai.geminiWarning")}
        </p>
      )}
    </div>
  );
}
