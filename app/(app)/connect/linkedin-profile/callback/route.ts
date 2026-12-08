import type { NextRequest } from "next/server";
import { actionApi } from "@/lib/geekapi/server";
import { connectAtCallback, finishConnect } from "@/lib/server/connect-callback";

/** Where LinkedIn sends the browser back after a profile sign-in: the address the first GeekSocial app registered with LinkedIn. */
export async function GET(request: NextRequest) {
  return finishConnect(await connectAtCallback(request.nextUrl.searchParams, "linkedin-profile", actionApi.completeAtCallback));
}
