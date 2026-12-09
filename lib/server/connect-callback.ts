import "server-only";
import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api-error";
import { CONNECT_CALLBACKS, CONNECT_WORDS, type ConnectCallback } from "@/lib/accounts";
import { oauthConfig } from "@/lib/env";
import type { CallbackOutcome } from "@/lib/geekapi/publishing/types";
import { type ConnectResult, writeConnectResult } from "@/lib/server/connect-result";

/**
 * Finishing a sign-in where the network sent the browser back: the single-use code is redeemed once, on the server, and what it came
 * to is kept in a cookie for the accounts page, so a reload there shows the result again instead of spending the code twice. The
 * network's own error text is never shown: an address anyone can make would otherwise put their words on this app's page.
 *
 * Two kinds of page use it. `/connect/{callback}/callback` is where GeekAPI sends every network now: the addresses the first GeekSocial
 * app registered (`CONNECT_CALLBACKS`). `/accounts/callback/{platform}` is the address GeekAPI sent before, kept working.
 */

/** Who the result is said to be for before GeekAPI has said which platform it was, and whose sign-in it was in words. */
export interface CallbackLabel {
  platform: string;
  host: string;
}

/**
 * What a network's own refusal word means, in this app's words, for the words that say what to do next; null for any other word.
 * LinkedIn answers `unauthorized_scope_error` when its app has not been granted a permission the sign-in asks for: for a LinkedIn Page
 * that is the Community Management API product, which LinkedIn must approve; for a profile, Share on LinkedIn and Sign In with
 * LinkedIn using OpenID Connect. The network's own description is never shown.
 */
function refusalWords(word: string | null, label: CallbackLabel): string | null {
  if (word === "unauthorized_scope_error") {
    const products =
      label.platform === "linkedin_organization"
        ? " LinkedIn grants a Page's permissions only to an app it has approved for the Community Management API, so GeekSocial's LinkedIn Pages app does not have that approval yet."
        : label.platform === "linkedin_member"
          ? " A profile's permissions come with the Share on LinkedIn and Sign In with LinkedIn using OpenID Connect products, so GeekSocial's LinkedIn profile app does not have both yet."
          : "";
    return `${label.host} refused the permissions this sign-in asks for (unauthorized_scope_error).${products} Nothing was connected.`;
  }
  if (word === "user_cancelled_login" || word === "user_cancelled_authorize") {
    return `The sign-in was cancelled at ${label.host} (${word}), so nothing was connected. Connect again and allow access to finish it.`;
  }
  return null;
}

/**
 * What a callback's query came to: the network's refusal, a return with no code, or the code and state traded by `complete`, which
 * answers the platform the sign-in was for and its outcome. A refusal from GeekAPI is said in GeekAPI's words; anything else thrown is
 * a fault in this app and is thrown on.
 */
export async function connectResultOf(
  query: URLSearchParams,
  label: CallbackLabel,
  complete: (code: string, state: string) => Promise<CallbackOutcome>,
): Promise<ConnectResult> {
  const failed = (error: string): ConnectResult => ({ platform: label.platform, connected: [], notices: [], error, choice: null });

  const refused = query.get("error");
  if (refused !== null) {
    const word = /^[a-z_]{1,40}$/i.test(refused) ? refused : null;
    return failed(refusalWords(word, label) ?? `${label.host} did not connect the account${word ? ` (${word})` : ""}. Nothing was connected.`);
  }

  const code = query.get("code");
  const state = query.get("state");
  if (!code || !state) {
    return failed(`${label.host} sent the browser back without a sign-in code, so nothing was connected. Start the connection again.`);
  }

  try {
    const { platform, outcome } = await complete(code, state);
    const result: ConnectResult = {
      platform,
      connected: outcome.connected.map((account) => account.displayName),
      notices: outcome.notices,
      error: null,
      choice: outcome.choiceId && outcome.choiceExpiresAt && outcome.choices.length > 0 ? { id: outcome.choiceId, expiresAt: outcome.choiceExpiresAt } : null,
    };
    if (result.connected.length === 0 && result.choice === null) {
      throw new ApiError("GeekAPI finished the sign-in with neither an account connected nor any to choose from.", 502, null);
    }
    return result;
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return failed(err.message);
  }
}

/**
 * A sign-in that came back to `/connect/{callback}/callback`. GeekAPI reads the platform from the state it signed and checks that it
 * returns here; the answer is checked once more, because the choice that may follow is made for the platform kept in the cookie.
 */
export function connectAtCallback(
  query: URLSearchParams,
  callback: ConnectCallback,
  completeAtCallback: (callback: ConnectCallback, code: string, state: string) => Promise<CallbackOutcome>,
): Promise<ConnectResult> {
  const platforms: readonly string[] = CONNECT_CALLBACKS[callback];
  const label = { platform: platforms.length === 1 ? platforms[0] : callback, host: CONNECT_WORDS[CONNECT_CALLBACKS[callback][0]].host };
  return connectResultOf(query, label, async (code, state) => {
    const answer = await completeAtCallback(callback, code, state);
    if (!platforms.includes(answer.platform)) {
      throw new ApiError(
        `GeekAPI finished this sign-in for "${answer.platform}", which does not return to this address. Check the list below for what was connected.`,
        502,
        null,
      );
    }
    return answer;
  });
}

/** Keeps the result for the accounts page and sends the browser there. */
export function finishConnect(result: ConnectResult): NextResponse {
  const response = NextResponse.redirect(new URL("/accounts", oauthConfig.appOrigin), 303);
  writeConnectResult(response.cookies, result, Date.now());
  response.headers.set("cache-control", "no-store");
  return response;
}
