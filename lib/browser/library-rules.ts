import { LIBRARY_FOLDERS, type SaveFolder, type SaveRequest, type WriteRequest } from "@/lib/browser/app-bridge";
import { bytesWords } from "@/lib/bytes";
import { MAX_BYTES, MAX_NAME_CHARACTERS, MEDIA_UPLOAD, kindOf, type MediaKind, type MediaType } from "@/lib/upload/ticket";

/**
 * The Media Library's rules about files, the same in Chrome as in the Geek-Social-v2 window (`electron/src/main/chosen-file.ts`,
 * `electron/src/main/library.ts`): which files it keeps, what a file to send must be, and the name a file is saved under. The words
 * are the window's, so the library says the same thing wherever it is opened.
 */

/** Every kind of file the library keeps, known by its ending. The first ending of each type is the one a saved file is given. */
const TYPES: Readonly<Record<string, MediaType>> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
};

/** The address files are fetched from to be saved: the media server's, under /m/. */
export const MEDIA_ORIGIN = new URL(MEDIA_UPLOAD).origin;

/** A file's type from its name's ending, in any case; null for a file the library does not keep. */
export function typeOf(name: string): MediaType | null {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return null;
  return TYPES[name.slice(dot).toLowerCase()] ?? null;
}

/** The ending a saved file of `type` is given when its name has none. */
export function endingOf(type: MediaType): string {
  return Object.entries(TYPES).find(([, known]) => known === type)![0];
}

/** The endings of each kind, as a file picker offers them. */
export function endingsOf(kind: MediaKind): string[] {
  return Object.entries(TYPES)
    .filter(([, type]) => kindOf(type) === kind)
    .map(([ending]) => ending);
}

const KINDS_WORDS = "Only videos (.mp4, .m4v, .mov, .webm), images (.png, .jpg, .jpeg, .webp, .avif, .gif, .svg) and PDFs (.pdf) can be uploaded.";
const KIND_NOUNS: Readonly<Record<MediaKind, string>> = { video: "video", image: "image", pdf: "PDF" };

/** Whether a file is one the media server takes, said as what is wrong with it when it is not. */
export function checkMedia(name: string, bytes: number): { kind: "ok"; file: { name: string; bytes: number; type: MediaType } } | { kind: "refused"; why: string } {
  const type = typeOf(name);
  if (!type) return { kind: "refused", why: KINDS_WORDS };
  // UTF-16 code units, as GeekAPI counts a name.
  if (name.length > MAX_NAME_CHARACTERS) return { kind: "refused", why: `The file's name is longer than ${MAX_NAME_CHARACTERS} characters. Rename it, then choose it again.` };
  if (/\p{Cc}/u.test(name)) return { kind: "refused", why: "The file's name has a control character in it. Rename it, then choose it again." };
  if (bytes === 0) return { kind: "refused", why: `"${name}" is empty.` };
  const kind = kindOf(type);
  if (bytes > MAX_BYTES[kind]) return { kind: "refused", why: `"${name}" is ${bytesWords(bytes)}; one ${KIND_NOUNS[kind]} is at most ${bytesWords(MAX_BYTES[kind])}.` };
  return { kind: "ok", file: { name, bytes, type } };
}

const FOLDERS_OF: Readonly<Record<MediaKind, readonly SaveFolder[]>> = { video: ["video", "video/shorts"], image: ["Images", "Images/Post graphics"], pdf: ["Documents", "Documents/Carousels"] };

/**
 * The name a stored file is saved under: its own, with no folder in it. A name without its type's ending is given it, so the
 * library lists the file as what it is (a Short named "talk.mp4 (clip 1)" is saved as "talk.mp4 (clip 1).mp4"). A name whose ending
 * says another type, or a file for another kind's folder, is refused.
 */
export function savedName(request: Pick<SaveRequest, "name" | "contentType" | "folder">): { kind: "ok"; name: string } | { kind: "failed"; why: string } {
  const { name, contentType, folder } = request;
  if (name.includes("/") || name.includes("\\")) return { kind: "failed", why: "The file's name has a folder in it, so it was not saved." };
  if (/\p{Cc}/u.test(name)) return { kind: "failed", why: "The file's name has a control character in it, so it was not saved." };
  if (name.trim() === "" || name.startsWith(".")) return { kind: "failed", why: `The file's name "${name}" would hide it, so it was not saved.` };
  const kind = kindOf(contentType);
  if (!FOLDERS_OF[kind].includes(folder)) return { kind: "failed", why: `A ${contentType} file does not go in "${folder}", so it was not saved.` };
  const named = typeOf(name);
  if (named === contentType) return { kind: "ok", name };
  if (named !== null) return { kind: "failed", why: `The file is named as ${named}, but the media server keeps it as ${contentType}, so it was not saved.` };
  return { kind: "ok", name: `${name}${endingOf(contentType)}` };
}

/**
 * The name a file the page made is written under: a save's name rules, for an image (the Logos folder takes only the page's PNG and
 * JPEG files).
 */
export function writtenName(request: Pick<WriteRequest, "name" | "contentType">): { kind: "ok"; name: string } | { kind: "failed"; why: string } {
  return savedName({ name: request.name, contentType: request.contentType, folder: "Images" });
}

/**
 * Why a folder inside the library cannot be the logos folder, or null when it can: a "/"-separated path inside one of the folders the
 * app reads (video, Images, Documents, Ads, Logos; never Post-History), with no hidden folder and no step out of the library. The same
 * rule GeekAPI keeps it by (MediaLibraryLimits.FolderProblem).
 */
export function folderProblem(folder: string): string | null {
  if (folder.trim() === "") return "The logos folder is a folder inside your library.";
  if (folder.length > 1024) return "The logos folder's path is at most 1024 characters.";
  if (/\p{Cc}/u.test(folder) || folder.includes("\\")) return "The logos folder's path cannot hold control characters or backslashes.";
  const parts = folder.split("/");
  if (parts.some((part) => part === "" || part.trim() !== part)) return 'The logos folder\'s path is folder names joined by "/", with no empty name.';
  if (parts.some((part) => (part.match(/\./g)?.length ?? 0) >= 2 && /^[. ]+$/.test(part))) return 'The logos folder cannot be outside the library ("..").';
  if (parts.some((part) => part.startsWith("."))) return "The logos folder cannot be a hidden folder.";
  return (LIBRARY_FOLDERS as readonly string[]).includes(parts[0]!)
    ? null
    : `The logos folder must be inside one of your library's folders: ${LIBRARY_FOLDERS.join(", ")}.`;
}

/** Whether a library file is in `folder` or a folder below it, in any case. */
export function isInFolder(libraryName: string, folder: string): boolean {
  return libraryName.toLowerCase().startsWith(`${folder.toLowerCase()}/`);
}

/** The most names tried beside a taken one: "name (2)" up to "name (10000)". */
export const MOST_NAMES = 10_000;

/** The name to try at `attempt` (1 is the name itself): "talk (2).mp4", "talk (3).mp4", and so on, before the ending. */
export function nameAt(name: string, attempt: number): string {
  if (attempt <= 1) return name;
  const dot = name.lastIndexOf(".");
  return dot > 0 ? `${name.slice(0, dot)} (${attempt})${name.slice(dot)}` : `${name} (${attempt})`;
}

/**
 * Whether `url` is an address a file is fetched from to be saved: exactly the media server's /m/{token}, with no query, fragment
 * or credentials, as the window checks it (`electron/src/main/settings.ts`).
 */
export function isMediaFetch(url: string): boolean {
  if (url.length > 8400) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.origin === MEDIA_ORIGIN &&
    /^\/m\/[\w-]+\.[\w-]+\.[\w-]+$/.test(parsed.pathname) &&
    parsed.search === "" &&
    parsed.hash === "" &&
    parsed.username === "" &&
    parsed.password === ""
  );
}
