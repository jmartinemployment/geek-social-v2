import type { NextRequest } from "next/server";
import { actionApi } from "@/lib/geekapi/server";
import { connectAtCallback, finishConnect } from "@/lib/server/connect-callback";

/**
 * Where Meta's Instagram API with Instagram Login sends the browser back after sign-in (/connect/instagram/callback).
 */
export async function GET(request: NextRequest) {
  return finishConnect(await connectAtCallback(request.nextUrl.searchParams, "instagram", actionApi.completeAtCallback));
}
