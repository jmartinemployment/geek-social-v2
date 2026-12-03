import { NextRequest } from "next/server";
import { routeApi } from "@/lib/geekapi/server";
import { refusal } from "@/lib/route-answer";

/**
 * A run's steps after `after`, for the timeline catching up. The browser never calls GeekAPI; this calls it as the
 * signed-in person and answers with what GeekAPI answered.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/runs/[id]/steps">) {
  const { id } = await params;
  const raw = request.nextUrl.searchParams.get("after");
  const after = raw === null || raw === "" ? null : Number(raw);
  if (after !== null && (!Number.isSafeInteger(after) || after < 0)) {
    return Response.json({ error: "after must be a step's number.", code: "invalid_request" }, { status: 400 });
  }
  try {
    return Response.json(await routeApi.steps(id, after), { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return refusal(err);
  }
}
