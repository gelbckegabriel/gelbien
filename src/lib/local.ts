/**
 * What this browser remembers for the app (localStorage). It can be blocked or full: reading then finds
 * nothing, and writing does nothing.
 */
export function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Something saved with writeLocal as JSON; null when it isn't there or can't be read */
export function readLocalJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

export function removeLocal(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* nothing was kept either */
  }
}

/** Text is saved as it is, anything else as JSON */
export function writeLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
  } catch {
    /* it just won't be remembered */
  }
}
