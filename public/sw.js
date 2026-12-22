/*
 * Lets Gelbien open without a signal: keeps the app's own pages and files (never its data, which the app
 * looks after itself: the cached copy in providers.tsx, the outbox in outbox.ts). With a signal the network
 * always comes first, so a new version shows the moment it's there. Registered by offline-copy.tsx.
 */
const PAGES = "gelbien-pages-1";
const FILES = "gelbien-files-1";
/** what moving between pages asks for (Next's _rsc requests); belongs to one build */
const MOVES = "gelbien-moves-1";
const ROUTES = ["/dashboard", "/expenses", "/budget", "/goals", "/chat", "/config", "/profile", "/guide", "/add", "/login"];
/** in FILES: which build is kept, and when it was looked at last */
const NOTE = "/__kept";
/** hardly a signal: after this long the page kept here opens instead */
const PATIENCE = 4000;
const LOOK_AGAIN = 6 * 60 * 60 * 1000;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith("gelbien-") && ![PAGES, FILES, MOVES].includes(name)) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "keep") event.waitUntil(keepAll(event.data.files ?? []).catch(() => undefined));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // the data, signing in, other sites: none of our business
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (url.pathname.startsWith("/_next/static/")) event.respondWith(file(request));
  else if (request.mode === "navigate") event.respondWith(page(event, url));
  else if (url.searchParams.has("_rsc")) event.respondWith(networkFirst(event, MOVES, request.url));
  else if (/^\/(icons|brand|fonts)\/|^\/(icon\.svg|favicon\.ico|apple-icon|manifest\.webmanifest)/.test(url.pathname)) event.respondWith(networkFirst(event, FILES, url.pathname));
});

const isPage = (res) => res.ok && !res.redirected && (res.headers.get("content-type") ?? "").includes("text/html");
const put = async (name, key, res) => (await caches.open(name)).put(key, res).catch(() => undefined);

/** Built files have their contents in their name: the one kept here is always right. */
async function file(request) {
  const kept = await caches.match(request.url, { cacheName: FILES, ignoreVary: true });
  if (kept) return kept;
  const res = await fetch(request);
  if (res.ok) await put(FILES, request.url, res.clone());
  return res;
}

async function networkFirst(event, name, key) {
  try {
    const res = await fetch(event.request);
    if (res.ok && !res.redirected) event.waitUntil(put(name, key, res.clone()));
    return res;
  } catch (err) {
    const kept = await caches.match(key, { cacheName: name, ignoreVary: true });
    if (kept) return kept;
    throw err;
  }
}

/** Every page is the same for everyone and whatever its parameters (the data comes later), so it's kept by its path. */
async function page(event, url) {
  const live = fetch(event.request);
  event.waitUntil(live.then((res) => isPage(res) && put(PAGES, url.pathname, res.clone())).catch(() => undefined));
  const kept = await caches.match(url.pathname, { cacheName: PAGES, ignoreVary: true });
  if (!kept) {
    return live.catch(async (err) => {
      if (await caches.match("/dashboard", { cacheName: PAGES })) return Response.redirect("/dashboard");
      throw err;
    });
  }
  const answered = live.then((res) => (res.status >= 500 ? kept : res)).catch(() => kept);
  return Promise.race([answered, new Promise((resolve) => setTimeout(() => resolve(kept), PATIENCE))]);
}

/** Every page and the files they're made of, once per build: what's open now may be the only one visited so far. */
async function keepAll(open) {
  const files = await caches.open(FILES);
  const note = await files.match(NOTE).then((r) => r?.json());
  const here = async (path) => !!(await files.match(path, { ignoreVary: true }));
  const missing = [];
  for (const path of open) if (!(await here(path))) missing.push(path);
  if (note && !missing.length && Date.now() - note.at < LOOK_AGAIN) return;

  const pages = await caches.open(PAGES);
  const needed = new Set();
  for (const route of ROUTES) {
    const res = await fetch(route);
    if (!isPage(res)) return;
    for (const [path] of (await res.clone().text()).matchAll(/\/_next\/static\/[\w\-./~%[\]()@]+/g)) needed.add(path);
    await pages.put(route, res);
  }
  // (one that isn't there is skipped: the regex may catch a bare folder)
  const get = async (path) => {
    if (await here(path)) return;
    const res = await fetch(path);
    if (res.ok) await files.put(path, res);
  };
  await Promise.all([...needed, ...open].map(get));

  const build = [...needed].sort().join();
  if (note && note.build !== build) {
    // all of this version is here now: the last one's can go
    const wanted = new Set([...needed, ...open]);
    for (const { url } of await files.keys()) {
      const { pathname } = new URL(url);
      if (pathname.startsWith("/_next/static/") && !wanted.has(pathname)) await files.delete(url);
    }
    await caches.delete(MOVES);
  }
  await files.put(NOTE, Response.json({ build, at: Date.now() }));
}
