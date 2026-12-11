"use server";

import { refresh } from "next/cache";
import { ApiError } from "@/lib/api-error";
import { postPublicReviewAction, type PublicReviewActionPayload } from "@/lib/geekapi/public-review";

export type ClientReviewActionResult = { ok: true; message: string } | { ok: false; error: string };

export async function submitClientReviewAction(
  token: string,
  payload: PublicReviewActionPayload,
): Promise<ClientReviewActionResult> {
  try {
    await postPublicReviewAction(token, payload);
    refresh();
    if (payload.action === "approve") return { ok: true, message: "Draft approved." };
    if (payload.action === "request_changes") return { ok: true, message: "Changes requested." };
    return { ok: true, message: "Comment posted." };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, error: err.message };
    throw err;
  }
}
