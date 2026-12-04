import type { z } from "zod";

/**
 * GeekAPI's refusals, read the same way wherever they arrive. GeekAPI answers every failure on the routes this app calls with
 * `{ error, code }`; this keeps its own sentence and code so the screen says what GeekAPI said.
 */

export class ApiError extends Error {
  readonly status: number;
  /** GeekAPI's failure code (StoreFailureCodes), or this app's own for a failure that never reached it. */
  readonly code: string | null;

  constructor(message: string, status: number, code: string | null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** A read that failed, kept as data so the page can say so in place. Only an ApiError becomes one; a bug still throws. */
export type Outcome<T> = { ok: true; value: T } | { ok: false; error: { message: string; status: number; code: string | null } };

export function failed(err: ApiError): Outcome<never> {
  return { ok: false, error: { message: err.message, status: err.status, code: err.code } };
}

/**
 * Reads a refused response into an error carrying GeekAPI's own sentence and code. A 401 or a 403 from the scope policy may
 * come with no body at all, so each is named for what it means here.
 */
export function refusalFrom(status: number, statusText: string, body: string): ApiError {
  let parsed: unknown = null;
  try {
    parsed = body ? JSON.parse(body) : null;
  } catch {
    parsed = null;
  }

  if (parsed && typeof parsed === "object") {
    const fields = parsed as Record<string, unknown>;
    const error = typeof fields.error === "string" ? fields.error.trim() : "";
    const code = typeof fields.code === "string" ? fields.code : null;
    if (error) return new ApiError(error, status, code);
    const title = typeof fields.title === "string" ? fields.title.trim() : "";
    const detail = typeof fields.detail === "string" ? fields.detail.trim() : "";
    if (title) return new ApiError([title, detail].filter(Boolean).join(" "), status, code);
  }

  if (status === 403 && !body.trim()) {
    return new ApiError(
      "Your sign-in does not carry the geek-social-v2.manage permission. Sign out and back in; if this stays, the account needs that scope granted in GeekOAuth.",
      403,
      "forbidden",
    );
  }
  if (status === 401 && !body.trim()) {
    return new ApiError("GeekAPI refused your sign-in. Sign in again.", 401, "session_ended");
  }

  const text = body.trim() || `${status} ${statusText}`.trim();
  return new ApiError(`GeekAPI answered ${status}: ${text.slice(0, 300)}`, status, null);
}

/** Reads GeekAPI's answer into the value it promises, or into the error that names what went wrong. */
export async function readAnswer<T>(response: Response): Promise<T> {
  const body = await response.text();
  if (!response.ok) throw refusalFrom(response.status, response.statusText, body);
  if (!body) {
    throw new ApiError(`GeekAPI answered ${response.status} with no body where the route promises one.`, response.status, null);
  }
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new ApiError(`GeekAPI answered ${response.status} with a body that is not JSON: ${body.slice(0, 300)}`, response.status, null);
  }
}

/**
 * Reads GeekAPI's answer and checks it against what this app reads from it. An answer missing a field the screens depend on (for
 * example a workspace with no `demo`, from a GeekAPI older than this app) is refused with the field named, never read as false.
 */
export async function readChecked<T>(response: Response, schema: z.ZodType<T>, what: string): Promise<T> {
  const value = await readAnswer<unknown>(response);
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.slice(0, 3).map((issue) => `${issue.path.join(".") || "the answer"}: ${issue.message}`);
  throw new ApiError(`GeekAPI's answer for ${what} is not what this app reads (${problems.join("; ")}).`, response.status, null);
}

/** Reads an answer whose body is not used: any 2xx is success, anything else is the refusal it carries. */
export async function readAccepted(response: Response): Promise<void> {
  if (response.ok) {
    await response.body?.cancel();
    return;
  }
  throw refusalFrom(response.status, response.statusText, await response.text());
}
