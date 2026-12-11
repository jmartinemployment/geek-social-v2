import "server-only";
import { ApiError, readAnswer } from "@/lib/api-error";
import { apiUrl } from "@/lib/api-url";
import { errorText } from "@/lib/errors";
import type { DraftComment, PublicReviewView } from "@/lib/geekapi/review-types";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";

/**
 * Unauthenticated server-side client for GeekAPI's public external client review magic-link endpoints
 * (/api/publishing/review/{token}). Never sends a session cookie or workspace token.
 */
async function sendPublic(path: string, init: RequestInit = {}): Promise<Response> {
  const url = apiUrl(path);
  try {
    return await fetch(url, { ...init, cache: "no-store" });
  } catch (err) {
    throw new ApiError(`Could not reach GeekAPI: ${errorText(err)}.`, 0, "unreachable");
  }
}

export async function fetchPublicReview(token: string): Promise<PublicReviewView> {
  const response = await sendPublic(`/api/publishing/review/${encodeURIComponent(token)}`);
  return readAnswer<PublicReviewView>(response);
}

export async function fetchPublicReviewGraphic(token: string, draftId: string): Promise<Response> {
  return sendPublic(`/api/publishing/review/${encodeURIComponent(token)}/drafts/${encodeURIComponent(draftId)}/graphic.jpg`);
}

export type PublicReviewActionPayload = {
  action: "comment" | "approve" | "request_changes";
  draftId: string;
  comment?: string;
  authorName?: string;
};

export async function postPublicReviewAction(
  token: string,
  payload: PublicReviewActionPayload,
): Promise<AgentRunDraft | DraftComment> {
  const response = await sendPublic(`/api/publishing/review/${encodeURIComponent(token)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return readAnswer<AgentRunDraft | DraftComment>(response);
}
