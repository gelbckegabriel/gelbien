"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AiProvider = "off" | "anthropic" | "gemini";

export const ANTHROPIC_MODELS = [
  { id: "claude-opus-5-6", label: "Claude Opus 5.6", price: "$4 / $20 per 1M tokens" },
  { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", price: "$2 / $10 per 1M tokens" },
  // up to 100K tokens in a request, well past what the app sends
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", price: "$0.10 / $0.50 per 1M tokens" },
] as const;

/** The ones that were in the list before, and what took their place */
const REPLACED: Record<string, string> = { "claude-opus-5": "claude-opus-5-6", "claude-sonnet-5": "claude-sonnet-5-6", "claude-haiku-4-5": "claude-haiku-5-5" };
export const currentModel = (id: string): string => REPLACED[id] ?? id;

export const GEMINI_MODELS = [
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", price: "Free tier" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", price: "Free tier · higher limits" },
] as const;

interface AiState {
  provider: AiProvider;
  anthropicKey: string;
  geminiKey: string;
  anthropicModel: string;
  geminiModel: string;
  set: (patch: Partial<Omit<AiState, "set">>) => void;
}

/** Keys live only in this browser's localStorage, until the user signs out (forgetKeys); requests go straight to the provider. */
export const useAi = create<AiState>()(
  persist(
    (set) => ({
      provider: "off",
      anthropicKey: "",
      geminiKey: "",
      anthropicModel: ANTHROPIC_MODELS[0].id,
      geminiModel: "gemini-3.8-flash",
      set: (patch) => set(patch),
    }),
    {
      name: "gelbien.ai",
      merge: (saved, current) => {
        const all = { ...current, ...(saved as Partial<AiState> | undefined) };
        return { ...all, anthropicModel: currentModel(all.anthropicModel) };
      },
    },
  ),
);

/** Signing out: whoever uses this browser next doesn't get to use them */
export const forgetKeys = () => useAi.setState({ provider: "off", anthropicKey: "", geminiKey: "" });

export interface AiSettings {
  provider: "anthropic" | "gemini";
  key: string;
  model: string;
}

export function activeAi(s: Pick<AiState, "provider" | "anthropicKey" | "geminiKey" | "anthropicModel" | "geminiModel">): AiSettings | null {
  if (s.provider === "anthropic" && s.anthropicKey.trim()) return { provider: "anthropic", key: s.anthropicKey.trim(), model: s.anthropicModel };
  if (s.provider === "gemini" && s.geminiKey.trim()) return { provider: "gemini", key: s.geminiKey.trim(), model: s.geminiModel };
  return null;
}

export function useActiveAi(): AiSettings | null {
  const provider = useAi((s) => s.provider);
  const anthropicKey = useAi((s) => s.anthropicKey);
  const geminiKey = useAi((s) => s.geminiKey);
  const anthropicModel = useAi((s) => s.anthropicModel);
  const geminiModel = useAi((s) => s.geminiModel);
  return activeAi({ provider, anthropicKey, geminiKey, anthropicModel, geminiModel });
}
