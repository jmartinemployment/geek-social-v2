import { routeApi } from "@/lib/geekapi/server";
import { refusal } from "@/lib/route-answer";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Authenticated media preview proxy for workspace files on the Media Server (images, videos, PDFs).
 * Streams bytes from GeekAPI's tenant-scoped GET /api/geek-content-creator/media/{mediaId}/preview
 * route with private browser caching and Range forwarding for smooth video playback.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/media/[id]/preview">,
) {
  const { id } = await params;
  const trimmed = id.trim();
  if (!UUID_PATTERN.test(trimmed)) {
    return Response.json(
      { error: "A valid media ID is required.", code: "invalid_request" },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  try {
    const upstream = await routeApi.mediaPreview(trimmed, request.headers.get("range"));
    const headers = new Headers({
      "content-type": upstream.headers.get("content-type") ?? "application/octet-stream",
      "cache-control": "private, max-age=300",
    });
    for (const key of ["content-length", "content-range", "accept-ranges", "content-disposition"] as const) {
      const val = upstream.headers.get(key);
      if (val) headers.set(key, val);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch (err) {
    return refusal(err);
  }
}
