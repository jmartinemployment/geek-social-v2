import { NextResponse } from "next/server";
import { fetchPublicReviewCarouselPdf } from "@/lib/geekapi/public-review";

/**
 * Unauthenticated proxy for a LinkedIn PDF carousel belonging to an active, unrevoked, unexpired client review link.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string; draftId: string }> },
) {
  const { token, draftId } = await context.params;
  if (!token || !draftId) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const upstream = await fetchPublicReviewCarouselPdf(token, draftId);
  if (!upstream.ok) {
    return NextResponse.json({ error: "PDF carousel not available." }, { status: upstream.status });
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/pdf",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
