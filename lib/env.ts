import "server-only";
import { z } from "zod";

/**
 * The server's environment, checked once when this module is first imported (at server start through
 * `instrumentation.ts`, and at build time when a route imports it). A missing or malformed value stops the start or the
 * build with every problem named, instead of surfacing as a failed sign-in or a call to the wrong GeekAPI later. Values
 * are never printed, only the names of the variables that are wrong. Nothing here has a default.
 */

function isLoopback(url: URL): boolean {
  return url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
}

/** An https address, or an http one only for a machine's own loopback. */
const httpsUrl = z.url().refine(
  (value) => {
    const url = new URL(value);
    return url.protocol === "https:" || (url.protocol === "http:" && isLoopback(url));
  },
  { message: "must be an https address (http is accepted only for localhost)" },
);

/** An origin and nothing more: no path, query or fragment, so every route is built from it the same way. */
const origin = httpsUrl.refine(
  (value) => {
    const url = new URL(value);
    return (url.pathname === "/" || url.pathname === "") && !url.search && !url.hash;
  },
  { message: "must be an origin only, with no path, query or fragment" },
);

const schema = z.object({
  /** GeekOAuth's issuer, exactly as its discovery document names it, e.g. https://auth.geekatyourspot.com. */
  OAUTH_ISSUER_URL: httpsUrl.transform((value) => value.replace(/\/+$/, "")),
  /** The public client's id in GeekOAuth: geek-social-v2. It has no secret, so none is read. */
  OAUTH_CLIENT_ID: z.string().trim().min(1, "must not be empty"),
  /** This app's callback, registered on the client: <app origin>/api/auth/callback. */
  OAUTH_REDIRECT_URI: httpsUrl.refine((value) => new URL(value).pathname === "/api/auth/callback" && !value.includes("?"), {
    message: "must end with /api/auth/callback and carry no query",
  }),
  /** Key material for the encrypted session and sign-in cookies. */
  SESSION_SECRET: z.string().min(32, "must be at least 32 characters"),
  /** GeekAPI's origin. Read on the server only: the browser never calls GeekAPI. */
  GEEK_API_URL: origin.transform((value) => value.replace(/\/+$/, "")),
});

export type ServerEnvironment = z.infer<typeof schema>;

export function parseEnvironment(source: Record<string, string | undefined>): ServerEnvironment {
  const result = schema.safeParse({
    OAUTH_ISSUER_URL: source.OAUTH_ISSUER_URL,
    OAUTH_CLIENT_ID: source.OAUTH_CLIENT_ID,
    OAUTH_REDIRECT_URI: source.OAUTH_REDIRECT_URI,
    SESSION_SECRET: source.SESSION_SECRET,
    GEEK_API_URL: source.GEEK_API_URL,
  });
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join(".") || "(environment)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`The Geek-Social-v2 server environment is not valid:\n${problems}`);
  }
  return result.data;
}

export const env = parseEnvironment(process.env);

const redirectUri = new URL(env.OAUTH_REDIRECT_URI);

export const oauthConfig = {
  issuer: env.OAUTH_ISSUER_URL,
  clientId: env.OAUTH_CLIENT_ID,
  redirectUri: env.OAUTH_REDIRECT_URI,
  /** This app's own origin, taken from the registered callback. */
  appOrigin: redirectUri.origin,
  /** A public page, so signing out does not bounce straight back into a sign-in prompt. */
  postLogoutRedirectUri: `${redirectUri.origin}/signed-out`,
  /**
   * geek-social-v2.manage is what GeekAPI's routes and hubs check for this app: GeekOAuth is shared across
   * Geek apps, so a valid token proves only that someone signed in somewhere. roles puts the person's GeekOAuth roles in
   * the token: GeekAPI shows the Content Creator projects to whoever holds "operator", given on GeekOAuth's admin screen
   * (7 Dec 2026; it replaced a sealed GeekAPI setting).
   */
  scope: "openid profile email offline_access roles geek-social-v2.manage",
  /** Cookies are Secure whenever the app is served over https. */
  cookieSecure: redirectUri.protocol === "https:",
  /** An http issuer (a local GeekOAuth) is allowed only because the schema accepted it for loopback. */
  allowInsecureIssuer: new URL(env.OAUTH_ISSUER_URL).protocol === "http:",
} as const;

export const apiConfig = {
  baseUrl: env.GEEK_API_URL,
  /** GeekAPI's hubs the live bridge holds: Content Creator's runs, drafts and stored media, Publishing's posts, and Geek-Video's projects and renders. */
  hubUrls: {
    agentRuns: `${env.GEEK_API_URL}/hubs/workflow-realtime`,
    publishing: `${env.GEEK_API_URL}/hubs/publishing`,
    video: `${env.GEEK_API_URL}/hubs/video-realtime`,
  },
} as const;
