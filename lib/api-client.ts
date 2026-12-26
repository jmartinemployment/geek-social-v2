import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ApiError } from "@/lib/api-error";
import { apiUrl } from "@/lib/api-url";
import { errorText } from "@/lib/errors";
import { clearActiveWorkspaceId, readActiveWorkspaceId } from "@/lib/server/active-workspace";
import { clearSession, readSession, writeSession, type Session } from "@/lib/session";
import { DEFAULT_MIN_VALIDITY_SECONDS, renewSession, SessionRenewalError, type Renewal } from "@/lib/session-renewal";

/**
 * Calls GeekAPI as the signed-in person: the access token from the encrypted session cookie goes in the Authorization
 * header. Only GeekAPI's origin is ever sent the token (`apiUrl`).
 *
 * Two ways in, because a page render cannot write cookies:
 * - `sendWhileRendering` is for Server Components. It never renews: GeekOAuth rotates refresh tokens, and a renewal whose
 *   replacement cannot be stored would leave the browser holding a spent token, so the next click would sign the person
 *   out. `proxy.ts` renews ahead of every page, so the token a render finds is current. A 401 here is returned as it came.
 * - `sendFromAction` and `sendFromRoute` are for Server Actions and Route Handlers, where cookies can be written. They renew
 *   when the token is about to lapse and store the result, and on a 401 renew once and retry once.
 */
export type Send = (path: string, init?: RequestInit) => Promise<Response>;

const SESSION_ENDED = "Your sign-in has ended. Sign in again.";

export const sendWhileRendering: Send = async (path, init = {}) => {
  const jar = await cookies();
  const session = await readSession(jar);
  if (!session) redirect("/api/auth/login");
  return send(apiUrl(path), init, session, readActiveWorkspaceId(jar));
};

/** For a Server Action: an ended sign-in clears the cookies and goes to sign-in. */
export const sendFromAction: Send = (path, init = {}) => sendRenewing(path, init, "redirect");

/** For a Route Handler the browser calls with fetch: an ended sign-in clears the cookies and is a 401 ApiError. */
export const sendFromRoute: Send = (path, init = {}) => sendRenewing(path, init, "throw");

async function sendRenewing(path: string, init: RequestInit, onEnded: "redirect" | "throw"): Promise<Response> {
  const url = apiUrl(path);
  const jar = await cookies();
  const stored = await readSession(jar);
  if (!stored) return endSession(jar, onEnded);
  const workspaceId = readActiveWorkspaceId(jar);

  const first = await renew(stored, DEFAULT_MIN_VALIDITY_SECONDS);
  if (first.kind === "ended") return endSession(jar, onEnded);
  if (first.kind === "renewed") await writeSession(jar, jar, first.session);
  const session = first.session;

  const response = await send(url, init, session, workspaceId);
  if (response.status !== 401) return response;

  // GeekAPI refused a token that looked valid (revoked, or the clocks disagree). Renew once and retry once.
  const second = await renew(session, Number.POSITIVE_INFINITY);
  if (second.kind === "ended") return endSession(jar, onEnded);
  if (second.kind === "current") return response;
  await response.body?.cancel();
  await writeSession(jar, jar, second.session);
  return send(url, init, second.session, workspaceId);
}

/** GeekOAuth could not be asked: not a verdict on the session, so the cookies stay and the person is told. */
async function renew(session: Session, minValiditySeconds: number): Promise<Renewal> {
  try {
    return await renewSession(session, minValiditySeconds);
  } catch (err) {
    if (err instanceof SessionRenewalError) throw new ApiError(err.message, 502, "oauth_unreachable");
    throw err;
  }
}

/**
 * The one place a failure to reach GeekAPI is named as that. Only the fetch itself is wrapped, so a bug in this app is never
 * reported as GeekAPI being unreachable.
 */
async function send(url: URL, init: RequestInit, session: Session, workspaceId: string | null): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${session.accessToken}`);
  if (workspaceId && !headers.has("X-Workspace-Id")) {
    headers.set("X-Workspace-Id", workspaceId);
  }
  try {
    return await fetch(url, { ...init, headers, cache: "no-store" });
  } catch (err) {
    throw new ApiError(`Could not reach GeekAPI: ${errorText(err)}.`, 0, "unreachable");
  }
}

async function endSession(jar: Awaited<ReturnType<typeof cookies>>, onEnded: "redirect" | "throw"): Promise<never> {
  clearSession(jar, jar);
  clearActiveWorkspaceId(jar);
  if (onEnded === "throw") throw new ApiError(SESSION_ENDED, 401, "session_ended");
  redirect("/api/auth/login");
}
