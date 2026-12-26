import type { NextRequest } from "next/server";
import { actionApi } from "@/lib/geekapi/server";
import { connectAtCallback, finishConnect } from "@/lib/server/connect-callback";

/**
 * Where Meta Threads sends the browser back after a Threads OAuth sign-in (/connect/threads/callback).
 */
export async function GET(request: NextRequest) {
  return finishConnect(await connectAtCallback(request.nextUrl.searchParams, "threads", actionApi.completeAtCallback));
}
