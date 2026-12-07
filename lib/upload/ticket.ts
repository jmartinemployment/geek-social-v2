import { z } from "zod";

/**
 * An upload ticket: what GeekAPI gives the signed-in person for one file, and what the page hands to the Geek-Social-v2 app,
 * which sends the file with it. Read on the server, in the Server Action that asks GeekAPI for it.
 */

/** The one address a file is ever sent to. A ticket that names another is refused, and nothing is sent. */
export const MEDIA_UPLOAD = "https://geek-media.geekatyourspot.com/upload";

/** The kinds of file the media server takes: the same ten as GeekAPI's MediaUploadToken.ContentTypes and its token.js. */
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
/** SVG is for logos (the Media Library's Logos folder, plans/workflow-ready-to-test.md Step 2a, Phase D). */
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif", "image/svg+xml"] as const;
export const MEDIA_TYPES = [...VIDEO_TYPES, ...IMAGE_TYPES, "application/pdf"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];
export type MediaKind = "video" | "image" | "pdf";

export function kindOf(type: MediaType): MediaKind {
  if ((VIDEO_TYPES as readonly string[]).includes(type)) return "video";
  if ((IMAGE_TYPES as readonly string[]).includes(type)) return "image";
  return "pdf";
}

/** The most one upload of each kind may be, as GeekAPI counts it, and the longest name. */
export const MAX_BYTES: Readonly<Record<MediaKind, number>> = { video: 10_000_000_000, image: 50_000_000, pdf: 100_000_000 };
export const MAX_NAME_CHARACTERS = 255;

/**
 * A file's name inside the Media Library: its path below the library's location, "/"-separated, as GeekAPI keeps it. Never a
 * drive, a leading separator, a "." or ".." segment, a backslash or a control character; at most 1024 characters.
 */
export const libraryNameShape = z
  .string()
  .min(1)
  .max(1024)
  .refine(
    (name) =>
      !/[\\\u0000-\u001f\u007f]/.test(name) &&
      !name.startsWith("/") &&
      !/^[A-Za-z]:/.test(name) &&
      name.split("/").every((segment) => segment.length > 0 && segment !== "." && segment !== ".."),
    "Not a name inside the Media Library.",
  );

/**
 * What the page asks a ticket for: the chosen file's name, type and exact size, as the app read them, and its name in the Media
 * Library when it was sent from there.
 */
export const ticketRequestShape = z
  .strictObject({
    fileName: z.string().min(1).max(MAX_NAME_CHARACTERS),
    contentType: z.enum(MEDIA_TYPES),
    bytes: z.number().int().positive(),
    libraryName: libraryNameShape.optional(),
  })
  .refine((request) => request.bytes <= MAX_BYTES[kindOf(request.contentType)], "The file is larger than one upload of its kind may be.");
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
