import { routeApi } from "@/lib/repurposing/server";
import { refusal } from "@/lib/route-answer";

/**
 * A carousel draft as the PDF LinkedIn takes, made by GeekAPI with the deck renderer the judge measured it with, and passed
 * on as it came. The browser downloads it from this app; it never calls GeekAPI.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/held-posts/[id]/carousel.pdf">) {
  const { id } = await params;
  try {
    const pdf = await routeApi.carouselPdf(id);
    const headers = new Headers({ "content-type": "application/pdf", "cache-control": "no-store" });
    const disposition = pdf.headers.get("content-disposition");
    headers.set("content-disposition", disposition ?? `attachment; filename="carousel-${id}.pdf"`);
    return new Response(pdf.body, { headers });
  } catch (err) {
    return refusal(err);
  }
}
