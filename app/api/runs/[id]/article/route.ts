import { routeApi } from "@/lib/repurposing/server";
import { refusal } from "@/lib/route-answer";

/** A run's article as GeekAPI rendered it, for the planner's Copy. */
export async function GET(_request: Request, { params }: RouteContext<"/api/runs/[id]/article">) {
  const { id } = await params;
  try {
    return Response.json(await routeApi.article(id), { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return refusal(err);
  }
}
