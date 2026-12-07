import { randomUUID } from "node:crypto";
import { stat as statFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import type { ChooseAnswer, MediaKind, MediaType } from "../shared/desktop.ts";
import { sizeWords } from "../shared/words.ts";
import { codeOf } from "./errors.ts";

/** The most one upload of each kind may be, as GeekAPI and the media server both count it. */
export const MAX_BYTES: Readonly<Record<MediaKind, number>> = { video: 10_000_000_000, image: 50_000_000, pdf: 100_000_000 };
/** The longest file name GeekAPI takes, counted as it counts it. */
export const MAX_NAME_CHARACTERS = 255;

/** Every kind of file staging takes, known by its ending. The first ending of each type is the one a saved file is given. */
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

/** The endings of each kind, as the file picker offers them. */
export const EXTENSIONS: Readonly<Record<MediaKind, readonly string[]>> = {
  video: endingsOf("video"),
  image: endingsOf("image"),
  pdf: endingsOf("pdf"),
};

function endingsOf(kind: MediaKind): string[] {
  return Object.entries(TYPES)
    .filter(([, type]) => kindOf(type) === kind)
    .map(([ending]) => ending.slice(1));
}

/** The type a file's name says it is, by its ending in any case, or null for a kind staging does not take. */
export function typeOf(name: string): MediaType | null {
  return TYPES[extname(name).toLowerCase()] ?? null;
}

export function kindOf(type: MediaType): MediaKind {
  if (type === "application/pdf") return "pdf";
  return type.startsWith("video/") ? "video" : "image";
}

/** The ending a file of `type` is given when its name has none: .mp4, .mov, .webm, .png, .jpg, .webp, .avif, .gif or .pdf. */
export function endingOf(type: MediaType): string {
  const found = Object.entries(TYPES).find(([, known]) => known === type);
  if (!found) throw new Error(`${type} has no ending.`);
  return found[0];
}

/** What the main process knows of the chosen file. Its path never leaves the main process. */
export interface Chosen {
  readonly id: string;
  readonly path: string;
  readonly name: string;
  readonly bytes: number;
  readonly type: MediaType;
  readonly modifiedMs: number;
}

export interface FileFacts {
  size: number;
  mtimeMs: number;
  isFile: () => boolean;
}

export interface ChosenFilesOptions {
  /** Shows the system's file picker. Null when the person chose nothing. */
  ask: () => Promise<string | null>;
  stat?: (path: string) => Promise<FileFacts>;
  newId?: () => string;
}

/**
 * The file the person chose, held in the main process: in the file picker, or in the Media Library. The window is given an id
 * made up here, the file's name, its size and its type, and never where the file is. Choosing another replaces it.
 */
export class ChosenFiles {
  readonly #options: ChosenFilesOptions;
  #chosen: Chosen | null = null;

  constructor(options: ChosenFilesOptions) {
    this.#options = options;
  }

  async choose(): Promise<ChooseAnswer> {
    const path = await this.#options.ask();
    if (path === null) return { kind: "cancelled" };
    return this.take(path);
  }

  /** Makes the file at `path` the chosen one, exactly as choosing it in the file picker does. */
  async take(path: string): Promise<ChooseAnswer> {
    let facts: FileFacts;
    try {
      facts = await (this.#options.stat ?? statFile)(path);
    } catch (err) {
      return { kind: "refused", why: `That file could not be read (${codeOf(err)}).` };
    }
    const checked = checkMedia(path, facts);
    if (checked.kind === "refused") return checked;
    const chosen: Chosen = { id: (this.#options.newId ?? randomUUID)(), path, modifiedMs: facts.mtimeMs, ...checked.file };
    this.#chosen = chosen;
    return { kind: "chosen", file: { id: chosen.id, name: chosen.name, bytes: chosen.bytes, type: chosen.type } };
  }

  /** The chosen file, by the id the window was given. Null when that is not the file chosen now. */
  get(id: string): Chosen | null {
    return this.#chosen?.id === id ? this.#chosen : null;
  }
}

const KINDS_WORDS = "Only videos (.mp4, .m4v, .mov, .webm), images (.png, .jpg, .jpeg, .webp, .avif, .gif, .svg) and PDFs (.pdf) can be uploaded.";
const KIND_NOUNS: Readonly<Record<MediaKind, string>> = { video: "video", image: "image", pdf: "PDF" };

/** Whether a file is one the media server takes, said as what is wrong with it when it is not. */
export function checkMedia(path: string, facts: FileFacts): { kind: "ok"; file: { name: string; bytes: number; type: MediaType } } | { kind: "refused"; why: string } {
  const name = basename(path);
  if (!facts.isFile()) return { kind: "refused", why: `"${name}" is not a file.` };
  const type = typeOf(name);
  if (!type) return { kind: "refused", why: KINDS_WORDS };
  // UTF-16 code units, as GeekAPI counts a name.
  if (name.length > MAX_NAME_CHARACTERS) return { kind: "refused", why: `The file's name is longer than ${MAX_NAME_CHARACTERS} characters. Rename it, then choose it again.` };
  if (/\p{Cc}/u.test(name)) return { kind: "refused", why: "The file's name has a control character in it. Rename it, then choose it again." };
  if (facts.size === 0) return { kind: "refused", why: `"${name}" is empty.` };
  const kind = kindOf(type);
  if (facts.size > MAX_BYTES[kind]) return { kind: "refused", why: `"${name}" is ${sizeWords(facts.size)}; one ${KIND_NOUNS[kind]} is at most ${sizeWords(MAX_BYTES[kind])}.` };
  return { kind: "ok", file: { name, bytes: facts.size, type } };
}
