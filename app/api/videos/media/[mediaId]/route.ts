import { isMediaFetch } from "@/lib/browser/library-rules";
import { routeApi } from "@/lib/geekapi/server";
import { refusal } from "@/lib/route-answer";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Authenticated media playback redirect for rendered long-form MP4s and thumbnails.
 * Looks up the workspace's short-lived signed `geek-media` fetch address via GeekAPI
 * and issues a 302 redirect (`Cache-Control: no-store`) so HTML5 `<video>` handles
 * byte-range seeking directly without buffering large MP4 files in Next.js memory.
 */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/videos/media/[mediaId]">,
) {
  const { mediaId } = await params;
  const trimmed = mediaId.trim();
  if (!UUID_PATTERN.test(trimmed)) {
    return Response.json(
      { error: "A valid media ID is required.", code: "invalid_request" },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  try {
    const unsaved = await routeApi.unsavedMedia();
    const target = trimmed.toLowerCase();
    const match = unsaved.media.find((item) => item.mediaId.toLowerCase() === target);
    if (!match) {
      return Response.json(
        {
          error: "This media file is not available on staging for your workspace.",
          code: "not_found",
        },
        { status: 404, headers: { "cache-control": "no-store" } },
      );
    }

    if (!isMediaFetch(match.fetchUrl)) {
      return Response.json(
        {
          error: "The media server returned an unexpected fetch address.",
          code: "invalid_media_url",
        },
        { status: 502, headers: { "cache-control": "no-store" } },
      );
    }

    return new Response(null, {
      status: 302,
      headers: {
        location: match.fetchUrl,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    return refusal(err);
  }
}
