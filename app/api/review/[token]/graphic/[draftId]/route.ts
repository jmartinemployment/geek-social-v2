import { NextResponse } from "next/server";
import { fetchPublicReviewGraphic } from "@/lib/geekapi/public-review";

/**
 * Unauthenticated proxy for a graphic belonging to an active, unrevoked, unexpired client review link.
 * GeekAPI verifies the SHA-256 token hash and that draftId is inside the link's scoped draft_ids.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string; draftId: string }> },
) {
  const { token, draftId } = await context.params;
  if (!token || !draftId) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const upstream = await fetchPublicReviewGraphic(token, draftId);
  if (!upstream.ok) {
    return NextResponse.json({ error: "Graphic not available." }, { status: upstream.status });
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
