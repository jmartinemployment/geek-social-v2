/**
 * The site's two halves.
 * - Public: the home page, privacy policy, and terms of service. No sign-in, no noindex header; open to search engines and
 *   platform verification crawlers (Googlebot, facebookexternalhit, meta-externalagent).
 * - The app: these areas, behind sign-in. Shown in a browser or in the Geek-Social-v2 app, and never fetched or indexed by a crawler.
 *
 * proxy.ts's matcher lists the same areas, because Next reads it as written there; test/site-areas.test.ts holds the two together.
 */
export const PUBLIC_CRAWLABLE_PAGES = ["/", "/privacy", "/terms"] as const;

export const SIGNED_IN_AREAS = ["/welcome", "/dashboard", "/post", "/videos", "/planner", "/queues", "/analytics", "/inbox", "/ideas", "/brand", "/team", "/ctas", "/uploads", "/library", "/accounts", "/agency", "/connect"] as const;

/** Never for a crawler: the app's areas, every API route (sign-in included), external client review links, workspace invite links, and the page shown after signing out. */
export const NOT_FOR_CRAWLERS = [...SIGNED_IN_AREAS, "/api", "/signed-out", "/review", "/invite"] as const;
