import { isMediaFetch } from "@/lib/browser/library-rules";
import { routeApi } from "@/lib/geekapi/server";
import { refusal } from "@/lib/route-answer";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Authenticated media playback redirect for rendered long-form MP4s and thumbnails.
 * Calls GeekAPI's tenant-scoped `GET /api/geek-video/media/{mediaId}/url` endpoint,
 * validates the returned `geek-media` fetch address, and issues a 302 redirect
 * (`Cache-Control: no-store`) so HTML5 `<video>` handles HTTP byte-range seeking
 * directly without buffering large MP4 files in Next.js memory.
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
    const media = await routeApi.videoMediaUrl(trimmed);
    if (!isMediaFetch(media.url)) {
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
        location: media.url,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    return refusal(err);
  }
}
