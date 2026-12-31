import "server-only";
import { EncryptJWT, jwtDecrypt, type JWTPayload } from "jose";
import { cookies } from "next/headers";
import { googleConfig, isProd, SESSION_COOKIE, SESSION_MAX_AGE, SHEET_COOKIE, SHEET_MAX_AGE } from "./config";

export interface Session {
  sub: string;
  email: string;
  name: string;
  picture: string;
  /** Google refresh token */
  rt: string;
  /** Google access token + expiry (epoch seconds) */
  at: string;
  atExp: number;
  /** Spreadsheet id in the user's Drive */
  sid: string;
}

let cachedKey: { secret: string; key: Uint8Array } | null = null;

async function key(): Promise<Uint8Array> {
  const secret = googleConfig()?.authSecret;
  if (!secret) throw new Error("AUTH_SECRET is not configured");
  if (cachedKey?.secret === secret) return cachedKey.key;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  cachedKey = { secret, key: new Uint8Array(digest) };
  return cachedKey.key;
}

/** Encrypt (not just sign) — the cookie carries a Google refresh token. */
export async function seal(payload: JWTPayload, maxAgeSeconds: number): Promise<string> {
  return new EncryptJWT(payload)
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(`${maxAgeSeconds}s`)
    .encrypt(await key());
}

export async function unseal<T>(token: string | undefined): Promise<T | null> {
  if (!token) return null;
  try {
    // only what `seal` makes: a cookie doesn't get to say how it's to be opened
    const { payload } = await jwtDecrypt(token, await key(), { keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"] });
    return payload as T;
  } catch {
    return null;
  }
}

export async function readSession(): Promise<Session | null> {
  if (!googleConfig()) return null;
  const store = await cookies();
  const s = await unseal<Session>(store.get(SESSION_COOKIE)?.value);
  return s?.sub && s.rt ? s : null;
}

async function setCookie(name: string, payload: JWTPayload, maxAge: number) {
  const store = await cookies();
  store.set(name, await seal(payload, maxAge), { httpOnly: true, secure: isProd, sameSite: "lax", path: "/", maxAge });
}

export async function writeSession(session: Session): Promise<void> {
  await setCookie(SESSION_COOKIE, { ...session }, SESSION_MAX_AGE);
  await setCookie(SHEET_COOKIE, { sub: session.sub, sid: session.sid }, SHEET_MAX_AGE);
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

/**
 * The spreadsheet this person last used in this browser, or null. When it can't be found as they sign in again,
 * this is what tells them apart from someone new, who just gets an empty one.
 */
export async function rememberedSheet(sub: string): Promise<string | null> {
  const store = await cookies();
  const last = await unseal<{ sub: string; sid: string }>(store.get(SHEET_COOKIE)?.value);
  return last?.sub === sub && last.sid ? last.sid : null;
}
