import type { NextRequest } from "next/server";
import { actionApi } from "@/lib/geekapi/server";
import { connectAtCallback, finishConnect } from "@/lib/server/connect-callback";

/** Where Google sends the browser back after a YouTube sign-in: the address the first GeekSocial app registered with Google. */
export async function GET(request: NextRequest) {
  return finishConnect(await connectAtCallback(request.nextUrl.searchParams, "youtube", actionApi.completeAtCallback));
}
