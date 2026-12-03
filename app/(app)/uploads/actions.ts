"use server";

import { refresh } from "next/cache";
import { ApiError } from "@/lib/api-error";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import { readTicket, ticketRequestShape, type TicketReading } from "@/lib/upload/ticket";

/** Deletes one of the workspace's files. GeekAPI refuses while a run or a post still uses it, and that refusal is shown as it is. */
export async function deleteMedia(mediaId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.deleteMedia(mediaId);
    return "Deleted.";
  });
  if (result.ok) refresh();
  return result;
}

/**
 * Asks GeekAPI, as the signed-in person, for the ticket that lets the Geek-Social-v2 app send one file to the media server. The
 * page hands it to the app at once. A refusal is said in GeekAPI's own words; a ticket that names another address or covers fewer
 * bytes than the file is refused here, and nothing is sent.
 */
export async function askUploadTicket(request: unknown): Promise<TicketReading> {
  const checked = ticketRequestShape.safeParse(request);
  if (!checked.success) return {
      ok: false,
      error: "That is not a file this site can upload: a video of up to 10 GB, an image (PNG, JPEG, WebP, AVIF or GIF) of up to 50 MB, or a PDF of up to 100 MB, with a name.",
    };
  try {
    return readTicket(await actionApi.uploadTicket(checked.data), checked.data.bytes);
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, error: err.message };
    throw err;
  }
}
