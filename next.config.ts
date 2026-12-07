import type { NextConfig } from "next";
import { NOT_FOR_CRAWLERS } from "./lib/site-areas";

// The app behind sign-in, its API and the signed-out page are never indexed, before launch or after. The home page and the
// marketing pages carry no such header: they are for search engines. app/robots.ts closes the same areas to crawlers.
const NOINDEX = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The live bridge's SignalR client loads its Node transports with a runtime require, which a bundle would not find.
  serverExternalPackages: ["@microsoft/signalr", "ws"],
  // That require is not one build tracing can follow (HttpConnection: ws, eventsource; FetchHttpClient: tough-cookie,
  // fetch-cookie), so each is listed with its own dependencies. scripts/check-live-trace.mjs fails the build when one is
  // missing from the traced files of /api/live.
  outputFileTracingIncludes: {
    "/api/live": [
      "./node_modules/ws/**",
      "./node_modules/eventsource/**",
      "./node_modules/fetch-cookie/**",
      "./node_modules/set-cookie-parser/**",
      "./node_modules/tough-cookie/**",
      "./node_modules/psl/**",
      "./node_modules/punycode/**",
      "./node_modules/universalify/**",
      "./node_modules/url-parse/**",
      "./node_modules/querystringify/**",
      "./node_modules/requires-port/**",
    ],
  },
  // Runs became Post (7 Dec 2026): an old address, bookmarked or in the planner's history, opens the same screen at its new one.
  // Temporary (307), so a browser does not hold on to it. /runs/new comes first, because /runs/:id would take "new" as an id.
  async redirects() {
    return [
      { source: "/runs", destination: "/post", permanent: false },
      { source: "/runs/new", destination: "/post", permanent: false },
      { source: "/runs/:id", destination: "/post/:id", permanent: false },
    ];
  },
  async headers() {
    return NOT_FOR_CRAWLERS.map((area) => ({ source: `${area}/:path*`, headers: NOINDEX }));
  },
};

export default nextConfig;
