import { z } from "zod";
import type { VideoType } from "../shared/desktop.ts";
import { waitWords } from "../shared/words.ts";
import { StorageRefusedError } from "./locked-file.ts";
import { MEDIA_UPLOAD, UPLOAD_TOKENS } from "./settings.ts";
import { SignInFailure, SignedOutError } from "./sign-in.ts";

/** How long one call to GeekAPI may take, its answer included, before it is given up. */
export const CALL_TIMEOUT_MS = 30_000;
const LARGEST_ANSWER = 64 * 1024;

/** What GeekAPI is told before an upload: the file's own name, its type and its exact size. */
export interface TokenRequest {
  fileName: string;
  contentType: VideoType;
  bytes: number;
}

/** Where and with what the file goes: one file, this one, until `expiresAt`. */
export interface UploadTicket {
  mediaId: string;
  uploadUrl: typeof MEDIA_UPLOAD;
  token: string;
  expiresAt: string;
  maxBytes: number;
}

/** GeekAPI did not give a ticket. `message` is a sentence for the person: GeekAPI's own, or the uploader's. */
export class GeekApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(message: string, status: number, code: string | null, cause?: unknown) {
    super(message, { cause });
    this.name = "GeekApiError";
    this.status = status;
    this.code = code;
  }
}

/** The person cancelled while GeekAPI was being asked. */
export class CancelledError extends Error {
  constructor() {
    super("The upload was cancelled before anything was sent.");
    this.name = "CancelledError";
  }
}

const ticket = z.object({
  mediaId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
  uploadUrl: z.string(),
  token: z.string().regex(/^[\w-]+\.[\w-]+\.[\w-]+$/),
  expiresAt: z.iso.datetime({ offset: true }),
  maxBytes: z.number().int().positive(),
});
const failure = z.object({ error: z.string().min(1).max(1000), code: z.string().min(1).max(100) });

export type AccessToken = (renew?: boolean) => Promise<string>;

/**
 * Asks GeekAPI for an upload token, as the signed-in person. The sign-in goes to GeekAPI and nowhere else, no redirect is followed,
 * and every call has a timeout. A 401 renews the sign-in once and asks once more. A refusal is said in GeekAPI's own sentence,
 * which is written for people; nothing else from a response body is ever shown. The answer is checked before any of it is used,
 * and an answer that names any upload address but the media server's is refused.
 */
export function uploadTokens(accessToken: AccessToken, send: typeof fetch = fetch, timeoutMs = CALL_TIMEOUT_MS) {
  const ask = async (file: TokenRequest, renew: boolean, signal: AbortSignal): Promise<{ status: number; text: string }> => {
    const token = await tokenOrRefusal(accessToken, renew);
    const response = await send(UPLOAD_TOKENS, {
      method: "POST",
      redirect: "error",
      signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ fileName: file.fileName, contentType: file.contentType, bytes: file.bytes }),
    });
    return { status: response.status, text: await response.text() };
  };

  return async (file: TokenRequest, cancelled?: AbortSignal): Promise<UploadTicket> => {
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = cancelled ? AbortSignal.any([timeout, cancelled]) : timeout;
    let answer: { status: number; text: string };
    try {
      answer = await ask(file, false, signal);
      if (answer.status === 401) answer = await ask(file, true, signal);
    } catch (err) {
      if (err instanceof GeekApiError) throw err;
      if (cancelled?.aborted) throw new CancelledError();
      if (timeout.aborted) throw new GeekApiError(`GeekAPI did not answer within ${waitWords(timeoutMs)}, so nothing was uploaded.`, 0, "timeout", err);
      throw new GeekApiError("GeekAPI could not be reached, so nothing was uploaded. Check the internet connection.", 0, "unreachable", err);
    }
    if (answer.status !== 200) throw refusalOf(answer);
    const parsed = ticket.safeParse(parseJson(answer.text));
    if (!parsed.success) throw new GeekApiError("GeekAPI's answer was not an upload ticket the uploader understands, so nothing was uploaded.", 200, "bad_answer", parsed.error);
    const { uploadUrl, ...rest } = parsed.data;
    if (uploadUrl !== MEDIA_UPLOAD) throw new GeekApiError("GeekAPI named an upload address other than the media server's, so nothing was sent.", 200, "wrong_upload_url");
    if (rest.maxBytes < file.bytes) throw new GeekApiError("GeekAPI's upload ticket does not cover the whole file, so nothing was sent.", 200, "ticket_too_small");
    return { ...rest, uploadUrl };
  };
}

/** A token, or a refusal that says nothing was asked of GeekAPI. */
async function tokenOrRefusal(accessToken: AccessToken, renew: boolean): Promise<string> {
  try {
    return await accessToken(renew);
  } catch (err) {
    if (err instanceof SignedOutError || err instanceof StorageRefusedError) throw new GeekApiError(err.message, 401, "signed_out", err);
    if (err instanceof SignInFailure) throw new GeekApiError(err.message, 0, "sign_in_unavailable", err);
    throw new GeekApiError("GeekOAuth could not be reached to renew your sign-in, so nothing was asked of GeekAPI.", 0, "sign_in_unavailable", err);
  }
}

function refusalOf({ status, text }: { status: number; text: string }): GeekApiError {
  const parsed = failure.safeParse(text.length > LARGEST_ANSWER ? null : parseJson(text));
  if (parsed.success) return new GeekApiError(parsed.data.error, status, parsed.data.code);
  if (status === 401) return new GeekApiError("GeekAPI did not accept your sign-in (HTTP 401). Sign out, then sign in again.", status, null);
  if (status === 403) return new GeekApiError("Your sign-in is not allowed to upload to Geek-Social-v2 (HTTP 403).", status, null);
  return new GeekApiError(`GeekAPI refused the upload (HTTP ${status}).`, status, null);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // Not JSON is not an answer the uploader reads. The status is said instead, and the body is never shown.
    return null;
  }
}
