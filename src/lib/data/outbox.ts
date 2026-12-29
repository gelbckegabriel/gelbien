/**
 * Changes on their way to the sheet. Each one is written down in this browser before it's sent and crossed
 * out once the server has confirmed it, so nothing typed without a signal is lost: not when the app is
 * closed, not when the login has expired. They go in the order they were made, the ones that waited several at a time.
 *
 * What was refused (as opposed to not reaching anyone) goes back to the form that sent it, as long as it's
 * still there to take it (see useMutate). Everything here works on plain data, so it's unit-tested.
 */
import type { Dataset, Mutation } from "../types";
import { uid } from "../utils";
import { applyMutationToDataset } from "./reducer";
import { ApiError } from "./api-error";
import { upgradeDataset } from "./upgrade";

export const OUTBOX_KEY = "gelbien.outbox";

/** One change as the user made it: a mutation and the ones that go along with it (see useMutate's follow-ups) */
export interface Held {
  id: string;
  /** whose sheet it's for (the Google account's id): never sent with someone else signed in */
  user: string;
  ms: Mutation[];
}

export interface Sent {
  syncedAt?: string;
  /** couldn't be sent now: kept in this browser, and sent as soon as it can be */
  kept?: boolean;
}

interface Deps {
  storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  /** these, in order. `done`: how many of them are in; an ApiError says it too */
  send: (ms: Mutation[], user: string) => Promise<{ syncedAt: string; done: number }>;
  /** runs one at a time across this browser's tabs: they share the list */
  alone: <T>(fn: () => Promise<T>) => Promise<T>;
  /** how many are waiting after a try that failed (0: none), and why it did, when that's news */
  onHeld: (count: number, why?: unknown) => void;
  /** the ones that were waiting have all gone */
  onSent: (count: number) => void;
  /** the server will never take this one, and the form it came from is gone */
  onRefused: (held: Held, error: unknown) => void;
}

/** Nobody answered, the login needs renewing, or Google is busy: worth sending again later. */
export function canWait(err: unknown): boolean {
  return !(err instanceof ApiError) || err.status === 401 || err.status === 409 || err.status === 429 || err.status >= 502;
}

/** It isn't a change the server could ever take. Anything else can still be put right (room made in Drive, a tab's name put back), so it's worth keeping. */
const neverAccepted = (err: unknown): boolean => err instanceof ApiError && (err.code === "invalid" || err.status === 413);

/** The most to send at once: each is a write of the sixty Google gives a person each minute, and Vercel takes 4.5 MB */
const MOST = 25;
const MOST_CHARS = 200_000;

/** Renames can't be made twice (see renames.ts): one goes alone, so that sending it again never comes after what followed it */
const isRename = (m: Mutation): boolean =>
  (m.op === "saveCategories" && (m.renames.length > 0 || !!m.subRenames?.length)) || (m.op === "saveSettings" && !!m.paymentRenames?.length);

/** The next ones to send, from the oldest */
function nextOf(list: Held[]): Mutation[] {
  const out: Mutation[] = [];
  let chars = 0;
  for (const m of list.flatMap((h) => h.ms)) {
    chars += JSON.stringify(m).length;
    if (out.length && (out.length === MOST || chars > MOST_CHARS || isRename(m) || isRename(out[0]))) break;
    out.push(m);
  }
  return out;
}

export function createOutbox({ storage, send, alone, onHeld, onSent, onRefused }: Deps) {
  /** forms in this tab still waiting to hear about theirs */
  const waiting = new Map<string, { resolve: (s: Sent) => void; reject: (e: unknown) => void }>();
  let running: Promise<void> | null = null;
  let again = false;
  /** how many had to wait since the list was last empty; 0 while everything goes straight through */
  let late = 0;
  /** writes the server confirmed, so a load that overlapped one knows (see load) */
  let confirmed = 0;

  const read = (): Held[] => {
    try {
      const list = JSON.parse(storage()?.getItem(OUTBOX_KEY) ?? "[]") as unknown;
      return Array.isArray(list) ? (list as Held[]) : [];
    } catch {
      return [];
    }
  };
  /** false when the browser has no room (or won't store anything) */
  const write = (list: Held[]): boolean => {
    try {
      const s = storage();
      if (!s) return false;
      if (list.length) s.setItem(OUTBOX_KEY, JSON.stringify(list));
      else s.removeItem(OUTBOX_KEY);
      return true;
    } catch {
      return false;
    }
  };
  const pending = (user: string) => read().filter((h) => h.user === user);
  /** The form waiting for this one, if any, taken off the list: it's about to hear */
  const settle = (id: string) => {
    const w = waiting.get(id);
    waiting.delete(id);
    return w;
  };
  /** Nothing gets through: every form can go on, what it sent is kept here */
  const tellAllKept = () => {
    for (const id of [...waiting.keys()]) settle(id)?.resolve({ kept: true });
  };

  /** Takes the first `done` changes sent off the list, and tells the forms of the ones that are all in */
  function crossOut(list: Held[], done: number, res: Sent) {
    let left = done;
    const rest = new Map<string, Mutation[]>();
    for (const h of list) {
      if (!left) break;
      const n = Math.min(left, h.ms.length);
      rest.set(h.id, h.ms.slice(n));
      left -= n;
    }
    confirmed += done;
    write(
      read().flatMap((h) => {
        const ms = rest.get(h.id) ?? h.ms;
        return ms.length ? [{ ...h, ms }] : [];
      }),
    );
    for (const [id, ms] of rest) if (!ms.length) settle(id)?.resolve(res);
  }

  /** Sends the oldest changes, as many as go together. */
  async function step(user: string): Promise<"more" | "done" | "stopped"> {
    const list = pending(user);
    // sent from another tab
    for (const id of [...waiting.keys()]) if (!list.some((h) => h.id === id)) settle(id)?.resolve({});
    if (!list.length) return "done";
    try {
      const { done, ...res } = await send(nextOf(list), user);
      crossOut(list, done, res);
      if (late) onHeld(pending(user).length);
      return "more";
    } catch (err) {
      if (err instanceof ApiError && err.done) crossOut(list, err.done, {});
      // the one that didn't go
      const left = pending(user);
      const head = left[0];
      if (!head) return "more";
      const form = waiting.get(head.id);
      const refused = form ? !canWait(err) : neverAccepted(err);
      if (refused) {
        write(read().filter((h) => h.id !== head.id));
        settle(head.id);
        if (form) form.reject(err);
        else onRefused(head, err);
        if (late) {
          // it's not one of those that will have been sent
          late--;
          onHeld(pending(user).length);
        }
        return "more";
      }
      late = Math.max(late, list.length);
      onHeld(left.length, err);
      tellAllKept();
      return "stopped";
    }
  }

  /** Sends what's waiting, oldest first, until it's all gone or one can't go. */
  function flush(user: string): Promise<void> {
    if (running) {
      again = true;
      return running;
    }
    const run = async () => {
      try {
        do {
          again = false;
          let result = await alone(() => step(user));
          while (result === "more") result = await alone(() => step(user));
          if (result === "done" && late) {
            const count = late;
            late = 0;
            onSent(count);
          }
        } while (again);
      } catch {
        // the browser wouldn't let us take our turn: they're written down, for the next time
        tellAllKept();
      } finally {
        running = null;
      }
    };
    running = run();
    return running;
  }

  /**
   * Hands over a change. Resolves once it's in the sheet, or once it's clear it has to wait (`kept`);
   * rejects when it was refused, or when it could neither be sent nor written down.
   */
  async function push(user: string, ms: Mutation[]): Promise<Sent> {
    const entry: Held = { id: uid("w"), user, ms };
    // restoring a whole backup is too big to write down, and not something to do later, unasked
    if (ms.some((m) => m.op === "replaceAll") || !write([...read(), entry])) {
      await flush(user);
      // after everything made before it, or not at all
      if (pending(user).length) throw new TypeError("offline");
      let res: Sent = {};
      for (const m of ms) res = { syncedAt: (await send([m], user)).syncedAt };
      confirmed++;
      return res;
    }
    if (late) {
      // already known not to be getting through: no point in keeping the form waiting to find out again
      const count = pending(user).length;
      late = Math.max(late, count);
      onHeld(count);
      void flush(user);
      return { kept: true };
    }
    const sent = new Promise<Sent>((resolve, reject) => waiting.set(entry.id, { resolve, reject }));
    void flush(user);
    return sent;
  }

  /**
   * `ds` with what's still waiting on top: what the user sees never goes back to before their change. One can have waited
   * since before an update of the app: brought up to date as it goes in, or the first thing to read a newer field crashes.
   */
  const over = (ds: Dataset, user: string) => pending(user).reduce((d, h) => h.ms.reduce((before, m) => upgradeDataset(applyMutationToDataset(before, m)), d), ds);

  /** The sheet, as it will be. Read again when a change was confirmed meanwhile: the copy may be from before it. */
  async function load(user: string, readSheet: () => Promise<Dataset>): Promise<Dataset> {
    for (let tries = 0; ; tries++) {
      const before = confirmed;
      const ds = await readSheet();
      if (confirmed === before || tries === 2) return over(ds, user);
    }
  }

  return {
    push,
    flush,
    pending,
    over,
    load,
    /** What was left from the last time the app was open; it counts as late until it's sent */
    start(user: string) {
      late = pending(user).length;
      onHeld(late);
      return late ? flush(user) : Promise.resolve();
    },
    /** Signing out: this browser forgets what it was keeping */
    forget(user: string) {
      write(read().filter((h) => h.user !== user));
      late = 0;
      onHeld(0);
    },
  };
}
