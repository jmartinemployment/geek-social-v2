import "server-only";
import { ApiError } from "@/lib/api-error";

/**
 * How a Route Handler the browser fetches answers a refusal: GeekAPI's own sentence and code, with its status. A failure
 * that never reached GeekAPI (status 0) is a 502. Anything that is not an ApiError is a bug and is thrown.
 */
export function refusal(err: unknown): Response {
  if (!(err instanceof ApiError)) throw err;
  return Response.json({ error: err.message, code: err.code }, { status: err.status >= 400 ? err.status : 502 });
}
