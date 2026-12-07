import { readAnswer } from "@/lib/api-error";
import { LOGO_COLOURS, type LogoColour } from "@/lib/geekapi/library-types";
import { routeApi } from "@/lib/geekapi/server";
import { refusal } from "@/lib/route-answer";

/**
 * The white or black logo's file, as GeekAPI reads it from the media server, for Media Library settings to show
 * (plans/workflow-ready-to-test.md Step 2a, Phase D). The browser gets it from this site; it never calls GeekAPI.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/library/logos/[colour]">) {
  const { colour } = await params;
  if (!(LOGO_COLOURS as readonly string[]).includes(colour)) return Response.json({ error: "A logo is white or black.", code: "not_found" }, { status: 404 });
  try {
    const answer = await routeApi.logoFile(colour as LogoColour);
    if (!answer.ok) await readAnswer(answer);
    return new Response(answer.body, {
      headers: { "content-type": answer.headers.get("content-type") ?? "application/octet-stream", "cache-control": "no-store" },
    });
  } catch (err) {
    return refusal(err);
  }
}
