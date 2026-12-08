import type { NextRequest } from "next/server";
import { CONNECT_WORDS, isAccountPlatform } from "@/lib/accounts";
import { actionApi } from "@/lib/geekapi/server";
import { connectResultOf, finishConnect } from "@/lib/server/connect-callback";

/**
 * Where a platform sent the browser back after its sign-in before GeekAPI sent the addresses the first GeekSocial app registered
 * (`{GEEK_SOCIAL_V2_APP_URL}/accounts/callback/{platform}`). GeekAPI now sends `/connect/{callback}/callback` (see
 * `app/(app)/connect`); this address is kept working. The code is redeemed as `lib/server/connect-callback.ts` says.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/accounts/callback/[platform]">) {
  const { platform } = await params;
  if (!isAccountPlatform(platform)) {
    return finishConnect({
      platform: "unknown",
      connected: [],
      notices: [],
      error: "A sign-in came back for a kind of account this app does not connect, so nothing was connected.",
      choice: null,
    });
  }

  const result = await connectResultOf(request.nextUrl.searchParams, { platform, host: CONNECT_WORDS[platform].host }, async (code, state) => ({
    platform,
    outcome: await actionApi.completeConnect(platform, code, state),
  }));
  return finishConnect(result);
}
