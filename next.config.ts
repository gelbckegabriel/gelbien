import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";

/**
 * What a page may load and talk to: the app itself, the AI the user picked (called from their browser, see lib/ai/client.ts)
 * and Google's profile pictures. Anything else that got into a page (a picture's address in an AI's answer, say) can't send
 * what's on it anywhere. A new outside service goes here, by its whole name: under *.googleusercontent.com there are also
 * machines anyone can rent.
 * Scripts of the page's own are allowed because Next writes some into every one, and the pages are static: telling them
 * apart would take a nonce, which only pages made on each request can have.
 */
const CSP = {
  "default-src": ["'self'"],
  // (React's error messages in development are made with eval)
  "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])],
  // never the ones in an element's own attributes (onerror="…"): the app has none, and it's how most of what's slipped into a page would run
  "script-src-attr": ["'none'"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "img-src": ["'self'", "blob:", "data:", ...[3, 4, 5, 6].map((n) => `https://lh${n}.googleusercontent.com`)],
  "font-src": ["'self'", "data:"],
  "connect-src": ["'self'", "blob:", "data:", "https://api.anthropic.com", "https://generativelanguage.googleapis.com", ...(dev ? ["ws:"] : [])],
  // an .xlsx is unzipped in one made on the spot
  "worker-src": ["'self'", "blob:"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
};

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: Object.entries(CSP).map(([what, from]) => [what, ...from].join(" ")).join("; ") },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        // never without encryption again, once it's been opened with it (browsers take no notice of it at http://localhost)
        { key: "Strict-Transport-Security", value: "max-age=63072000" },
        // a page that opened this one keeps no hold on it
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ],
    },
  ],
  // Keeps recently visited pages alive in the background (React's Activity) instead of building them
  // again on every visit: going back to a tab is instant and it's as you left it. See (app)/template.tsx.
  cacheComponents: true,
  // The app doesn't use next/image. Without this its resizer is there all the same, working (and on Vercel, counting) for anyone who asks.
  images: { unoptimized: true },
  experimental: {
    // The app's pages are static (all their data comes from the client), so what's prefetched for them
    // only changes with a deploy: keep it a day, not the default five minutes. A phone's home-screen app
    // resumed after a while then opens pages at a tap instead of waiting on the network first.
    staleTimes: { static: 60 * 60 * 24 },
  },
};

export default nextConfig;
