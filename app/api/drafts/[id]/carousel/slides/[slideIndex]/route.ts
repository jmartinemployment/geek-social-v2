import { routeApi } from "@/lib/geekapi/server";
import { refusal } from "@/lib/route-answer";

/**
 * Streams one deterministically rendered JPEG slide image for a carousel draft from GeekAPI.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; slideIndex: string }> },
) {
  const { id, slideIndex } = await params;
  const parsed = Number.parseInt(slideIndex, 10);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return Response.json({ error: "Slide index must be a non-negative integer." }, { status: 400 });
  }

  try {
    const slide = await routeApi.carouselSlideImage(id, parsed);
    const headers = new Headers({ "content-type": "image/jpeg", "cache-control": "no-store" });
    return new Response(slide.body, { headers });
  } catch (err) {
    return refusal(err);
  }
}
