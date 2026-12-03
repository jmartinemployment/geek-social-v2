import type { MetadataRoute } from "next";
import { NOT_FOR_CRAWLERS } from "@/lib/site-areas";

/**
 * The home page and the marketing pages are for crawlers; the app behind sign-in, its API and the signed-out page are not. Each area
 * is closed as itself ("$", which Google and Bing read as the end of the address) and below it ("/"), so a public page whose address
 * merely begins the same way, such as /planner-guide, stays open. next.config.ts says noindex on the same areas.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: NOT_FOR_CRAWLERS.flatMap((area) => [`${area}$`, `${area}/`]),
    },
  };
}
