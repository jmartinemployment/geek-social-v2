import "server-only";
import { z } from "zod";
import { oauthConfig } from "@/lib/env";

/**
 * What a finished sign-in came to, carried from the callback to the accounts page in one HttpOnly cookie, so a reload of
 * the page shows the same thing instead of spending the platform's single-use code again (v1 redeemed it in the browser,
 * and a reload reported a false failure). When the sign-in offered several accounts, GeekAPI holds the offer, tokens and
 * all, and the cookie carries only the id it gave for it and when the choice lapses: the page asks GeekAPI for the
 * accounts' names by that id, so the number of accounts never meets the cookie's size. The cookie lives only under
 * /accounts, at most as long as the choice, and is cleared once the choice is made or the result dismissed.
 */

export const CONNECT_COOKIE = "gs2_connect";
const COOKIE_PATH = "/accounts";
/** A cookie's name, value and attributes together must stay under 4 KB; this leaves room for the rest. */
export const MAX_VALUE_LENGTH = 3800;
const RESULT_SECONDS = 10 * 60;

const resultSchema = z.object({
  platform: z.string().min(1),
  connected: z.array(z.string()),
  notices: z.array(z.string()),
  error: z.string().nullable(),
  choice: z.object({ id: z.uuid(), expiresAt: z.string().min(1) }).nullable(),
});
export type ConnectResult = z.infer<typeof resultSchema>;

/** The result as the page shows it: the choice is read from GeekAPI by its id, so the page is not handed the id. */
export type ConnectResultView = Omit<ConnectResult, "choice">;

interface CookieJar {
  get(name: string): { value: string } | undefined;
}
interface CookieSetter {
  set(name: string, value: string, options: { httpOnly: true; secure: boolean; sameSite: "lax"; path: string; maxAge: number }): unknown;
}

/** The cookie's value for a result, or null when it does not fit one cookie. */
export function encodeConnectResult(result: ConnectResult): string | null {
  const value = encodeURIComponent(JSON.stringify(result));
  return value.length <= MAX_VALUE_LENGTH ? value : null;
}

/**
 * Stores a result for the accounts page. The choice's id and time always fit; what can outgrow one cookie is the words around
 * it. Notes too long to carry are replaced by one that says so, and then a list of connected accounts too long to carry by one
 * that says how many were connected and that they are in the list. Nothing is dropped without saying it was.
 */
export function writeConnectResult(jar: CookieSetter, result: ConnectResult, now: number): void {
  const notices =
    result.notices.length === 0 ? [] : [`What the sign-in said about the accounts (${result.notices.length} notes) is too long to show here.`];
  const connectedTooLong =
    result.connected.length === 0
      ? result.error
      : [`${result.connected.length} accounts were connected, but their names are too long to show here. They are in the list below.`, result.error]
          .filter(Boolean)
          .join(" ");
  const value =
    encodeConnectResult(result) ??
    encodeConnectResult({ ...result, notices }) ??
    encodeConnectResult({ ...result, notices, connected: [], error: connectedTooLong });
  if (value === null) throw new Error("Even the shortened connect result does not fit one cookie.");

  const until = result.choice ? Math.floor((new Date(result.choice.expiresAt).getTime() - now) / 1000) : RESULT_SECONDS;
  jar.set(CONNECT_COOKIE, value, { httpOnly: true, secure: oauthConfig.cookieSecure, sameSite: "lax", path: COOKIE_PATH, maxAge: Math.max(until, 1) });
}

/** The result as the page shows it, without the choice's id: the page reads the choice from GeekAPI on the server. */
export function connectResultForPage(result: ConnectResult): ConnectResultView {
  return { platform: result.platform, connected: result.connected, notices: result.notices, error: result.error };
}

export function clearConnectResult(jar: CookieSetter): void {
  jar.set(CONNECT_COOKIE, "", { httpOnly: true, secure: oauthConfig.cookieSecure, sameSite: "lax", path: COOKIE_PATH, maxAge: 0 });
}

/** The stored result: none, the result, or a cookie that could not be read (said, never treated as none). */
export function readConnectResult(jar: CookieJar): { kind: "none" } | { kind: "result"; result: ConnectResult } | { kind: "unreadable" } {
  const raw = jar.get(CONNECT_COOKIE)?.value;
  if (!raw) return { kind: "none" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeURIComponent(raw));
  } catch {
    return { kind: "unreadable" };
  }
  const read = resultSchema.safeParse(parsed);
  return read.success ? { kind: "result", result: read.data } : { kind: "unreadable" };
}
