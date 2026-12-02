import type { NextConfig } from "next";

// Every page of this app is behind sign-in and none is ever indexable, before launch or after.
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
  async headers() {
    return [{ source: "/:path*", headers: NOINDEX }];
  },
};

export default nextConfig;
