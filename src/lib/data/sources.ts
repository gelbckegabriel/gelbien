"use client";

import { create } from "zustand";
import { buildDemoDataset, DEMO_VERSION } from "../demo";
import { daysBetween, todayISO } from "../utils";
import type { Dataset, Locale, Mutation, SessionInfo } from "../types";
import { ApiError } from "./api-error";
import { canUnzip, jsonIn, jsonRequest, ZIPPED } from "./gzip";
import { createOutbox, type Held, type Sent } from "./outbox";
import { applyMutationToDataset } from "./reducer";
import { upgradeDataset } from "./upgrade";
import { usePrefs } from "../i18n";

export { ApiError };

/** Long enough for a slow save, short enough that a form isn't left hanging where there's hardly a signal */
const SEND_MS = 20_000;
/** A whole backup, or an import, can be years of expenses for Google to write */
const SEND_ALL_MS = 90_000;

/** What says it's the app that asks, and who for: refused (409) if someone else has signed in here since */
const from = (user: string | undefined): Record<string, string> => ({ "x-gelbien": "1", ...(user && { "x-gelbien-user": user }) });

/** What the server answered, or an ApiError with its reason */
async function json<T>(res: Response): Promise<T> {
  const body = (await jsonIn(res).catch(() => null)) as (T & { error?: string; code?: string; problem?: ApiError["problem"] }) | null;
  if (!res.ok) throw new ApiError(res.status, body?.error || res.statusText, body?.code, body?.problem);
  // cut short on the way, or a network's own page in the server's place: nothing was read, which isn't that there's nothing
  if (body === null) throw new TypeError("not the server");
  return body;
}

export async function fetchSession(): Promise<SessionInfo> {
  return json(await fetch("/api/auth/session", { cache: "no-store" }));
}

export async function signOut(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST" });
}

/** Where the data is read from and written to: the user's sheet, or the demo in this browser */
interface DataSource {
  load(): Promise<Dataset>;
  /** One change by the user: its mutations in order (see useMutate's follow-ups) */
  apply(ms: Mutation[]): Promise<Sent>;
}

/** Writes one change to the sheet of `user`: refused (409) if someone else has signed in here since it was made. */
async function sendToSheet(m: Mutation, user: string, locale: Locale): Promise<{ syncedAt: string }> {
  const { body, headers } = await jsonRequest(m);
  const res = await json<{ syncedAt?: string }>(
    await fetch(`/api/data?locale=${locale}`, {
      method: "POST",
      headers: { ...headers, ...from(user) },
      body,
      signal: AbortSignal.timeout(m.op === "replaceAll" ? SEND_ALL_MS : SEND_MS),
    }),
  );
  // a network's own page answering in the server's place: it hasn't been saved
  if (!res.syncedAt) throw new TypeError("not the server");
  return { syncedAt: res.syncedAt };
}

interface OutboxState {
  /** changes waiting for a chance to be sent; 0 while everything goes straight through */
  held: number;
  /** what the last try ran into */
  why: unknown;
}

export const useOutbox = create<OutboxState>()(() => ({ held: 0, why: null }));

/** What the shell does when changes that waited have gone, or can't (see OutboxSync) */
export const outboxEvents: { sent?: (count: number) => void; refused?: (held: Held, error: unknown) => void } = {};

export const outbox = createOutbox({
  storage: () => (typeof window === "undefined" ? null : window.localStorage),
  send: (m, user) => sendToSheet(m, user, usePrefs.getState().locale),
  alone: async <T,>(fn: () => Promise<T>): Promise<T> => (typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request("gelbien.outbox", fn) : fn()),
  onHeld: (held, why) => useOutbox.setState(held === 0 ? { held, why: null } : why === undefined ? { held } : { held, why }),
  onSent: (count) => outboxEvents.sent?.(count),
  onRefused: (held, error) => outboxEvents.refused?.(held, error),
});

/** The user's sheet. Changes go through the outbox, which keeps what can't be sent yet. */
export function googleSource(locale: Locale, user: string): DataSource {
  return {
    load: () => outbox.load(user, async () => upgradeDataset(await json<Dataset>(await fetch(`/api/data?locale=${locale}`, { cache: "no-store", headers: canUnzip() ? { [ZIPPED]: "1" } : undefined })))),
    apply: (ms) => outbox.push(user, ms),
  };
}

const DEMO_KEY = "gelbien.demo.v2";
const OLD_DEMO_KEYS = ["gelbien.demo.v1"];

/** The demo as kept in this browser: which version of it, the day it was built, and whether it's been changed since */
interface StoredDemo {
  version: number;
  builtOn: string;
  edited: boolean;
  data: Dataset;
}

/**
 * The demo is built for the day it's opened, so there's always this month's activity to look at. It's
 * built again when an older version of the demo made it, or on a later day — once played with, it's kept
 * a few days (anything changed in it would be lost).
 */
function stillFresh(d: StoredDemo, today = todayISO()): boolean {
  if (d.version !== DEMO_VERSION || !d.data) return false;
  if (!d.edited) return d.builtOn === today;
  return daysBetween(d.builtOn, today) <= 3;
}

function readStored(): StoredDemo | null {
  try {
    for (const key of OLD_DEMO_KEYS) localStorage.removeItem(key);
    const raw = localStorage.getItem(DEMO_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as StoredDemo;
    return stillFresh(d) ? { ...d, data: upgradeDataset(d.data) } : null;
  } catch {
    return null;
  }
}

function writeDemo(data: Dataset, edited: boolean, builtOn: string) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify({ version: DEMO_VERSION, builtOn, edited, data } satisfies StoredDemo));
  } catch {
    /* storage full or blocked — demo keeps working in memory */
  }
}

/** The demo in use, for a browser that won't store it */
let memoryDemo: StoredDemo | null = null;

function buildDemo(locale: Locale): StoredDemo {
  return { version: DEMO_VERSION, builtOn: todayISO(), edited: false, data: buildDemoDataset(locale) };
}

export function demoSource(locale: Locale): DataSource {
  const current = () => (memoryDemo && stillFresh(memoryDemo) ? memoryDemo : (readStored() ?? buildDemo(locale)));
  return {
    load: async () => {
      const d = current();
      memoryDemo = d;
      writeDemo(d.data, d.edited, d.builtOn);
      return d.data;
    },
    apply: async (ms) => {
      const syncedAt = new Date().toISOString();
      const d = current();
      const next = ms.reduce(applyMutationToDataset, d.data);
      memoryDemo = { ...d, edited: true, data: { ...next, meta: { ...next.meta, syncedAt } } };
      writeDemo(memoryDemo.data, true, memoryDemo.builtOn);
      return { syncedAt };
    },
  };
}

export function resetDemo(locale: Locale): Dataset {
  memoryDemo = buildDemo(locale);
  writeDemo(memoryDemo.data, false, memoryDemo.builtOn);
  return memoryDemo.data;
}

export function clearDemo() {
  memoryDemo = null;
  try {
    localStorage.removeItem(DEMO_KEY);
    for (const key of OLD_DEMO_KEYS) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** For a spreadsheet that's gone: takes it out of `user`'s Drive's trash, or makes another there with `data` in it (empty without). */
export async function recoverSheet(what: { do: "restore" } | { do: "new"; locale: Locale; data?: Dataset }, user: string | undefined): Promise<void> {
  const { body, headers } = await jsonRequest(what);
  await json(await fetch("/api/sheet", { method: "POST", headers: { ...headers, ...from(user) }, body }));
}

export async function uploadReceiptFile(file: Blob, name: string, user: string | undefined): Promise<{ id: string; url: string }> {
  const form = new FormData();
  form.set("file", file, name);
  form.set("name", name);
  return json(await fetch("/api/receipts", { method: "POST", headers: from(user), body: form }));
}
