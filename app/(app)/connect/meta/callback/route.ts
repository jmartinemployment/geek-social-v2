import type { NextRequest } from "next/server";
import { actionApi } from "@/lib/geekapi/server";
import { connectAtCallback, finishConnect } from "@/lib/server/connect-callback";

/**
 * Where Meta sends the browser back after a Facebook or an Instagram sign-in: the one address the first GeekSocial app registered with
 * Meta's app. GeekAPI reads which of the two from the state it signed.
 */
export async function GET(request: NextRequest) {
  return finishConnect(await connectAtCallback(request.nextUrl.searchParams, "meta", actionApi.completeAtCallback));
}
