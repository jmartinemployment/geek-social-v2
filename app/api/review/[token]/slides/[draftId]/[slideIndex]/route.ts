import { NextResponse } from "next/server";
import { fetchPublicReviewSlide } from "@/lib/geekapi/public-review";

/**
 * Unauthenticated proxy for one multi-image carousel slide belonging to an active, unrevoked, unexpired client review link.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string; draftId: string; slideIndex: string }> },
) {
  const { token, draftId, slideIndex } = await context.params;
  const idx = Number.parseInt(slideIndex, 10);
  if (!token || !draftId || !Number.isInteger(idx) || idx < 0 || idx > 20) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const upstream = await fetchPublicReviewSlide(token, draftId, idx);
  if (!upstream.ok) {
    return NextResponse.json({ error: "Carousel slide not available." }, { status: upstream.status });
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "image/jpeg",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
