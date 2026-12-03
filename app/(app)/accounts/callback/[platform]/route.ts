import { NextRequest, NextResponse } from "next/server";
import { ApiError } from "@/lib/api-error";
import { CONNECT_WORDS, isAccountPlatform } from "@/lib/accounts";
import { oauthConfig } from "@/lib/env";
import { actionApi } from "@/lib/repurposing/server";
import { type ConnectResult, writeConnectResult } from "@/lib/server/connect-result";

/**
 * Where a platform sends the browser back after its sign-in (GeekAPI's `{GEEK_SOCIAL_V2_APP_URL}/accounts/callback/{platform}`).
 * The single-use code is redeemed here, once, on the server; what it came to is kept in a cookie and the browser is sent on
 * to the accounts page, so a reload there shows the result again instead of spending the code twice. The platform's own
 * error text is never shown: an address anyone can make would otherwise put their words on this app's page.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/accounts/callback/[platform]">) {
  const { platform } = await params;
  const accounts = new URL("/accounts", oauthConfig.appOrigin);
  if (!isAccountPlatform(platform)) {
    return finish(accounts, {
      platform: "unknown",
      connected: [],
      notices: [],
      error: "A sign-in came back for a kind of account this app does not connect, so nothing was connected.",
      choice: null,
    });
  }

  const host = CONNECT_WORDS[platform].host;
  const query = request.nextUrl.searchParams;
  const refused = query.get("error");
  if (refused !== null) {
    const code = /^[a-z_]{1,40}$/i.test(refused) ? ` (${refused})` : "";
    return finish(accounts, { platform, connected: [], notices: [], error: `${host} did not connect the account${code}. Nothing was connected.`, choice: null });
  }

  const code = query.get("code");
  const state = query.get("state");
  if (!code || !state) {
    return finish(accounts, {
      platform,
      connected: [],
      notices: [],
      error: `${host} sent the browser back without a sign-in code, so nothing was connected. Start the connection again.`,
      choice: null,
    });
  }

  let result: ConnectResult;
  try {
    const outcome = await actionApi.completeConnect(platform, code, state);
    result = {
      platform,
      connected: outcome.connected.map((account) => account.displayName),
      notices: outcome.notices,
      error: null,
      choice: outcome.choiceId && outcome.choiceExpiresAt && outcome.choices.length > 0 ? { id: outcome.choiceId, expiresAt: outcome.choiceExpiresAt } : null,
    };
    if (result.connected.length === 0 && result.choice === null) {
      throw new ApiError("GeekAPI finished the sign-in with neither an account connected nor any to choose from.", 502, null);
    }
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    result = { platform, connected: [], notices: [], error: err.message, choice: null };
  }
  return finish(accounts, result);
}

function finish(accounts: URL, result: ConnectResult): NextResponse {
  const response = NextResponse.redirect(accounts, 303);
  writeConnectResult(response.cookies, result, Date.now());
  response.headers.set("cache-control", "no-store");
  return response;
}
