import { NextResponse } from "next/server";
import { fetchPublicReviewVideo } from "@/lib/geekapi/public-review";

/**
 * Unauthenticated byte-range proxy for a video belonging to an active, unrevoked, unexpired client review link.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ token: string; draftId: string }> },
) {
  const { token, draftId } = await context.params;
  if (!token || !draftId) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const upstream = await fetchPublicReviewVideo(token, draftId, request.headers.get("range"));
  if (!upstream.ok && upstream.status !== 206) {
    return NextResponse.json({ error: "Video not available." }, { status: upstream.status });
  }

  const headers = new Headers({
    "Content-Type": upstream.headers.get("content-type") ?? "video/mp4",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
  });
  for (const key of ["content-length", "content-range", "accept-ranges"] as const) {
    const val = upstream.headers.get(key);
    if (val) headers.set(key, val);
  }
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
