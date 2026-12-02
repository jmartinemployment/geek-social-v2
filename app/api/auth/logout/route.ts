import { NextRequest, NextResponse } from "next/server";
import { oauthConfig } from "@/lib/env";
import { errorText } from "@/lib/errors";
import { endSessionUrl, revokeRefreshToken } from "@/lib/oauth-client";
import { isSameOriginWrite } from "@/lib/same-origin";
import { clearSession, readSession } from "@/lib/session";

/**
 * RP-initiated logout, called with fetch from the navbar (never a form post, so the page is not reloaded to sign out). It
 * revokes the refresh token at GeekOAuth, clears this app's session cookies, and answers `{ redirectTo }`: GeekOAuth's
 * end_session_endpoint with the ID token as the hint, or the signed-out page when there was no session. The browser then
 * navigates there. POST only, and only from this app's own origin, so another site cannot sign a person out.
 *
 * The cookies are cleared whatever GeekOAuth answers. What GeekOAuth could not do is said, with a 502, because the person
 * needs to know their sign-in there was not ended.
 */
export async function POST(request: NextRequest) {
  if (!isSameOriginWrite(request, oauthConfig.appOrigin)) {
    return NextResponse.json({ error: "Sign-out must be requested from this app." }, { status: 403 });
  }

  const session = await readSession(request.cookies);
  const signedOut = new URL("/signed-out", oauthConfig.appOrigin).toString();
  if (!session) {
    const response = NextResponse.json({ redirectTo: signedOut });
    clearSession(response.cookies, request.cookies);
    return response;
  }

  const problems: string[] = [];
  try {
    await revokeRefreshToken(session.refreshToken);
  } catch (err) {
    problems.push(`its refresh token could not be revoked (${errorText(err)})`);
  }
  let redirectTo = signedOut;
  try {
    redirectTo = (await endSessionUrl(session.idToken)).toString();
  } catch (err) {
    problems.push(`its sign-in session could not be ended (${errorText(err)}), so signing in again may not ask for a password until you sign out there`);
  }

  const response =
    problems.length === 0
      ? NextResponse.json({ redirectTo })
      : NextResponse.json(
          { error: `Signed out of Geek-Social-v2, but GeekOAuth could not be reached: ${problems.join("; ")}.`, redirectTo },
          { status: 502 },
        );
  clearSession(response.cookies, request.cookies);
  return response;
}
