/**
 * The site's two halves.
 * - Public: the home page and the marketing pages. No sign-in, no app, nothing to upload; open to search engines.
 * - The app: these areas, behind sign-in. Shown in a browser or in the Geek-Social-v2 app, and never fetched or indexed by a crawler.
 *
 * proxy.ts's matcher lists the same areas, because Next reads it as written there; test/site-areas.test.ts holds the two together.
 */
export const SIGNED_IN_AREAS = ["/welcome", "/dashboard", "/post", "/planner", "/brand", "/team", "/ctas", "/uploads", "/library", "/accounts", "/connect"] as const;

/** Never for a crawler: the app's areas, every API route (sign-in included), external client review links, and the page shown after signing out. */
export const NOT_FOR_CRAWLERS = [...SIGNED_IN_AREAS, "/api", "/signed-out", "/review"] as const;
