import { routeApi } from "@/lib/geekapi/server";
import { refusal } from "@/lib/route-answer";

/**
 * Proxies GeekAPI's deterministic QuestPDF White-Label Agency Report (`GET /api/publishing/analytics/report.pdf`).
 * Keeps OAuth tokens strictly server-side; the browser downloads the PDF through this same-origin Route Handler.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const days = url.searchParams.get("days") ?? "30";
  const title = url.searchParams.get("title") ?? undefined;
  const footer = url.searchParams.get("footer") ?? undefined;
  const includeLogo = url.searchParams.get("includeLogo") !== "false";

  try {
    const pdf = await routeApi.analyticsReportPdf({ days, title, footer, includeLogo });
    const headers = new Headers({
      "content-type": "application/pdf",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
    });
    const disposition = pdf.headers.get("content-disposition");
    headers.set("content-disposition", disposition ?? 'attachment; filename="social-performance-report.pdf"');
    return new Response(pdf.body, { headers });
  } catch (err) {
    return refusal(err);
  }
}
