import { routeApi } from "@/lib/geekapi/server";
import { refusal } from "@/lib/route-answer";

/**
 * A graphic draft's JPEG (one size of one graphic, for a social place or an ad), as GeekAPI reads it from the media server: the very
 * bytes its post sends or its ad is made from, passed on as they came. The browser shows and downloads it from this app; it never
 * calls GeekAPI.
 *
 * When `?file=<mediaId>` is present (content-versioned per `lib/draft-graphic.ts`), private browser caching avoids re-downloading
 * every JPEG from the media server on scroll or view switches while keeping redrawn versions cache-busted by their new mediaId.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/drafts/[id]/graphic.jpg">) {
  const { id } = await params;
  const file = new URL(request.url).searchParams.get("file");
  const cacheControl = file && file.trim().length > 0 ? "private, max-age=300" : "no-store";

  try {
    const jpeg = await routeApi.graphicJpeg(id);
    const headers = new Headers({ "content-type": "image/jpeg", "cache-control": cacheControl });
    const disposition = jpeg.headers.get("content-disposition");
    headers.set("content-disposition", disposition ?? `inline; filename="graphic-${id}.jpg"`);
    return new Response(jpeg.body, { headers });
  } catch (err) {
    return refusal(err);
  }
}
