import type { MetadataRoute } from "next";
import { NOT_FOR_CRAWLERS, PUBLIC_CRAWLABLE_PAGES } from "@/lib/site-areas";

/**
 * The home page and legal pages (/, /privacy, /terms) are open to search engines and platform verification crawlers
 * (Googlebot, facebookexternalhit, meta-externalagent); the app behind sign-in, its API, external review links, and the
 * signed-out page are disallowed. Each closed area is matched both as itself ("$") and below it ("/"), so a public page
 * whose address merely starts with the same prefix stays open. next.config.ts sets X-Robots-Tag: noindex, nofollow on the
 * exact same closed areas.
 */
export default function robots(): MetadataRoute.Robots {
  const allow = [...PUBLIC_CRAWLABLE_PAGES];
  const disallow = NOT_FOR_CRAWLERS.flatMap((area) => [`${area}$`, `${area}/`]);

  return {
    rules: [
      {
        userAgent: "*",
        allow,
        disallow,
      },
      {
        userAgent: ["Googlebot", "facebookexternalhit", "meta-externalagent"],
        allow,
        disallow,
      },
    ],
  };
}
