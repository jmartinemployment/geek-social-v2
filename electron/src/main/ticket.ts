import { z } from "zod";
import type { UploadTicket } from "../shared/desktop.ts";
import { isMediaUpload } from "./settings.ts";

/** A ticket as it may cross from the website: these five fields and nothing else, each of its kind. */
export const ticketShape = z.strictObject({
  mediaId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
  uploadUrl: z.string().max(200),
  token: z.string().max(8192).regex(/^[\w-]+\.[\w-]+\.[\w-]+$/),
  expiresAt: z.iso.datetime({ offset: true }),
  maxBytes: z.number().int().positive(),
});

/**
 * Why `ticket` cannot carry a file of `bytes`, or null when it can. The file goes to the media server's upload address and no other,
 * and only when the ticket covers every byte of it.
 */
export function ticketProblem(ticket: UploadTicket, bytes: number): string | null {
  if (!isMediaUpload(ticket.uploadUrl)) return "The upload ticket names an address other than the media server's, so nothing was sent.";
  if (ticket.maxBytes < bytes) return "The upload ticket does not cover the whole file, so nothing was sent.";
  return null;
}
