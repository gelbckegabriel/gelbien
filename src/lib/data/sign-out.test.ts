import { afterEach, beforeEach, expect, it, vi } from "vitest";

const kept = new Map<string, string>();
let asked: string[] = [];
/** null: there's no signal */
let answers: ((path: string) => Response) | null;
const signedIn = (path: string) => Response.json(path.endsWith("/session") ? { googleConfigured: true, user: null } : { ok: true });

beforeEach(() => {
  kept.clear();
  asked = [];
  answers = signedIn;
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("fetch", async (path: string) => {
    asked.push(path);
    if (!answers) throw new TypeError("Failed to fetch");
    return answers(path);
  });
});
afterEach(() => void vi.unstubAllGlobals());

const { fetchSession, signingIn, signOut } = await import("./sources");

it("someone who signs out without a signal is signed out before anyone is let in again", async () => {
  answers = null;
  await expect(signOut()).rejects.toThrow();
  // nobody is said to be signed in, or not, until the server has heard
  await expect(fetchSession()).rejects.toThrow();
  answers = signedIn;
  asked = [];
  await fetchSession();
  expect(asked).toEqual(["/api/auth/logout", "/api/auth/session"]);
  asked = [];
  await fetchSession();
  expect(asked).toEqual(["/api/auth/session"]);
});

it("a server that couldn't do it is asked again", async () => {
  answers = () => Response.json({ error: "down" }, { status: 500 });
  await expect(signOut()).rejects.toThrow();
  await expect(fetchSession()).rejects.toThrow();
  answers = signedIn;
  asked = [];
  await fetchSession();
  expect(asked[0]).toBe("/api/auth/logout");
});

it("doesn't sign out whoever signs in after", async () => {
  answers = null;
  await expect(signOut()).rejects.toThrow();
  signingIn();
  answers = signedIn;
  asked = [];
  await fetchSession();
  expect(asked).toEqual(["/api/auth/session"]);
});
