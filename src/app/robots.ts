import type { MetadataRoute } from "next";

/** For search engines, and the other bots that ask: the sign-in page and the guide. The rest is each person's own, and empty to anyone else. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: ["/login", "/guide", "/_next/static/"], disallow: "/" } };
}
