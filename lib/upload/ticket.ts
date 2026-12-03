import { z } from "zod";

/**
 * An upload ticket: what GeekAPI gives the signed-in person for one video, and what the page hands to the Geek-Social-v2 app,
 * which sends the file with it. Read on the server, in the Server Action that asks GeekAPI for it.
 */

/** The one address a file is ever sent to. A ticket that names another is refused, and nothing is sent. */
export const MEDIA_UPLOAD = "https://media.geekatyourspot.com/upload";

/** The kinds of video the media server takes. */
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
export type VideoType = (typeof VIDEO_TYPES)[number];

/** The most one upload may be, and the longest name, as GeekAPI and the media server count them. */
export const MAX_UPLOAD_BYTES = 10_000_000_000;
export const MAX_NAME_CHARACTERS = 255;

/** What the page asks a ticket for: the chosen file's name, type and exact size, as the app read them. */
export const ticketRequestShape = z.strictObject({
  fileName: z.string().min(1).max(MAX_NAME_CHARACTERS),
  contentType: z.enum(VIDEO_TYPES),
  bytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
});
export type TicketRequest = z.output<typeof ticketRequestShape>;

const ticketShape = z.object({
  mediaId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
  uploadUrl: z.string(),
  token: z.string().max(8192).regex(/^[\w-]+\.[\w-]+\.[\w-]+$/),
  expiresAt: z.iso.datetime({ offset: true }),
  maxBytes: z.number().int().positive(),
});
export type UploadTicket = z.output<typeof ticketShape>;

export type TicketReading = { ok: true; ticket: UploadTicket } | { ok: false; error: string };

/**
 * GeekAPI's answer, read as a ticket for a file of `bytes`: exactly its five fields, naming the media server's upload address and
 * covering every byte. Anything else is refused with the reason, and the page sends nothing.
 */
export function readTicket(answer: unknown, bytes: number): TicketReading {
  const parsed = ticketShape.safeParse(answer);
  if (!parsed.success) return { ok: false, error: "GeekAPI's answer was not an upload ticket this page understands, so nothing was uploaded." };
  const ticket = parsed.data;
  if (ticket.uploadUrl !== MEDIA_UPLOAD) return { ok: false, error: "GeekAPI named an upload address other than the media server's, so nothing was sent." };
  if (ticket.maxBytes < bytes) return { ok: false, error: "GeekAPI's upload ticket does not cover the whole file, so nothing was sent." };
  return { ok: true, ticket };
}
