import "server-only";
import { isSessionEnded, refreshSession } from "@/lib/oauth-client";
import type { Session } from "@/lib/session";

/** GeekOAuth could not be asked, or answered something other than a verdict on the session. The session is untouched. */
export class SessionRenewalError extends Error {
  constructor(detail: string) {
    super(`Could not renew the sign-in with GeekOAuth: ${detail}`);
    this.name = "SessionRenewalError";
  }
}

export type Renewal = { kind: "current"; session: Session } | { kind: "renewed"; session: Session } | { kind: "ended" };

/** Renew when the access token has less than this left, so a request never starts with a token about to lapse. */
export const DEFAULT_MIN_VALIDITY_SECONDS = 60;

/**
 * How long a finished renewal is kept for the refresh token it replaced. GeekOAuth (OpenIddict 7.5, default left as it is)
 * accepts a redeemed refresh token again for 30 seconds, and this matches it: a request that still carries the old cookie
 * (one sent before the browser stored the renewed one) gets the same renewed session, not a second token family.
 */
export const RENEWAL_KEPT_MS = 30_000;

// GeekOAuth rotates refresh tokens. Requests that arrive together within one server process share a single refresh, and a
// request that arrives just after it shares its result. Two server instances can still both refresh inside GeekOAuth's
// window; each then holds a valid token, and the browser keeps whichever cookie it stored last.
const renewals = new Map<string, Promise<Session>>();

/**
 * The session with an access token valid for at least `minValiditySeconds`, renewing it when it is not. `ended` means
 * GeekOAuth refused the refresh token; the caller clears the session and sends the person to sign in. Any other failure
 * throws SessionRenewalError and leaves the session alone.
 */
export async function renewSession(session: Session, minValiditySeconds: number): Promise<Renewal> {
  const remaining = session.accessTokenExpiresAt - Math.floor(Date.now() / 1000);
  if (remaining >= minValiditySeconds) return { kind: "current", session };

  let pending = renewals.get(session.refreshToken);
  if (!pending) {
    const key = session.refreshToken;
    pending = refreshSession(session);
    renewals.set(key, pending);
    pending.then(
      // A one-shot removal of a finished renewal, not a poll of anything. unref: it never keeps the process alive.
      () => setTimeout(() => renewals.delete(key), RENEWAL_KEPT_MS).unref(),
      // A failed renewal is forgotten at once, so the next request asks GeekOAuth again.
      () => renewals.delete(key),
    );
  }
  try {
    return { kind: "renewed", session: await pending };
  } catch (err) {
    if (isSessionEnded(err)) return { kind: "ended" };
    throw new SessionRenewalError(err instanceof Error ? err.message || err.name : String(err));
  }
}
